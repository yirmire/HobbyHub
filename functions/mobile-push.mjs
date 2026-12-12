import {loadPushAgeAccess} from './age-access-policy.mjs';
const origin = 'https://www.hobbyhub.app.br';
const validId = /^[A-Za-z0-9_-]{1,180}$/;
const deviceLifetime = 60 * 86400000;
const pushPreference = Object.freeze({
  direct: 'pushDirect', post: 'pushFeed', group: 'pushCommunities',
  local: 'pushCommunities', global: 'pushGlobal', now: 'pushNow'
});
const nowMatchId = /^[a-f0-9]{64}$/;

export async function deliverNewNowNotices(send, before, after, recipient, pilotMembers) {
  if (pilotMembers && !pilotMembers.has(recipient)) return;
  const seen = new Set((before?.entries || []).map(entry => entry.matchId));
  for (const entry of after?.entries || []) {
    if (seen.has(entry.matchId) || (pilotMembers && !pilotMembers.has(entry.actorId))) continue;
    seen.add(entry.matchId);
    await send({
      kind:'now', recipient, actor:entry.actorId, matchId:entry.matchId,
      groupId:entry.groupId, expiresAt:entry.expiresAt
    });
  }
}

export function pushMessage(kind, tag, tokens, {matchId, ttl = 3600} = {}) {
  const body = {
    direct: 'Você recebeu uma mensagem direta.',
    post: 'Há uma nova publicação no seu feed.',
    group: 'Uma das suas comunidades tem novidades.',
    global: 'Há uma nova mensagem no chat global.',
    local: 'Há uma nova mensagem no chat da sua comunidade.',
    now: 'Você tem uma sugestão aceita no HobbyHub Now.'
  }[kind];
  return {
    tokens,
    notification: { title: 'HobbyHub', body },
    webpush: {
      headers: { TTL: String(ttl) },
      notification: { tag, icon: origin + '/icon-192.png' },
      fcmOptions: { link: origin + (kind === 'now' ? '/#now-match=' + matchId : '/?notificacoes=1') }
    }
  };
}

export function createMobilePushSender(db, messaging, project, {ageAccessEnabled=()=>false,ageAccessPilotMembers=()=>null,ageTransitionEnabled=()=>false}={}) {
  const root = db.collection('artifacts').doc(project);
  const devices = root.collection('mobilePushDevices');
  const member = uid => root.doc('public/data/members/' + uid);
  return async function send({ kind, actor, groupId, threadId, cityId, tag, recipient, matchId, expiresAt }) {
    if (!Object.hasOwn(pushPreference, kind) || typeof actor !== 'string' || !validId.test(actor)) return;
    const enabled=ageAccessEnabled();
    const ageAccess=await loadPushAgeAccess(db,project,enabled,enabled?ageAccessPilotMembers():null,{transitionEnabled:ageTransitionEnabled()===true});
    if(!await ageAccess(actor))return;
    let recipients;
    if (kind === 'direct') {
      if (!validId.test(threadId || '')) return;
      const thread = (await root.doc('dm_threads/' + threadId).get()).data();
      if (!thread?.participants?.includes(actor)) return;
      recipients = thread.participants.filter(uid => uid !== actor && validId.test(uid));
    } else if (kind === 'group' || kind === 'now') {
      if (!validId.test(groupId || '')) return;
      const group = (await root.doc('public/data/groups/' + groupId).get()).data();
      if (kind === 'now') {
        if (!validId.test(recipient || '') || recipient === actor || !nowMatchId.test(matchId || '') ||
            !Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
            !group?.members?.includes(actor) || !group.members.includes(recipient)) return;
        recipients = [recipient];
        tag = 'now-match-' + matchId;
      } else {
        recipients = [...new Set(group?.members || [])].filter(uid => uid !== actor && validId.test(uid));
      }
    }
    if (recipients && !recipients.length) return;
    const audiences = [];
    if (!recipients) audiences.push(devices);
    else for (let index = 0; index < recipients.length; index += 25) {
      audiences.push(devices.where('uid', 'in', recipients.slice(index, index + 25)));
    }

    const sentTokens = new Set();
    for (const audience of audiences) {
      let cursor;
      do {
        const ordered = audience.orderBy('__name__').limit(100);
        const page = await (cursor ? ordered.startAfter(cursor) : ordered).get();
        const eligible = page.docs.flatMap(doc => {
          const data = doc.data();
          return data.uid !== actor && typeof data.uid === 'string' && validId.test(data.uid) && typeof data.token === 'string' &&
            (data.updatedAt?.toMillis?.() || 0) > Date.now() - deviceLifetime ? [data] : [];
        });
        const accountIds = [...new Set(eligible.map(device => device.uid))];
        const preferences = new Map(await Promise.all(accountIds.map(async uid => {
          if(!await ageAccess(uid))return [uid,false];
          const refs = [member(uid).collection('notificationSettings').doc('main'), member(uid).collection('blocked').doc(actor)];
          if (kind === 'direct') refs.push(member(uid).collection('privateMuted').doc(threadId), member(actor).collection('blocked').doc(uid));
          if (kind === 'group') refs.push(member(uid).collection('mutedCommunities').doc(groupId));
          if (kind === 'now') refs.push(member(uid).collection('mutedCommunities').doc(groupId),
            member(actor).collection('blocked').doc(uid), root.doc('closedAccounts/' + uid), root.doc('closedAccounts/' + actor));
          if (kind === 'post') refs.push(member(uid).collection('following').doc(actor));
          if (kind === 'local') refs.push(root.collection('localChatMemberships').doc(uid));
          const [notificationSettings, blocked, setting, extra, recipientClosed, actorClosed] = await db.getAll(...refs);
          const choices = notificationSettings.data();
          const preference = kind === 'now' ? choices?.pushNow ?? choices?.pushCommunities : choices?.[pushPreference[kind]];
          if (blocked.exists || preference === false) return [uid, false];
          if (kind === 'direct') {
            const mute = setting.data();
            return [uid, !extra.exists && !(mute?.muted && (!mute.until || mute.until > Date.now()))];
          }
          if (kind === 'group') return [uid, !setting.exists];
          if (kind === 'now') return [uid, !setting.exists && !extra.exists && !recipientClosed.exists && !actorClosed.exists];
          if (kind === 'post') return [uid, setting.exists && choices?.interactions !== false];
          if (kind === 'local') return [uid, setting.data()?.cityId === cityId];
          return [uid, true];
        })));
        const batch = eligible.filter(device => {
          if (!preferences.get(device.uid) || sentTokens.has(device.token)) return false;
          sentTokens.add(device.token);
          return true;
        });
        if (batch.length) {
          const ttl = kind === 'now' ? Math.min(3600, Math.floor((expiresAt - Date.now()) / 1000)) : 3600;
          if (ttl <= 0) return;
          await messaging.sendEachForMulticast(pushMessage(kind, tag, batch.map(item => item.token), {matchId, ttl}));
        }
        cursor = page.docs.length === 100 ? page.docs.at(-1) : null;
      } while (cursor);
    }
  };
}
