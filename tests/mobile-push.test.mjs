import assert from 'node:assert/strict';
import test from 'node:test';
import { createMobilePushSender, pushMessage } from '../functions/mobile-push.mjs';

test('push payload uses a generic lock-screen notice and opens the notification inbox', () => {
  const payload = pushMessage('direct', 'direct-thread', ['device-token']);
  assert.deepEqual(payload.notification, { title: 'HobbyHub', body: 'Você recebeu uma mensagem direta.' });
  assert.equal(payload.webpush.fcmOptions.link, 'https://www.hobbyhub.app.br/?notificacoes=1');
  assert.equal(payload.webpush.notification.tag, 'direct-thread');
  assert.equal(Object.hasOwn(payload, 'data'), false);
});

test('direct notifications only reach the other participant and honor block and mute', async () => {
  let muted = false;
  let blocked = false;
  const sends = [];
  const installed = [
    { uid: 'sender', token: 'sender-device' },
    { uid: 'peer', token: 'peer-device' },
    { uid: 'outsider', token: 'outsider-device' }
  ].map(data => ({ ...data, updatedAt: { toMillis: () => Date.now() } }));
  const devices = {
    where: (_field, _op, members) => ({
      orderBy: () => ({
        limit: () => ({ get: async () => ({ docs: installed.filter(d => members.includes(d.uid))
          .map(data => ({ data: () => data })) }) })
      })
    })
  };
  const root = {
    collection: () => devices,
    doc(path) {
      if (path.startsWith('dm_threads/')) return { get: async () => ({ data: () => ({ participants: ['sender', 'peer'] }) }) };
      return { collection: name => ({ doc: id => path + '/' + name + '/' + id }) };
    }
  };
  const db = {
    collection: () => ({ doc: () => root }),
    getAll: async () => [
      { data: () => undefined }, { exists: blocked }, { data: () => muted ? { muted: true } : undefined }, { exists: false }
    ]
  };
  const send = createMobilePushSender(db, { sendEachForMulticast: async payload => sends.push(payload) }, 'project');
  const notification = { kind:'direct', actor:'sender', threadId:'thread', tag:'direct-thread' };
  await send(notification);
  assert.deepEqual(sends[0].tokens, ['peer-device']);
  muted = true;
  await send(notification);
  muted = false;
  blocked = true;
  await send(notification);
  await send({ ...notification, actor:'outsider' });
  assert.equal(sends.length, 1);
});

test('mobile category preferences affect only their matching notifications and default to enabled', async () => {
  const installed = [{ uid: 'peer', token: 'device', updatedAt: { toMillis: () => Date.now() } }];
  const query = { where: () => query, orderBy: () => query, limit: () => query,
    get: async () => ({ docs: installed.map(data => ({ data: () => data })) }) };
  const root = {
    collection: name => name === 'mobilePushDevices' ? query : { doc: uid => name + '/' + uid },
    doc(path) {
      if (path.startsWith('dm_threads/')) return { get: async () => ({ data: () => ({ participants: ['author', 'peer'] }) }) };
      if (path.startsWith('public/data/groups/')) return { get: async () => ({ data: () => ({ members: ['author', 'peer'] }) }) };
      return { collection: name => ({ doc: id => path + '/' + name + '/' + id }) };
    }
  };
  let preferences;
  let sent;
  const db = {
    collection: () => ({ doc: () => root }),
    getAll: async (...refs) => refs.map(path => ({
      exists: path.includes('/following/'),
      data: () => path.endsWith('/notificationSettings/main') ? preferences :
        path.startsWith('localChatMemberships/') ? { cityId: 'city' } : undefined
    }))
  };
  const send = createMobilePushSender(db, { sendEachForMulticast: async () => { sent = true; } }, 'project');
  const byCategory = { pushDirect: ['direct'], pushFeed: ['post'], pushCommunities: ['group', 'local'], pushGlobal: ['global'] };
  const kinds = Object.values(byCategory).flat();
  async function delivery(kind) {
    sent = false;
    await send({kind, actor:'author', threadId:'thread', groupId:'group', cityId:'city', tag:kind});
    return sent;
  }
  for (const kind of kinds) assert.equal(await delivery(kind), true);
  for (const [category, disabled] of Object.entries(byCategory)) {
    preferences = { [category]: false };
    for (const kind of kinds) assert.equal(await delivery(kind), !disabled.includes(kind), category + ' vs ' + kind);
  }
  preferences = { interactions:false, pushFeed:true };
  assert.equal(await delivery('post'), false);
});
