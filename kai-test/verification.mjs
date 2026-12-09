import { createHash, randomUUID } from 'node:crypto';
import { KaiError } from './kai-api.mjs';

const minute = 60000;
const day = 24 * 60 * minute;
const maxProofAge = 30 * day;
const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isId = id => typeof id === 'string' && idPattern.test(id);
const digest = value => createHash('sha256').update(value).digest('hex');

export class VerificationError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function adultDecision(session, sessionId, now) {
  if (!isId(sessionId) || session?.sessionId !== sessionId || session.jurisdiction !== 'BR') return { status: 'denied' };
  const evidence = session.ageVerification;
  if (!evidence) return { status: 'needs-verification' };
  const { verifiedAge, verifiedAt } = evidence;
  const verifiedTime = typeof verifiedAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(verifiedAt)
    ? Date.parse(verifiedAt) : NaN;
  if (!Number.isInteger(verifiedAge) || verifiedAge < 18 ||
      !Number.isFinite(verifiedTime) || verifiedTime > now || verifiedTime + maxProofAge <= now) {
    return { status: 'denied' };
  }
  return { status: 'approved', validUntil: new Date(Math.min(now + day, verifiedTime + maxProofAge)) };
}

export function verificationService(db, provider, clock = Date.now) {
  const account = uid => db.doc('kaiAccounts/' + uid);
  const approval = uid => db.doc('adultAccess/' + uid);
  const closed = uid => db.doc('artifacts/hubbyhub-98c71/closedAccounts/' + uid);
  const reference = (kind, id) => db.doc('kaiReferences/' + digest(kind + ':' + id.toLowerCase()));

  async function readAccount(tx, uid) {
    const [state, blocked] = await tx.getAll(account(uid), closed(uid));
    if (blocked.exists || state.data()?.deleted) throw new VerificationError(403, 'denied');
    return state.data();
  }

  function requireAttempt(state, attemptId) {
    if (!isId(attemptId) || state?.attemptId !== attemptId) throw new VerificationError(409, 'stale-attempt');
  }

  async function saveReference(tx, uid, kind, id) {
    const owner = reference(kind, id);
    const previous = await tx.get(owner);
    if (previous.exists && previous.data().uid !== uid) throw new VerificationError(409, 'used-result');
    if (!previous.exists) tx.create(owner, { uid });
    tx.set(account(uid).collection('providerRefs').doc(owner.id), { kind, id });
  }

  async function start(uid, restart) {
    const now = clock();
    return db.runTransaction(async tx => {
      const state = await readAccount(tx, uid);
      if (state?.status === 'claiming' && state.claimedAt + 30000 > now) {
        throw new VerificationError(409, 'pending');
      }
      if (!restart && state?.attemptId && now < state.startedAt + day) {
        const { attemptId, challengeId, sessionId, status } = state;
        return { attemptId, challengeId, sessionId, status };
      }
      if (state?.startedAt + 30000 > now) throw new VerificationError(429, 'try-later');
      const fresh = { attemptId: randomUUID(), startedAt: now, status: 'ready' };
      tx.set(account(uid), fresh);
      tx.delete(approval(uid));
      return { attemptId: fresh.attemptId, status: fresh.status };
    });
  }

  async function claim(uid, attemptId, token) {
    if (typeof token !== 'string' || !/^\S{1,4096}$/.test(token)) throw new VerificationError(400, 'invalid-token');
    const consumed = db.doc('kaiClaimDigests/' + digest(token));
    await db.runTransaction(async tx => {
      const state = await readAccount(tx, uid);
      requireAttempt(state, attemptId);
      if ((await tx.get(consumed)).exists) throw new VerificationError(409, 'used-result');
      if (state.status !== 'ready' || state.startedAt + day <= clock()) throw new VerificationError(409, 'stale-attempt');
      tx.create(consumed, { expiresAt: new Date(clock() + day) });
      tx.update(account(uid), { status: 'claiming', claimedAt: clock() });
    });
    try {
      const result = await provider.claim(token);
      const { type, status } = result ?? {};
      const id = type === 'session' ? result.sessionId : result?.challengeId;
      if (!['session', 'challenge'].includes(type) || typeof status !== 'string' || !status || !isId(id)) {
        throw new VerificationError(502, 'invalid-result');
      }
      if ((type === 'session' && status !== 'PASS') || ['FAIL', 'PROHIBITED'].includes(status)) {
        throw new VerificationError(403, 'denied');
      }
      const deleted = await db.runTransaction(async tx => {
        const state = (await tx.get(account(uid))).data();
        if (!state?.deleted) requireAttempt(state, attemptId);
        await saveReference(tx, uid, type, id);
        if (!state?.deleted) {
          tx.update(account(uid), type === 'session'
            ? { sessionId: id, status: 'needs-verification' }
            : { challengeId: id, status: 'pending' });
        }
        return state?.deleted === true;
      });
      if (deleted) {
        await deleteAccount(uid);
        throw new VerificationError(403, 'denied');
      }
    } catch (error) {
      await db.runTransaction(async tx => {
        const state = (await tx.get(account(uid))).data();
        if (state?.attemptId === attemptId && state.status === 'claiming') {
          tx.update(account(uid), { status: 'retry' });
        }
      });
      if (error instanceof KaiError && [400, 404, 409, 410].includes(error.status)) {
        throw new VerificationError(409, 'invalid-token');
      }
      throw error;
    }
    return { status: 'claimed' };
  }

  async function refresh(uid, attemptId) {
    const checkId = randomUUID();
    const initial = await db.runTransaction(async tx => {
      const state = await readAccount(tx, uid);
      requireAttempt(state, attemptId);
      if (state.startedAt + day <= clock()) return { status: 'retry' };
      if (!state.sessionId && !state.challengeId) return { status: state.status };
      if (state.checkedAt + 2000 > clock()) throw new VerificationError(429, 'try-later');
      tx.update(account(uid), { checkedAt: clock(), checkId });
      return state;
    });
    let { sessionId } = initial;
    if (!sessionId && !initial.challengeId) return { status: initial.status };

    let status = 'pending';
    let validUntil;
    if (!sessionId) {
      const result = await provider.challenge(initial.challengeId);
      if (result?.status === 'PASS') {
        if (!isId(result.sessionId)) throw new VerificationError(502, 'invalid-result');
        sessionId = result.sessionId;
        // Save the promoted session before looking up proof so transient failures can be retried.
        await db.runTransaction(async tx => {
          const state = await readAccount(tx, uid);
          requireAttempt(state, attemptId);
          if (state.checkId !== checkId) throw new VerificationError(409, 'stale-attempt');
          await saveReference(tx, uid, 'session', sessionId);
          tx.update(account(uid), { sessionId });
        });
      } else if (result?.status === 'FAIL' ||
          (result?.expiresAt && Date.parse(result.expiresAt) <= clock())) {
        status = 'denied';
      } else if (!['PENDING', 'IN_PROGRESS'].includes(result?.status)) {
        throw new VerificationError(502, 'invalid-result');
      }
    }
    if (sessionId) {
      try {
        ({ status, validUntil } = adultDecision(await provider.session(sessionId), sessionId, clock()));
      } catch (error) {
        if (!(error instanceof KaiError) || ![404, 410].includes(error.status)) throw error;
        status = 'denied';
      }
    }
    await db.runTransaction(async tx => {
      const state = await readAccount(tx, uid);
      requireAttempt(state, attemptId);
      if (state.checkId !== checkId) throw new VerificationError(409, 'stale-attempt');
      tx.update(account(uid), { status });
      if (status === 'approved') tx.set(approval(uid), { policyVersion: 1, validUntil });
      else tx.delete(approval(uid));
    });
    return { status };
  }

  async function removeSession(id) {
    try {
      await provider.deleteSession(id);
    } catch (error) {
      if (!(error instanceof KaiError) || ![404, 410].includes(error.status)) throw error;
    }
  }

  async function deleteAccount(uid) {
    await db.runTransaction(async tx => {
      tx.set(account(uid), { deleted: true });
      tx.delete(approval(uid));
    });
    const refs = await account(uid).collection('providerRefs').get();
    const sessions = new Set();
    for (const ref of refs.docs) {
      const { kind, id } = ref.data();
      if (kind === 'session') sessions.add(id);
      else {
        try {
          const result = await provider.challenge(id);
          if (result?.status === 'PASS' && isId(result.sessionId)) {
            const owner = (await reference('session', result.sessionId).get()).data();
            if (!owner || owner.uid === uid) sessions.add(result.sessionId);
          }
        } catch (error) {
          if (!(error instanceof KaiError) || ![404, 410].includes(error.status)) throw error;
        }
      }
    }
    for (const id of sessions) await removeSession(id);
    const batch = db.batch();
    for (const ref of refs.docs) {
      batch.delete(ref.ref);
      const { kind, id } = ref.data();
      batch.delete(reference(kind, id));
    }
    await batch.commit();
  }

  return { start, claim, refresh, deleteAccount };
}
