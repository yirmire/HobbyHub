// Test-mode integration only. A result from this module must never grant
// access to production resources or be treated as a verified legal guardian.
import { randomUUID } from 'node:crypto';
const testOrigin = 'https://kai-api.test.k-id.com/api/v1/';
const providerId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const accountId = /^[a-zA-Z0-9_-]{1,128}$/;
const validProviderId = value => typeof value === 'string' && providerId.test(value);
// Only predefined diagnostic labels and numeric gRPC codes are logged.
// Never log arbitrary exception messages, headers, identifiers or tokens.
export function ageTestErrorCode(error) {
  if (error?.message === 'Kai test key unavailable') return 'key-format';
  if (Object.hasOwn({3:1,4:1,5:1,7:1,8:1,9:1,10:1,13:1,14:1,16:1}, error?.code)) return 'grpc-' + error.code;
  if (error?.name === 'TimeoutError') return 'timeout';
  if (error?.message === 'Kai test service unavailable') return 'provider-unavailable';
  return 'unexpected';
}

export function createKaiTestApi(secret, fetchImpl = fetch) {
  if (typeof secret !== 'string' || !/^kgs_test_\S+$/.test(secret.trim())) {
    throw new Error('Kai test key unavailable');
  }
  const testSecret = secret.trim();
  async function request(path, query, body) {
    const url = new URL(path, testOrigin);
    if (query) url.search = new URLSearchParams(query).toString();
    const response = await fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + testSecret, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 400) {
      const data = await response.json();
      if (['NOT_FOUND', 'CLAIM_TOKEN_INVALID', 'CLAIM_TOKEN_ALREADY_CLAIMED'].includes(data?.error)) return null;
    }
    if (!response.ok) throw new Error('Kai test service unavailable');
    return response.json();
  }
  return {
    claim: claimToken => request('client/claim', null, { claimToken }),
    session: sessionId => request('session/get', { sessionId }),
    challenge: challengeId => request('challenge/get-status', { challengeId })
  };
}

// Keep provider identifiers in server-only documents, and prevent a single
// challenge or session from being associated with two HobbyHub accounts.
export function createAgeTestStore(db, projectId) {
  const root = db.collection('artifacts').doc(projectId);
  const records = root.collection('ageAssuranceTests');
  const references = root.collection('ageAssuranceTestReferences');
  return {
    async read(uid) {
      return (await records.doc(uid).get()).data() || null;
    },
    async startNew(uid) {
      return db.runTransaction(async tx => {
        const recordRef = records.doc(uid);
        const current = (await tx.get(recordRef)).data();
        if (current?.referenceId) {
          tx.create(recordRef.collection('previousAttempts').doc(String(current.version)), current);
        }
        const record = {
          attemptId: randomUUID(),
          state: 'not_started',
          checkedAt: Date.now(),
          version: (current?.version || 0) + 1
        };
        tx.set(recordRef, record);
        return record;
      });
    },
    async transition(uid, previous, next) {
      return db.runTransaction(async tx => {
        const recordRef = records.doc(uid);
        const current = (await tx.get(recordRef)).data();
        if ((current?.version || 0) !== (previous?.version || 0)) return null;
        const bindingRef = references.doc(next.referenceKind + '-' + next.referenceId);
        const bound = (await tx.get(bindingRef)).data();
        if (bound && (bound.uid !== uid || bound.attemptId !== current?.attemptId)) return null;
        const record = {
          ...(current?.attemptId ? { attemptId: current.attemptId } : {}),
          referenceKind: next.referenceKind,
          referenceId: next.referenceId,
          state: next.state,
          checkedAt: Date.now(),
          version: (current?.version || 0) + 1
        };
        if (!bound) tx.create(bindingRef, { uid, ...(current?.attemptId ? {attemptId: current.attemptId} : {}) });
        tx.set(recordRef, record);
        return record;
      });
    }
  };
}

