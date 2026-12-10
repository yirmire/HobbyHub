const base = 'https://verification.didit.me';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const validDiditId = value => typeof value === 'string' && uuid.test(value);

export class DiditError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function diditSandboxApi(key, workflowId, request = fetch) {
  if (typeof key !== 'string' || !/^sk_test_[A-Za-z0-9_-]+$/.test(key) || !validDiditId(workflowId)) {
    throw new DiditError(503, 'configuration-required');
  }

  async function send(path, body) {
    const response = await request(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-api-key': key, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new DiditError(response.status === 429 ? 429 : 503, 'provider-unavailable');
    return response.json();
  }

  async function decision(id) {
    if (!validDiditId(id)) throw new DiditError(503, 'invalid-result');
    return send('/v3/session/' + id + '/decision/');
  }

  async function proveSandbox() {
    const destinations = await send('/v3/webhook/destinations/');
    if (!Array.isArray(destinations) || destinations.some(item => item?.environment !== 'sandbox')) {
      throw new DiditError(503, 'sandbox-unconfirmed');
    }
    if (destinations.length) return;
    // New sandboxes can have no webhooks. The provider seeds them with example sessions.
    const sessions = await send('/v3/sessions/?limit=1');
    const exampleId = sessions?.results?.[0]?.session_id;
    if (!validDiditId(exampleId) || (await decision(exampleId))?.environment !== 'sandbox') {
      throw new DiditError(503, 'sandbox-unconfirmed');
    }
  }

  return {
    workflowId,
    async create(reference, scenario) {
      if (!['approve', 'decline_minimum_age'].includes(scenario)) throw new DiditError(400, 'invalid-request');
      await proveSandbox();
      // The provider also rejects this parameter for live keys.
      return send('/v3/session/', {
        workflow_id: workflowId,
        vendor_data: reference,
        sandbox_scenario: scenario,
        language: 'pt',
        session_expiration_time: 3600
      });
    },
    decision
  };
}
