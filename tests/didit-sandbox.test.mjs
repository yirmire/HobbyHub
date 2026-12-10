import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { diditSandboxApi } from '../kai-test/didit-api.mjs';
import { diditDecision } from '../kai-test/didit-verification.mjs';

test('Didit can create only unbilled sessions after verifying the credential environment', async () => {
  const workflow = randomUUID();
  const id = randomUUID();
  const seen = [];
  const request = async (url, options) => {
    const suffix = url.replace('https://verification.didit.me', '');
    assert.equal(options.headers['x-api-key'], 'sk_test_example');
    assert.equal(options.redirect, 'error');
    seen.push([suffix, options.method, options.body]);
    if (suffix === '/v3/webhook/destinations/') return Response.json([]);
    if (suffix === '/v3/sessions/?limit=1') return Response.json({ results: [{ session_id: id }] });
    if (suffix === `/v3/session/${id}/decision/`) return Response.json({ environment: 'sandbox' });
    assert.equal(suffix, '/v3/session/');
    return Response.json({ session_id: id });
  };
  assert.throws(() => diditSandboxApi('sk_live_example', workflow, request), { code: 'configuration-required' });
  assert.deepEqual(seen, []);
  const api = diditSandboxApi('sk_test_example', workflow, request);
  await assert.rejects(api.create('ref', 'invented'), { code: 'invalid-request' });
  assert.equal((await api.create('ref', 'approve')).session_id, id);
  assert.deepEqual(seen.map(item => item.slice(0, 2)), [
    ['/v3/webhook/destinations/', 'GET'],
    ['/v3/sessions/?limit=1', 'GET'],
    [`/v3/session/${id}/decision/`, 'GET'],
    ['/v3/session/', 'POST']
  ]);
  assert.deepEqual(JSON.parse(seen[3][2]), {
    workflow_id: workflow, vendor_data: 'ref', sandbox_scenario: 'approve', language: 'pt', session_expiration_time: 3600
  });

  for (const destinations of [[{ environment: 'live' }], [{ environment: 'sandbox' }, {}], { results: [] }]) {
    const api = diditSandboxApi('sk_test_example', workflow, async (_url, options) => {
      assert.equal(options.method, 'GET');
      return Response.json(destinations);
    });
    await assert.rejects(api.create('ref', 'approve'), { code: 'sandbox-unconfirmed' });
  }
});

test('Didit access requires a matching sandbox result and an automatic adult document check', () => {
  const session = { sessionId: randomUUID(), workflowId: randomUUID(), reference: randomUUID(), scenario: 'approve' };
  const result = {
    session_id: session.sessionId, workflow_id: session.workflowId, vendor_data: session.reference,
    sandbox_scenario: 'approve', session_kind: 'user', environment: 'sandbox', status: 'Approved',
    status_override: null, decision_trace: { decided_by: 'automatic' },
    id_verifications: [{ status: 'Approved', age: 18 }]
  };
  assert.equal(diditDecision(result, session), 'approved');
  for (const overrides of [
    { environment: 'live' }, { vendor_data: 'other-account' }, { session_id: randomUUID() },
    { workflow_id: randomUUID() }, { sandbox_scenario: 'decline_minimum_age' },
    { id_verifications: [] }, { age: 18, id_verifications: undefined },
    { id_verifications: [{ status: 'Approved', age: 17 }] },
    { status_override: { automatic_status: 'Declined' } }, { decision_trace: { decided_by: 'manual' } },
    { status: 'Expired' }, { status: 'Abandoned' }
  ]) {
    assert.equal(diditDecision({ ...result, ...overrides }, session), 'denied');
  }
  assert.equal(diditDecision({ ...result, status: 'In Review' }, session), 'pending');
  assert.equal(diditDecision({ ...result, status: 'Not Started' }, session), 'pending');
});
