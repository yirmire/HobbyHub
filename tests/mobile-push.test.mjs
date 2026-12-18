import assert from 'node:assert/strict';
import test from 'node:test';
import { createMobilePushSender, deliverNewNowNotices, pushMessage, summarizePushResponse } from '../functions/mobile-push.mjs';

test('push payload uses a generic lock-screen notice and opens the notification inbox', () => {
  const payload = pushMessage('direct', 'direct-thread', ['device-token']);
  assert.deepEqual(payload.notification, { title: 'HobbyHub', body: 'Você recebeu uma mensagem direta.' });
  assert.equal(payload.webpush.fcmOptions.link, 'https://www.hobbyhub.app.br/?notificacoes=1');
  assert.equal(payload.webpush.notification.tag, 'direct-thread');
  assert.equal(Object.hasOwn(payload, 'data'), false);
});

test('Now delivery targets the original recipient and only new matches between pilot members', async () => {
  const sent = [];
  const send = async entry => sent.push(entry);
  const pilot = new Set(['first','second']);
  const entry = {matchId:'a'.repeat(64),actorId:'second',groupId:'group',expiresAt:Date.now()+50000};
  const old = {...entry,matchId:'b'.repeat(64)};
  await deliverNewNowNotices(send,{entries:[old]},{entries:[entry,entry,old,{...entry,matchId:'c'.repeat(64),actorId:'outsider'}]},'first',pilot);
  await deliverNewNowNotices(send,undefined,{entries:[entry]},'outsider',pilot);
  assert.deepEqual(sent,[{kind:'now',recipient:'first',actor:'second',matchId:entry.matchId,groupId:'group',expiresAt:entry.expiresAt}]);
  const payload=pushMessage('now','now-match-'+entry.matchId,['device'],{matchId:entry.matchId,ttl:42});
  assert.deepEqual(payload.notification,{title:'HobbyHub',body:'Você tem uma sugestão aceita no HobbyHub Now.'});
  assert.equal(payload.webpush.fcmOptions.link,'https://www.hobbyhub.app.br/#now-match='+entry.matchId);
  assert.equal(payload.webpush.headers.TTL,'42');
  assert.equal(Object.hasOwn(payload,'data'),false);
});

test('general rollout delivers a new Now match outside the pilot to its designated recipient', async () => {
  const sent = [];
  const entry = {matchId:'a'.repeat(64),actorId:'member-two',groupId:'group',expiresAt:Date.now()+50000};
  await deliverNewNowNotices(async notice=>sent.push(notice),{entries:[]},{entries:[entry,entry]},'member-one',null);
  assert.deepEqual(sent,[{kind:'now',recipient:'member-one',actor:'member-two',matchId:entry.matchId,groupId:'group',expiresAt:entry.expiresAt}]);
});

test('Now sends only to eligible recipient devices and respects muted communities and blocks', async () => {
  const sends=[];
  const preferences=new Set();
  let choices;
  const devices=['first','second','outsider'].map(uid=>({uid,token:uid+'-device',updatedAt:{toMillis:()=>Date.now()}}));
  const query={where:(_field,_op,uids)=>({orderBy:()=>({limit:()=>({get:async()=>({docs:devices.filter(device=>uids.includes(device.uid)).map(data=>({data:()=>data}))})})})})};
  const root={collection:()=>query,doc:path=>({
    get:async()=>({data:()=>({members:['first','second','outsider']})}),
    collection:name=>({doc:id=>path+'/'+name+'/'+id}),
    path
  })};
  const db={collection:()=>({doc:()=>({collection:root.collection})}),doc:path=>root.doc(path.replace('artifacts/project/','')),getAll:async(...refs)=>refs.map(ref=>({
    exists:preferences.has(ref.path||ref),
    data:()=>ref==='public/data/members/first/notificationSettings/main'?choices:undefined
  }))};
  const send=createMobilePushSender(db,{sendEachForMulticast:async payload=>sends.push(payload)},'project');
  const notice={kind:'now',actor:'second',recipient:'first',groupId:'group',matchId:'a'.repeat(64),expiresAt:Date.now()+50000};
  await send(notice);
  assert.deepEqual(sends[0].tokens,['first-device']);
  preferences.add('public/data/members/first/mutedCommunities/group');
  await send(notice);
  preferences.clear();
  preferences.add('public/data/members/second/blocked/first');
  await send(notice);
  await send({...notice,expiresAt:Date.now()-1000});
  assert.equal(sends.length,1);
  preferences.clear();
  choices={pushCommunities:false};
  await send(notice);
  choices={pushCommunities:true,pushNow:false};
  await send(notice);
  assert.equal(sends.length,1);
  choices={pushCommunities:false,pushNow:true};
  await send(notice);
  assert.equal(sends.length,2);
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
    collection: () => ({ doc: () => ({collection:root.collection}) }),
    doc:path=>root.doc(path.replace('artifacts/project/','')),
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
    collection: () => ({ doc: () => ({collection:root.collection}) }),
    doc:path=>root.doc(path.replace('artifacts/project/','')),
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

test('FCM response is classified without exposing token, message, or recipient',()=>{
 const response={responses:[{success:true,messageId:'secret'},{success:false,error:{code:'messaging/registration-token-not-registered',message:'secret'}},{success:false,error:{code:'messaging/third-party-auth-error'}},{success:false,error:{code:'messaging/server-unavailable'}},{success:false,error:{code:'arbitrary-secret'}}]};
 assert.deepEqual(summarizePushResponse(response),{accepted:1,invalid:1,credentials:1,transient:1,other:1});
});