export function createAgeTestService(api, store) {
  async function update(uid, previous, referenceKind, referenceId, state) {
    return store.transition(uid, previous, { referenceKind, referenceId, state });
  }
  async function refresh(uid, record) {
    if (!record?.referenceId) return { state: 'not_started' };
    if (record.referenceKind === 'challenge') {
      const result = await api.challenge(record.referenceId);
      if (!result || result.status === 'FAIL') {
        const updated = await update(uid, record, 'challenge', record.referenceId, 'not_confirmed');
        return { state: updated?.state || 'retry' };
      }
      if (result.status === 'PASS' && validProviderId(result.sessionId)) {
        record = await update(uid, record, 'session', result.sessionId.toLowerCase(), 'pending');
        if (!record) return { state: 'retry' };
      } else {
        return { state: ['PENDING', 'IN_PROGRESS'].includes(result.status) ? 'pending' : 'not_confirmed' };
      }
    }
    if (record.referenceKind !== 'session') return { state: 'not_confirmed' };
    const session = await api.session(record.referenceId);
    // ACTIVE alone is insufficient: require the adult classification and an
    // explicit verified age from k-ID, not an age claimed in the browser.
    const verified = validProviderId(session?.sessionId) && session.sessionId.toLowerCase() === record.referenceId &&
      session.status === 'ACTIVE' && session.ageStatus === 'LEGAL_ADULT' &&
      session.jurisdiction === 'BR' && Number.isInteger(session.ageVerification?.verifiedAge) &&
      session.ageVerification.verifiedAge >= 18;
    const state = verified ? 'verified_adult_test' : 'not_confirmed';
    const updated = await update(uid, record, 'session', record.referenceId, state);
    return { state: updated?.state || 'retry' };
  }
  const withAttempt = (record, result) => ({...result, ...(record?.attemptId ? {attemptId: record.attemptId} : {})});
  return {
    async startNew(uid) {
      const record = await store.startNew(uid);
      return withAttempt(record, {state:'not_started'});
    },
    async claim(uid, claimToken, attemptId) {
      const record = await store.read(uid);
      if (record?.attemptId !== attemptId) return withAttempt(record, {state:'retry'});
      const claim = await api.claim(claimToken);
      if (!claim) return withAttempt(record, { state: 'not_confirmed' });
      const session = claim.type === 'session' && claim.status === 'PASS' && validProviderId(claim.sessionId);
      const challenge = claim.type === 'challenge' && ['PENDING', 'IN_PROGRESS'].includes(claim.status) &&
        validProviderId(claim.challengeId);
      if (!session && !challenge) return withAttempt(record, { state: 'not_confirmed' });
      const bound = await update(uid, record, session ? 'session' : 'challenge',
        (session ? claim.sessionId : claim.challengeId).toLowerCase(), 'pending');
      return withAttempt(record, bound ? await refresh(uid, bound) : { state: 'retry' });
    },
    async status(uid) {
      const record = await store.read(uid);
      return withAttempt(record, await refresh(uid, record));
    }
  };
}

export function kaiAgeTestHandler({ verify, permitted, serviceFor, reportError = () => {} }) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (code, message) => res.status(code).json({ message });
    if (req.method !== 'POST') return fail(405, 'Método indisponível.');
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return fail(401, 'Entre na sua conta.');
    let phase = 'auth';
    try {
      const user = await verify(token);
      if (!user?.email_verified || !accountId.test(user.uid || '') || !permitted(user.uid)) {
        return fail(403, 'Ambiente de teste indisponível para esta conta.');
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Pedido inválido.');
      if (body.action === 'status' && Object.keys(body).length === 1) {
        phase = 'status-service';
        return res.status(200).json(await serviceFor().status(user.uid));
      }
      if (body.action === 'start-new' && Object.keys(body).length === 1) {
        phase = 'start-new-service';
        return res.status(200).json(await serviceFor().startNew(user.uid));
      }
      if (body.action === 'claim' && (Object.keys(body).length === 2 ||
          (Object.keys(body).length === 3 && validProviderId(body.attemptId))) &&
          (!Object.hasOwn(body,'attemptId') || validProviderId(body.attemptId)) &&
          typeof body.claimToken === 'string' && body.claimToken.trim() && body.claimToken.length <= 4096) {
        phase = 'claim-service';
        return res.status(200).json(await serviceFor().claim(user.uid, body.claimToken, ...(body.attemptId ? [body.attemptId] : [])));
      }
      return fail(400, 'Pedido inválido.');
    } catch (error) {
      reportError({ phase, code: ageTestErrorCode(error) });
      return fail(503, 'Não foi possível confirmar o teste. Tente novamente.');
    }
  };
}
