import { createHash, randomUUID } from 'node:crypto';

const id = /^[A-Za-z0-9_-]{1,128}$/;
const windows = new Set(['now', 'today', 'week']);
const goals = new Set(['meet', 'learn', 'share']);
const brasiliaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
});

function deadline(time, now) {
  if (time === 'now') return now + 2 * 3600000;
  const [year, month, day] = brasiliaDate.format(now).split('-').map(Number);
  const midnight = new Date(Date.UTC(year, month - 1, day, 3));
  const days = time === 'today' ? 1 : (8 - midnight.getUTCDay()) % 7 || 7;
  return midnight.getTime() + days * 86400000;
}

function active(intent, now) {
  return intent?.status === 'active' && intent.expiresAt > now;
}

function currentNotices(data, now) {
  return (data?.entries ?? []).filter(entry => entry.expiresAt > now);
}

export async function hobbyHubNowNotices(db, projectId, uid, now = Date.now()) {
  if (!id.test(projectId ?? '') || !id.test(uid ?? '')) return [];
  const ref = db.doc(`artifacts/${projectId}/nowInboxes/${uid}`);
  return currentNotices((await ref.get()).data(), now);
}

export function hobbyHubNowPilot(db, { projectId, groupId, accessDb = db, clock = Date.now, increment, isPilotMember = () => true }) {
  if (!id.test(projectId ?? '') || !id.test(groupId ?? '')) throw new Error('Comunidade do piloto não configurada.');
  const root = db.collection('artifacts').doc(projectId);
  const group = accessDb.doc(root.path + '/public/data/groups/' + groupId);
  const pilot = root.collection('nowPilots').doc(groupId);
  const intentions = pilot.collection('nowIntentions');
  const matches = pilot.collection('nowMatches');
  const dailyMetrics = root.collection('nowDailyMetrics');
  function recordMetric(transaction, now, field, amount = 1) {
    if (increment && amount > 0) {
      transaction.set(dailyMetrics.doc(brasiliaDate.format(now)), { [field]: increment(amount) }, { merge: true });
    }
  }
  const blocked = (uid, peer) => accessDb.doc(`${root.path}/public/data/members/${uid}/blocked/${peer}`);
  const closed = uid => accessDb.doc(`${root.path}/closedAccounts/${uid}`);
  const adolescent = uid => accessDb.doc(`${root.path}/adolescentProtection/${uid}`);
  const matchKey = (first, second) => createHash('sha256').update([first, second].sort().join(':')).digest('hex');

  async function members() {
    return new Set((await group.get()).data()?.members ?? []);
  }

  async function canPair(groupMembers, uid, peer) {
    if (uid === peer || !groupMembers.has(uid) || !groupMembers.has(peer) ||
        !isPilotMember(uid) || !isPilotMember(peer)) return false;
    const blocks = await accessDb.getAll(blocked(uid, peer), blocked(peer, uid), closed(uid), closed(peer), adolescent(uid), adolescent(peer));
    return blocks.every(record => !record.exists);
  }

  function compatible(source, target, now) {
    return active(source, now) && active(target, now) &&
      source.hobby === target.hobby && source.time === target.time;
  }

  return {
    async currentIntent(uid) {
      if (!id.test(uid ?? '')) return null;
      const intent = (await intentions.doc(uid).get()).data();
      if (!active(intent, clock())) return null;
      const { activity, hobby, time, goal, expiresAt } = intent;
      return { activity, hobby, time, goal, expiresAt };
    },
    async available(uid) {
      if (!id.test(uid ?? '') || !isPilotMember(uid)) return false;
      const [community, closure, protectedAge] = await accessDb.getAll(group, closed(uid), adolescent(uid));
      return !closure.exists && !protectedAge.exists && community.data()?.members?.includes(uid) === true;
    },
    async publish(uid, { activity, hobby, time, goal, optIn }) {
      if (!id.test(uid ?? '') || optIn !== true || typeof activity !== 'string' ||
          !activity.trim() || activity.trim().length > 100 || typeof hobby !== 'string' ||
          !hobby.trim() || hobby.trim().length > 60 || !windows.has(time) || !goals.has(goal)) {
        throw new Error('Intenção inválida.');
      }
      const now = clock();
      const intent = {
        id: randomUUID(), status: 'active', activity: activity.trim(),
        hobby: hobby.trim().toLocaleLowerCase('pt-BR'), time, goal,
        createdAt: now, expiresAt: deadline(time, now)
      };
      intent.purgeAt = new Date(intent.expiresAt);
      return db.runTransaction(async transaction => {
        if (!isPilotMember(uid) || !(await members()).has(uid) ||
            (await accessDb.getAll(closed(uid), adolescent(uid))).some(record => record.exists)) {
          throw new Error('Comunidade indisponível.');
        }
        transaction.set(intentions.doc(uid), intent);
        recordMetric(transaction, now, 'intentionsCreated');
        return { id: intent.id, expiresAt: intent.expiresAt };
      });
    },

    async cancel(uid) {
      if (!id.test(uid ?? '')) return false;
      return db.runTransaction(async transaction => {
        const ref = intentions.doc(uid);
        if (!(await transaction.get(ref)).exists) return false;
        transaction.delete(ref);
        return true;
      });
    },

    async suggest(uid) {
      if (!id.test(uid ?? '')) return [];
      return db.runTransaction(async transaction => {
        const now = clock();
        const groupMembers = await members();
        if (!groupMembers.has(uid)) return [];
        const source = (await transaction.get(intentions.doc(uid))).data();
        if (!active(source, now)) return [];
        const candidates = await transaction.get(intentions.where('hobby', '==', source.hobby));
        const result = [];
        const toCreate = [];
        for (const candidate of candidates.docs) {
          const peer = candidate.id, target = candidate.data();
          if (!compatible(source, target, now) || !await canPair(groupMembers, uid, peer)) continue;
          const matchId = matchKey(source.id, target.id);
          const ref = matches.doc(matchId);
          const saved = (await transaction.get(ref)).data();
          if (saved?.responses && Object.values(saved.responses).includes('dismissed')) continue;
          if (!saved) toCreate.push([ref, {
            participants: [uid, peer].sort(), intentIds: { [uid]: source.id, [peer]: target.id }, responses: {},
            purgeAt: new Date(Math.min(source.expiresAt, target.expiresAt))
          }]);
          result.push({
            id: matchId, hobby: target.hobby, time: target.time, goal: target.goal,
            accepted: saved?.responses?.[uid] === 'accepted',
            mutual: saved?.responses?.[uid] === 'accepted' && saved.responses[peer] === 'accepted'
          });
          if (result.length === 5) break;
        }
        for (const [ref, match] of toCreate) transaction.create(ref, match);
        recordMetric(transaction, now, 'suggestionsCreated', toCreate.length);
        return result;
      });
    },

    async respond(uid, matchId, response) {
      if (!id.test(uid ?? '') || !/^[a-f0-9]{64}$/.test(matchId ?? '') ||
          !['accepted', 'dismissed', 'status'].includes(response)) return { state: 'unavailable' };
      return db.runTransaction(async transaction => {
        const ref = matches.doc(matchId);
        const match = (await transaction.get(ref)).data();
        if (!match?.participants?.includes(uid)) return { state: 'unavailable' };
        const peer = match.participants.find(person => person !== uid);
        if (!await canPair(await members(), uid, peer)) return { state: 'unavailable' };
        const [source, target] = (await transaction.getAll(intentions.doc(uid), intentions.doc(peer))).map(record => record.data());
        const now = clock();
        if (!compatible(source, target, now) || source.id !== match.intentIds[uid] || target.id !== match.intentIds[peer]) {
          return { state: 'unavailable' };
        }
        const responses = match.responses;
        if (Object.values(responses).includes('dismissed')) return { state: 'unavailable' };
        if (response !== 'status' && responses[uid] !== response) {
          if (response === 'accepted' && responses[peer] === 'accepted') {
            const inbox = root.collection('nowInboxes').doc(peer);
            const entries = currentNotices((await transaction.get(inbox)).data(), now);
            transaction.set(inbox, { entries: [
              { matchId, groupId, actorId: uid, createdAt: now, expiresAt: Math.min(source.expiresAt, target.expiresAt) },
              ...entries
            ].slice(0, 30) });
            recordMetric(transaction, now, 'mutualAccepts');
          }
          responses[uid] = response;
          transaction.update(ref, { responses });
        }
        if (responses[uid] === 'dismissed') return { state: 'unavailable' };
        // The caller still has to use the existing contact flow. This never opens a chat.
        if (responses[uid] === 'accepted' && responses[peer] === 'accepted') return { state: 'mutual', peer };
        return { state: responses[uid] === 'accepted' ? 'waiting' : 'suggested' };
      });
    }
  };
}
