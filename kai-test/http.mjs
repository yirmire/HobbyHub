import { VerificationError } from './verification.mjs';

const requests = {
  start: ['action', 'restart'],
  claim: ['action', 'attemptId', 'claimToken'],
  refresh: ['action', 'attemptId']
};

export function kaiHttp({ verify, config, service }) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const reply = (status, data) => res.status(status).json(data);
    if (req.method !== 'POST') return reply(405, { code: 'bad-method' });
    const token = req.get('authorization')?.match(/^Bearer (\S{1,8192})$/)?.[1];
    if (!token) return reply(401, { code: 'authentication-required' });

    const body = req.body;
    const action = body?.action;
    if (!body || typeof body !== 'object' || typeof action !== 'string' || !Object.hasOwn(requests, action) ||
        Object.keys(body).some(key => !requests[action].includes(key)) ||
        (body.restart !== undefined && typeof body.restart !== 'boolean') || req.rawBody?.length > 8192) {
      return reply(400, { code: 'invalid-request' });
    }
    try {
      const user = await verify(token);
      if (!user) return reply(401, { code: 'authentication-required' });
      if (!user.email_verified) return reply(403, { code: 'email-verification-required' });
      const { publishableKey } = config();
      if (!publishableKey) return reply(503, { code: 'unavailable' });

      switch (action) {
        case 'start':
          return reply(200, { ...await service.start(user.uid, body.restart === true), publishableKey });
        case 'claim':
          return reply(200, await service.claim(user.uid, body.attemptId, body.claimToken));
        case 'refresh':
          return reply(200, await service.refresh(user.uid, body.attemptId));
        default:
          return reply(400, { code: 'invalid-request' });
      }
    } catch (error) {
      if (error instanceof VerificationError) return reply(error.status, { code: error.code });
      return reply(503, { code: 'unavailable' });
    }
  };
}
