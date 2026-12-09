export function hobbyHubNowHandler({ verify, serviceFor, noticesFor }) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const reply = (code, body) => res.status(code).json(body);
    if (req.method !== 'POST') return reply(405, { message: 'Método indisponível.' });
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, { message: 'Entre na sua conta.' });
    const { groupId, action, intent, matchId } = req.body ?? {};
    if (!['publish', 'suggest', 'dashboard', 'cancel', 'accepted', 'dismissed', 'status', 'notices'].includes(action)) {
      return reply(400, { message: 'Ação inválida.' });
    }
    try {
      const user = await verify(token);
      if (!user?.uid) return reply(403, { message: 'Confirme o e-mail da sua conta.' });
      if (action === 'notices') {
        // Stored notices are not authorization: recheck current consent and access.
        const entries = await noticesFor(user.uid);
        const visible = [];
        for (const entry of entries.slice(0, 30)) {
          if (!entry || typeof entry.groupId !== 'string' || typeof entry.matchId !== 'string' ||
              typeof entry.actorId !== 'string' || entry.actorId === user.uid) continue;
          const service = serviceFor(entry.groupId);
          if (!service || !await service.available(user.uid)) continue;
          const status = await service.respond(user.uid, entry.matchId, 'status');
          if (status?.state === 'mutual' && status.peer === entry.actorId) visible.push(entry);
        }
        return reply(200, visible);
      }
      const service = serviceFor(groupId);
      if (!service || !await service.available(user.uid)) return reply(404, { message: 'Piloto indisponível nesta comunidade.' });
      if (action === 'dashboard') {
        const [intent, suggestions] = await Promise.all([service.currentIntent(user.uid), service.suggest(user.uid)]);
        return reply(200, { intent, suggestions });
      }
      if (action === 'suggest') return reply(200, await service.suggest(user.uid));
      if (action === 'cancel') return reply(200, { cancelled: await service.cancel(user.uid) });
      if (action === 'publish') {
        try { return reply(201, await service.publish(user.uid, intent ?? {})); }
        catch (error) {
          if (error.message === 'Intenção inválida.') return reply(400, { message: error.message });
          if (error.message === 'Comunidade indisponível.') return reply(404, { message: error.message });
          throw error;
        }
      }
      return reply(200, await service.respond(user.uid, matchId, action));
    } catch {
      return reply(503, { message: 'Não foi possível acessar o HobbyHub Now. Tente novamente.' });
    }
  };
}
