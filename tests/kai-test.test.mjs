import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { kaiApi, KaiError } from '../kai-test/kai-api.mjs';
import { kaiHttp } from '../kai-test/http.mjs';
import { adultDecision } from '../kai-test/verification.mjs';

test('the Kai client uses only the dashboard test routes, forbids redirects and never accepts a live key', async () => {
  const calls = [];
  const secret = 'kgs_test_placeholder';
  const api = kaiApi(secret, async (url, options) => {
    calls.push({ url, options });
    return Response.json({});
  });
  await api.claim('opaque token');
  await api.challenge('challenge+/');
  await api.session('session+/');
  await api.deleteSession('session+/');
  assert.deepEqual(calls.map(({ url, options }) => [url, options.method, options.body]), [
    ['https://kai-api.test.k-id.com/api/v1/client/claim', 'POST', '{"claimToken":"opaque token"}'],
    ['https://kai-api.test.k-id.com/api/v1/challenge/get-status?challengeId=challenge%2B%2F', 'GET', undefined],
    ['https://kai-api.test.k-id.com/api/v1/session/get?sessionId=session%2B%2F', 'GET', undefined],
    ['https://kai-api.test.k-id.com/api/v1/session/delete', 'POST', '{"sessionId":"session+/"}']
  ]);
  for (const { options } of calls) {
    assert.equal(options.headers.authorization, 'Bearer ' + secret);
    assert.equal(options.redirect, 'error');
    assert(options.signal instanceof AbortSignal);
  }
  assert.throws(() => kaiApi('kgs_live_fixture'), error => error instanceof KaiError && error.status === 503);
  await assert.rejects(kaiApi(secret, async () => Response.json({ secret }, { status: 503 })).claim('token'),
    error => error instanceof KaiError && error.status === 503 && !String(error).includes(secret));
});

test('Brazil eligibility depends on corroborated age, session binding and freshness', () => {
  const now = Date.parse('2026-12-08T00:00:00Z');
  const sessionId = randomUUID();
  const verifiedAt = new Date(now - 1000).toISOString();
  const base = { sessionId, jurisdiction: 'BR', ageStatus: 'ADULT', permissions: [{ enabled: true }] };
  assert.deepEqual(adultDecision({ ...base, age: 99 }, sessionId, now), { status: 'needs-verification' });
  for (const verifiedAge of [17, 17.99, '18', Infinity, null]) {
    assert.equal(adultDecision({ ...base, ageVerification: { verifiedAge, verifiedAt } }, sessionId, now).status, 'denied');
  }
  const approved = { ...base, ageVerification: { verifiedAge: 18, verifiedAt } };
  const result = adultDecision(approved, sessionId, now);
  assert.equal(result.status, 'approved');
  assert.equal(result.validUntil.getTime(), now + 86400000);
  assert.equal(adultDecision({ ...approved, jurisdiction: 'US' }, sessionId, now).status, 'denied');
  assert.equal(adultDecision({ ...approved, jurisdiction: undefined }, sessionId, now).status, 'denied');
  assert.equal(adultDecision(approved, randomUUID(), now).status, 'denied');
  for (const invalid of [undefined, '2024-12-08T00:00:00Z', '2026-12-09T00:00:00Z']) {
    assert.equal(adultDecision({ ...approved, ageVerification: { verifiedAge: 18, verifiedAt: invalid } }, sessionId, now).status, 'denied');
  }
});

test('the HTTP boundary accepts only a Firebase identity and rejects client-supplied age, IDs and permissions', async () => {
  const calls = [];
  const service = {
    start: async (uid, restart) => { calls.push([uid, restart]); return { status: 'ready' }; },
    refresh: async () => { throw new KaiError(503); }
  };
  const handler = kaiHttp({
    verify: async token => token === 'invalid' ? null : { uid: 'signed-in', email_verified: token === 'verified' },
    config: () => ({ publishableKey: 'kgp_test_example' }),
    service
  });
  async function call(body, token = 'verified', method = 'POST') {
    const res = { set() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await handler({ method, body, get: () => token && 'Bearer ' + token }, res);
    return res;
  }
  assert.equal((await call({ action: 'start' }, null)).code, 401);
  assert.equal((await call({ action: 'start' }, 'invalid')).code, 401);
  assert.equal((await call({ action: 'start' }, 'unverified')).code, 403);
  assert.equal((await call({ action: 'start' }, 'verified', 'GET')).code, 405);
  for (const field of ['sessionId', 'challengeId', 'uid', 'permissions', 'verifiedAge', 'approved']) {
    assert.equal((await call({ action: 'refresh', attemptId: randomUUID(), [field]: 'pretend' })).code, 400);
  }
  assert.equal((await call({ action: 'start' })).code, 200);
  assert.deepEqual(calls, [['signed-in', false]]);
  const unavailable = await call({ action: 'refresh' });
  assert.equal(unavailable.code, 503);
  assert.deepEqual(unavailable.data, { code: 'unavailable' });
});
