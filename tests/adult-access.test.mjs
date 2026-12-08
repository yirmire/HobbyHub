import assert from 'node:assert/strict';
import test from 'node:test';
import { adultAccessVerifier } from '../functions/adult-access.mjs';
import { galleryPilotHandler } from '../functions/gallery-pilot.mjs';
import { hobbyHubNowHandler } from '../functions/hobbyhub-now-http.mjs';
import { privateAudioHandler } from '../functions/private-audio.mjs';

async function call(handler, token, request) {
  const response = {
    set() { return this; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; }
  };
  await handler({ get: key => key === 'authorization' && token ? 'Bearer ' + token : undefined, ...request }, response);
  return response.code;
}

test('private HTTP entry points use the authenticated UID and fail closed when the access service fails', async () => {
  const tokens = new Set(['adult', 'minor', 'unverified', 'expired', 'malformed']);
  const record = expires => ({
    policyVersion: { integerValue: '1' },
    validUntil: { timestampValue: new Date(Date.now() + expires).toISOString() }
  });
  const records = new Map([
    ['adult', record(60000)], ['expired', record(-1000)],
    ['malformed', { ...record(60000), policyVersion: { stringValue: '1' } }]
  ]);
  let unavailable = false;
  const verify = adultAccessVerifier(
    async token => tokens.has(token) ? { uid: token, email_verified: true } : null,
    async (uid, token) => {
      assert.equal(uid, token);
      if (unavailable) throw new Error('Service unavailable');
      return records.get(uid);
    }
  );
  const settings = async () => ({ enabled: true, open: true });
  const entries = [
    [privateAudioHandler({ verify, settings, readThread: async () => ({ participants: ['adult', 'second'] }) }),
      { method: 'GET', path: '/thread' }, 502],
    [galleryPilotHandler({ verify, settings }), { method: 'GET', path: '/' }, 502],
    [hobbyHubNowHandler({ verify, noticesFor: async uid => [uid] }),
      { method: 'POST', body: { action: 'notices', uid: 'adult', approved: true } }, 503]
  ];
  for (const [handler, request] of entries) {
    assert.equal(await call(handler, 'adult', request), 200);
    assert.equal(await call(handler, null, request), 401);
    for (const token of ['minor', 'unverified', 'expired', 'malformed', 'forged-token']) {
      assert.equal(await call(handler, token, request), 403, token);
    }
  }
  unavailable = true;
  for (const [handler, request, failureCode] of entries) {
    assert.equal(await call(handler, 'adult', request), failureCode);
  }
});
