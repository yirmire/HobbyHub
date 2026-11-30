const id = /^[A-Za-z0-9_-]{1,180}$/;
const fileId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const limits = { image: 5 * 1024 * 1024, video: 30 * 1024 * 1024 };

function isSupported(kind, type, bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12 || bytes.length > limits[kind]) return false;
  const head = bytes.toString('ascii', 0, 4);
  if (kind === 'image') {
    if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    return type === 'image/webp' && head === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  }
  if (type === 'video/webm') return bytes.subarray(0, 4).equals(Buffer.from([26,69,223,163]));
  return ['video/mp4', 'video/quicktime'].includes(type) && bytes.toString('ascii', 4, 8) === 'ftyp';
}

export function galleryPilotHandler(ports) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    const fail = (status, message) => res.status(status).json({ message });
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return fail(401, 'Entre na sua conta.');
    if (!['GET', 'POST', 'DELETE'].includes(req.method)) return fail(405, 'Método indisponível.');
    try {
      const user = await ports.verify(token);
      if (!user?.email_verified || typeof user.uid !== 'string' || !id.test(user.uid)) {
        return fail(403, 'Acesso à galeria indisponível.');
      }
      const cohort = await ports.settings(token);
      if (cohort?.enabled !== true || (!cohort.open && !cohort.uids?.includes(user.uid))) {
        return fail(403, 'Acesso à galeria indisponível.');
      }
      if (req.method === 'GET' && req.path === '/') {
        return res.status(200).json({ enabled: true, open: cohort.open === true });
      }

      // The storage location follows the owner and the exact document that can expose it.
      const [, scope, owner, recordId, kind, asset, extra] = req.path.split('/');
      if (!['profile', 'posts'].includes(scope) || !id.test(owner || '') || !id.test(recordId || '') ||
          (scope === 'profile' && owner !== recordId) || !Object.hasOwn(limits, kind || '') ||
          !fileId.test(asset || '') || extra !== undefined) return fail(404, 'Arquivo indisponível.');
      if ((!cohort.open && !cohort.uids?.includes(owner)) || (req.method !== 'GET' && user.uid !== owner)) {
        return fail(403, 'Arquivo indisponível.');
      }
      const path = [scope, owner, recordId, kind, asset].join('/');
      if (req.method === 'POST') {
        const bytes = req.rawBody;
        if (Buffer.isBuffer(bytes) && bytes.length > limits[kind]) return fail(413, 'O arquivo é grande demais.');
        const type = req.get('content-type');
        if (!isSupported(kind, type, bytes)) return fail(415, 'Formato de mídia incompatível.');
        if (cohort.open && !await ports.reserveUpload(owner)) {
          return fail(429, 'Você atingiu o limite diário de envios da galeria. Tente novamente amanhã.');
        }
        if (!await ports.save(path, bytes, type)) return fail(409, 'O arquivo já existe.');
        return res.status(201).json({ asset });
      }
      const record = await ports.readRecord(scope, recordId, token);
      const linked = (scope === 'profile' ? record?.uid : record?.userId) === owner &&
        record?.[kind === 'image' ? 'photoAsset' : 'videoAsset'] === asset;
      if (req.method === 'DELETE') {
        if (linked) return fail(409, 'Remova primeiro o arquivo da publicação ou do perfil.');
        await ports.remove(path);
        return res.status(204).send();
      }
      if (!linked) return fail(404, 'Arquivo indisponível.');
      if (scope === 'posts' && record.groupId !== undefined &&
          (!id.test(record.groupId) || !await ports.isGroupMember(record.groupId, user.uid, token))) {
        return fail(404, 'Arquivo indisponível.');
      }
      const file = await ports.read(path, limits[kind]);
      if (!file) return fail(404, 'Arquivo indisponível.');
      if (!isSupported(kind, file.type, file.bytes)) return fail(415, 'Formato de mídia incompatível.');
      return res.status(200).type(file.type).send(file.bytes);
    } catch {
      return fail(502, 'Não foi possível concluir o pedido de mídia.');
    }
  };
}
