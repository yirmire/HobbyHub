import assert from 'node:assert/strict';

export async function seedAdultAccess(uid, validUntil = Date.now() + 3600000) {
  const { FIRESTORE_EMULATOR_HOST: host, GCLOUD_PROJECT: project } = process.env;
  assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  assert.match(project ?? '', /^demo-/);
  assert.match(uid, /^[a-zA-Z0-9_-]+$/);
  const response = await fetch(
    `http://${host}/v1/projects/${project}/databases/(default)/documents/adultAccess/${uid}`,
    {
      method: 'PATCH',
      headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      body: JSON.stringify({ fields: {
        policyVersion: { integerValue: '1' },
        validUntil: { timestampValue: new Date(validUntil).toISOString() }
      } })
    }
  );
  assert.equal(response.status, 200, await response.text());
}
