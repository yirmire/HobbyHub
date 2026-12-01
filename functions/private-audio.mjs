export const audioLimit = 10 * 1024 * 1024;
const id = /^[A-Za-z0-9_-]{1,180}$/;
const audioFormats = new Set(['audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/ogg', 'audio/webm', 'audio/wav']);

export function matchesAudioHeader(type, bytes) {
  if (!audioFormats.has(type) || !Buffer.isBuffer(bytes) || bytes.length < 12) return false;
  const start = bytes.toString('ascii', 0, 4);
  if (type === 'audio/wav') return start === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE';
  if (type === 'audio/mp4') return bytes.toString('ascii', 4, 8) === 'ftyp';
  if (type === 'audio/webm') return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (type === 'audio/ogg') return start === 'OggS';
  const sync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  return type === 'audio/mpeg' ? start.startsWith('ID3') || sync : sync;
}

export const audioObjectPath = (uid, threadId, messageId) => 'directAudio/' + uid + '/' + threadId + '/' + messageId;

export function privateAudioHandler(ports) {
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
        return fail(403, 'Confirme seu e-mail para usar áudio no chat.');
      }
      const config = await ports.settings();
      if (config?.enabled !== true || (!config.open && !config.uids?.includes(user.uid))) {
        return fail(403, 'Áudio indisponível.');
      }
      const [, threadId, messageId, extra] = req.path.split('/');
      if (threadId === '_review' && req.method === 'GET' && id.test(messageId || '') && extra === undefined) {
        const report = await ports.readAudioReport(messageId, token);
        if (!report || ![report.sender, report.thread, report.message].every(value => typeof value === 'string' && id.test(value))) {
          return fail(404, 'Áudio denunciado indisponível.');
        }
        const audio = await ports.readAudio(audioObjectPath(report.sender, report.thread, report.message));
        if (!audio || !matchesAudioHeader(audio.type, audio.bytes) || audio.bytes.length > audioLimit) {
          return fail(404, 'Áudio denunciado indisponível.');
        }
        return res.status(200).type(audio.type).send(audio.bytes);
      }
      if (!id.test(threadId || '') || extra !== undefined) return fail(404, 'Conversa indisponível.');
      const thread = await ports.readThread(threadId, token);
      const participants = thread?.participants;
      if (!Array.isArray(participants) || participants.length !== 2 || !participants.includes(user.uid) ||
          new Set(participants).size !== 2 ||
          !participants.every(uid => typeof uid === 'string' && id.test(uid) && (config.open || config.uids?.includes(uid)))) {
        return fail(403, 'Conversa indisponível.');
      }
      if (!messageId && req.method === 'GET') return res.status(200).json({ enabled: true });
      if (!id.test(messageId || '')) return fail(404, 'Mensagem indisponível.');
      const message = await ports.readMessage(threadId, messageId, token);

      if (req.method === 'DELETE') {
        if (message?.audioAsset !== true || !message.deletedAt || message.senderId !== user.uid) {
          return fail(403, 'A remoção do áudio não está disponível.');
        }
        await ports.deleteAudio(audioObjectPath(user.uid, threadId, messageId));
        return res.status(204).send();
      }

      if (req.method === 'GET') {
        if (message?.audioAsset !== true || message.deletedAt || !participants.includes(message.senderId)) {
          return fail(404, 'Áudio indisponível.');
        }
        const audio = await ports.readAudio(audioObjectPath(message.senderId, threadId, messageId));
        if (!audio) return fail(404, 'Áudio indisponível.');
        if (!matchesAudioHeader(audio.type, audio.bytes) || audio.bytes.length > audioLimit) {
          return fail(415, 'Formato de áudio incompatível.');
        }
        return res.status(200).type(audio.type).send(audio.bytes);
      }

      if (message) return fail(409, 'O áudio já foi enviado.');
      const bytes = req.rawBody;
      if (Buffer.isBuffer(bytes) && bytes.length > audioLimit) return fail(413, 'O áudio aceita até 10 MB.');
      const type = req.get('content-type');
      if (!matchesAudioHeader(type, bytes)) return fail(415, 'Formato de áudio incompatível.');
      const caption = Buffer.from(req.get('x-audio-text') || '', 'base64url').toString('utf8').trim();
      const replyTo = req.get('x-audio-reply');
      if (caption.length > 1500 || (replyTo && !id.test(replyTo))) return fail(400, 'Mensagem inválida.');
      if (config.open && !await ports.reserveAudioUpload(user.uid)) {
        return fail(429, 'Você atingiu o limite diário de áudios. Tente novamente amanhã.');
      }

      const path = audioObjectPath(user.uid, threadId, messageId);
      const generation = await ports.saveAudio(path, bytes, type);
      if (!generation) return fail(409, 'O arquivo já existe.');
      const written = await ports.createMessage(threadId, messageId, token, {
        senderId: user.uid, text: caption || 'Mensagem de áudio', replyTo
      });
      if (written === 200) return res.status(201).json({ message: 'Áudio enviado.' });
      if (written >= 400 && written < 500) await ports.deleteAudio(path, generation);
      if (written === 403) {
        return res.status(403).json({ message: 'Não foi possível enviar áudio nesta conversa.', code: 'permission-denied' });
      }
      return fail(502, 'Não foi possível registrar o áudio.');
    } catch {
      return fail(502, 'Não foi possível concluir o pedido de áudio.');
    }
  };
}
