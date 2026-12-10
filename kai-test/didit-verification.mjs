import { randomUUID } from 'node:crypto';
import { DiditError, validDiditId } from './didit-api.mjs';

const day = 86400000;
const statusOf = value => typeof value === 'string' ? value.toLowerCase() : '';

export function diditDecision(result, session) {
  if (result?.environment !== 'sandbox' || result.session_kind !== 'user' ||
      result.session_id !== session.sessionId || result.vendor_data !== session.reference ||
      result.workflow_id !== session.workflowId || result.sandbox_scenario !== session.scenario) {
    return 'denied';
  }
  const status = statusOf(result.status);
  if (status !== 'approved') {
    return ['not started', 'in progress', 'in review', 'awaiting user', 'resubmitted'].includes(status) ? 'pending' : 'denied';
  }
  const checks = result.id_verifications;
  // Sandbox: require the document check's synthetic age and an automatic approval.
  return result.status_override === null && result.decision_trace?.decided_by === 'automatic' &&
    Array.isArray(checks) && checks.length === 1 && statusOf(checks[0]?.status) === 'approved' &&
    Number.isInteger(checks[0].age) && checks[0].age >= 18 && checks[0].age <= 130 ? 'approved' : 'denied';
}

export function diditVerification(db, provider, clock = Date.now) {
  const attempt = uid => db.doc('diditSandboxAttempts/' + uid);
  const access = uid => db.doc('adultAccess/' + uid);
  const closed = uid => db.doc('artifacts/hubbyhub-98c71/closedAccounts/' + uid);

  async function activeAttempt(tx, uid) {
    const [stored, blocked] = await tx.getAll(attempt(uid), closed(uid));
    if (blocked.exists) throw new DiditError(403, 'denied');
    return stored.data();
  }

  async function start(uid, scenario, restart = false) {
    const reference = randomUUID();
    const startedAt = clock();
    const existing = await db.runTransaction(async tx => {
      const record = await activeAttempt(tx, uid);
      if (!restart && record?.scenario === scenario && record.state === 'pending' && record.expiresAt > startedAt) {
        return true;
      }
      if (record && startedAt - record.startedAt < 30000) throw new DiditError(429, 'try-later');
      tx.set(attempt(uid), { reference, startedAt, scenario, state: 'starting' });
      tx.delete(access(uid));
      return false;
    });
    if (existing) return { status: 'pending' };

    const created = await provider.create(reference, scenario);
    let url;
    try { url = new URL(created?.url); } catch { throw new DiditError(503, 'invalid-result'); }
    const expiresAt = Date.parse(created?.expires_at);
    if (!validDiditId(created?.session_id) || created.session_kind !== 'user' ||
        created.workflow_id !== provider.workflowId || created.vendor_data !== reference ||
        !Number.isFinite(expiresAt) || expiresAt <= clock() ||
        url.origin !== 'https://verify.didit.me' || url.username || url.password ||
        !/^\/(?:[a-z-]+\/)?session\//i.test(url.pathname)) {
      throw new DiditError(503, 'invalid-result');
    }
    await db.runTransaction(async tx => {
      const current = await activeAttempt(tx, uid);
      if (current?.reference !== reference) throw new DiditError(409, 'stale-attempt');
      tx.update(attempt(uid), { sessionId: created.session_id, workflowId: provider.workflowId, expiresAt, state: 'pending' });
    });
    return { status: 'pending', url: url.href };
  }

  async function refresh(uid) {
    const checkId = randomUUID();
    const state = await db.runTransaction(async tx => {
      const record = await activeAttempt(tx, uid);
      if (!record?.sessionId) return null;
      if (record.expiresAt <= clock()) {
        if (record.state !== 'approved') tx.delete(access(uid));
        return null;
      }
      if (record.checkedAt + 2000 > clock()) throw new DiditError(429, 'try-later');
      tx.update(attempt(uid), { checkedAt: clock(), checkId });
      return record;
    });
    if (!state) return { status: 'retry' };

    const status = diditDecision(await provider.decision(state.sessionId), state);
    await db.runTransaction(async tx => {
      const current = await activeAttempt(tx, uid);
      if (current?.reference !== state.reference || current.checkId !== checkId || current.expiresAt <= clock()) {
        throw new DiditError(409, 'stale-attempt');
      }
      tx.update(attempt(uid), { state: status });
      if (status === 'approved') {
        const validUntil = new Date(state.startedAt + day);
        tx.set(access(uid), { policyVersion: 1, validUntil });
      } else {
        tx.delete(access(uid));
      }
    });
    return { status };
  }
  return { start, refresh };
}
