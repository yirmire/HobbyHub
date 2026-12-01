import assert from 'node:assert/strict';
import test from 'node:test';
import { privateAudioHandler } from '../functions/private-audio.mjs';

const wav = Buffer.alloc(44);
wav.write('RIFF', 0);
wav.write('WAVE', 8);
const fields = { status: 'permitted' };

async function call({ method = 'POST', path = '/one_two/message', token = 'session', config, message, participants, written = 200, verified = true, quota = true, report } = {}) {
  const calls = [];
  const handler = privateAudioHandler({
    verify: async () => ({ uid: 'one', email_verified: verified }),
    settings: async () => config,
    readThread: async () => ({ participants: participants ?? ['one', 'two'] }),
    readMessage: async () => message,
    readAudioReport: async reportId => { calls.push(['report', reportId]); return report; },
    reserveAudioUpload: async () => quota,
    saveAudio: async object => { calls.push(['save', object]); return '5'; },
    deleteAudio: async (object, generation) => calls.push(['delete', object, generation]),
    readAudio: async object => { calls.push(['read', object]); return { bytes: wav, type: 'audio/wav' }; },
    createMessage: async (_thread, _id, _token, payload) => { calls.push(['write', payload]); return written; }
  });
  const res = {
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.code = code; return this; },
    type(value) { return this.set('Content-Type', value); },
    json(data) { this.body = data; return this; },
    send(data) { this.body = data; return this; }
  };
  await handler({
    method, path, rawBody: wav,
    get: header => ({
      authorization: token ? 'Bearer ' + token : '',
      'content-type': 'audio/wav',
      'x-audio-text': Buffer.from('Áudio de teste').toString('base64url')
    })[header]
  }, res);
  return { res, calls };
}

const pilot = { enabled: true, uids: ['one', 'two'] };
test('a reviewer can read only the object resolved from an authorized report', async () => {
  const options={method:'GET',path:'/_review/report',config:{enabled:true,open:true}};
  const denied=await call(options);
  assert.equal(denied.res.code,404);
  assert.deepEqual(denied.calls,[['report','report']]);
  const allowed=await call({...options,report:{sender:'other',thread:'other_peer',message:'selected'}});
  assert.equal(allowed.res.code,200);
  assert.deepEqual(allowed.calls,[['report','report'],['read','directAudio/other/other_peer/selected']]);
});
test('general audio access requires verification, conversation membership and available upload quota', async () => {
  const config = { enabled: true, open: true };
  const options = { config, participants: ['one', 'new-member'] };
  assert.equal((await call(options)).res.code, 201);
  assert.equal((await call({ ...options, verified: false })).res.code, 403);
  assert.equal((await call({ ...options, participants: ['outside', 'new-member'] })).res.code, 403);
  assert.equal((await call({ ...options, participants: ['one', 'one'] })).res.code, 403);
  const capped = await call({ ...options, quota: false });
  assert.equal(capped.res.code, 429);
  assert.deepEqual(capped.calls, []);
  const denied = await call({ ...options, written: 403 });
  assert.equal(denied.res.code, 403);
  assert.equal(denied.calls.at(-1)[0], 'delete');
});
test('audio pilot stays off until explicitly enabled and requires both participants', async () => {
  for (const options of [{}, { config: { ...pilot, enabled: false } },
    { config: pilot, participants: ['one', 'outside'] }, { config: pilot, participants: ['other', 'two'] }]) {
    const { res, calls } = await call(options);
    assert.equal(res.code, 403);
    assert.deepEqual(calls, []);
  }
  assert.equal((await call({ token: null })).res.code, 401);
});

test('audio pilot writes with the user token and cleans up a rejected publication', async () => {
  const object = 'directAudio/one/one_two/message';
  const allowed = await call({ config: pilot });
  assert.equal(allowed.res.code, 201);
  assert.deepEqual(allowed.calls, [['save', object], ['write', { senderId: 'one', text: 'Áudio de teste', replyTo: undefined }]]);
  const blocked = await call({ config: pilot, written: 403 });
  assert.equal(blocked.res.code, 403);
  assert.equal(blocked.res.body.code, 'permission-denied');
  assert.deepEqual(blocked.calls.at(-1), ['delete', object, '5']);
  const retry = await call({ config: pilot, message: fields });
  assert.equal(retry.res.code, 409);
  assert.deepEqual(retry.calls, []);
});

test('audio download returns private bytes only for a current message', async () => {
  const msg = { audioAsset: true, senderId: 'two' };
  const options = { method: 'GET', config: pilot };
  const allowed = await call({ ...options, message: msg });
  assert.equal(allowed.res.code, 200);
  assert.equal(allowed.res.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(allowed.res.body, wav);
  for (const message of [null, { ...msg, deletedAt: true }, { ...msg, senderId: 'outside' }]) {
    const denied = await call({ ...options, message });
    assert.equal(denied.res.code, 404);
    assert.deepEqual(denied.calls, []);
  }
});

test('only the author can retry cleanup after the audio message is deleted', async () => {
  const options = { method: 'DELETE', config: pilot };
  const own = { audioAsset: true, senderId: 'one', deletedAt: true };
  const allowed = await call({ ...options, message: own });
  assert.equal(allowed.res.code, 204);
  assert.deepEqual(allowed.calls, [['delete', 'directAudio/one/one_two/message', undefined]]);
  for (const message of [{ ...own, deletedAt: false }, { ...own, senderId: 'two' }]) {
    const denied = await call({ ...options, message });
    assert.equal(denied.res.code, 403);
    assert.deepEqual(denied.calls, []);
  }
});
