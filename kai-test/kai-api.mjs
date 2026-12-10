const base = 'https://kai-api.test.k-id.com/api/v1';

export const isTestSecret = value => typeof value === 'string' && /^kgs_test_[\w-]+$/.test(value);
export const isTestKey = value => typeof value === 'string' && /^kgp_test_[\w-]+$/.test(value);

export class KaiError extends Error {
  constructor(status) {
    super('A consulta ao Kai não pôde ser concluída.');
    this.status = status;
  }
}

export function kaiApi(secret, request = fetch) {
  if (!isTestSecret(secret)) throw new KaiError(503);

  async function send(path, body, empty = false) {
    const response = await request(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + secret,
        ...(body ? { 'content-type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new KaiError(response.status);
    return empty ? undefined : response.json();
  }

  return {
    claim: claimToken => send('/client/claim', { claimToken }),
    challenge: challengeId => send('/challenge/get-status?' + new URLSearchParams({ challengeId })),
    session: sessionId => send('/session/get?' + new URLSearchParams({ sessionId })),
    deleteSession: sessionId => send('/session/delete', { sessionId }, true)
  };
}
