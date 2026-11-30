import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { defineString } from 'firebase-functions/params';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { audioLimit, audioObjectPath, privateAudioHandler } from './private-audio.mjs';

const project = 'hubbyhub-98c71';
const app = initializeApp({ projectId: project });
const audioBucketName = defineString('HOBBYHUB_PRIVATE_AUDIO_BUCKET', { default: '' });
const audioPilotParticipants = defineString('HOBBYHUB_AUDIO_PILOT_UIDS', { default: '' });
const firebaseWebKey = defineString('HOBBYHUB_FIREBASE_WEB_API_KEY', { default: '' });
const bucket = () => getStorage(app).bucket(audioBucketName.value());
const threadsPath = 'artifacts/' + project + '/dm_threads';
const firestoreUrl = 'https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents/' + threadsPath;
const str = stringValue => ({ stringValue });

async function asMember(path, token, options = {}) {
  return fetch(firestoreUrl + '/' + path, {
    ...options,
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10000)
  });
}
async function readFields(path, token) {
  const response = await asMember(path, token);
  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error('Não foi possível consultar a conversa.');
  return (await response.json()).fields;
}
const ports = {
  async verify(token) {
    const decoded = await getAuth(app).verifyIdToken(token).catch(error => {
      if (['auth/invalid-id-token','auth/id-token-expired','auth/argument-error'].includes(error.code)) return null;
      throw error;
    });
    if (!decoded?.email_verified || !firebaseWebKey.value()) return null;
    const checked = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(firebaseWebKey.value()), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(10000)
    });
    if ([400,401,403].includes(checked.status)) return null;
    if (!checked.ok) throw new Error('Não foi possível verificar a conta.');
    const record = (await checked.json()).users?.[0];
    return record?.localId === decoded.uid && record.emailVerified === true && record.disabled !== true &&
      (!record.validSince || Number(record.validSince) <= decoded.auth_time) ? decoded : null;
  },
  async settings() {
    const uids = [...new Set(audioPilotParticipants.value().split(',').map(uid => uid.trim()).filter(Boolean))];
    return { enabled: Boolean(audioBucketName.value()) && uids.length === 2 && uids.every(uid => /^[A-Za-z0-9_-]{1,180}$/.test(uid)), uids };
  },
  async readThread(threadId, token) {
    const fields = await readFields(threadId, token);
    return fields && { participants: fields.participants?.arrayValue?.values?.map(uid => uid.stringValue) };
  },
  async readMessage(threadId, messageId, token) {
    const fields = await readFields(threadId + '/messages/' + messageId, token);
    return fields && {
      senderId: fields.senderId?.stringValue,
      audioAsset: fields.audioAsset?.booleanValue === true,
      deletedAt: Object.hasOwn(fields, 'deletedAt')
    };
  },
  async createMessage(threadId, messageId, token, message) {
    const response = await asMember(threadId + '/messages/' + messageId + '?currentDocument.exists=false', token, {
      method: 'PATCH',
      body: JSON.stringify({ fields: {
        senderId: str(message.senderId),
        text: str(message.text),
        audioAsset: { booleanValue: true },
        createdAt: { integerValue: String(Date.now()) },
        ...(message.replyTo ? { replyTo: str(message.replyTo) } : {})
      } })
    });
    return response.status;
  },
  async saveAudio(path, bytes, type) {
    const file = bucket().file(path);
    try {
      await file.save(bytes, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: type, cacheControl: 'private, no-store' }
      });
      const [metadata] = await file.getMetadata();
      return metadata.generation;
    } catch (error) {
      if (Number(error.code) === 412) return null;
      throw error;
    }
  },
  async readAudio(path) {
    try {
      const [metadata] = await bucket().file(path).getMetadata();
      if (Number(metadata.size) > audioLimit || !metadata.generation) return null;
      const [bytes] = await bucket().file(path, { generation: metadata.generation }).download();
      return { bytes, type: metadata.contentType };
    } catch (error) {
      if (Number(error.code) === 404) return null;
      throw error;
    }
  },
  async deleteAudio(path, generation) {
    await bucket().file(path).delete({ preconditionOpts: { ifGenerationMatch: generation }, ignoreNotFound: true });
  }
};

const region = 'southamerica-east1';
const serviceAccount = 'hobbyhub-private-audio@' + project + '.iam.gserviceaccount.com';
export const privateAudio = onRequest({
  region, serviceAccount, cors: ['https://www.hobbyhub.app.br'],
  memory: '256MiB', timeoutSeconds: 30, maxInstances: 2, concurrency: 4
}, privateAudioHandler(ports));

export const removePrivateAudio = onDocumentWritten({
  region, serviceAccount, document: threadsPath + '/{threadId}/messages/{messageId}', retry: true, maxInstances: 2
}, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!audioBucketName.value() || before?.audioAsset !== true || before.deletedAt || (after && !after.deletedAt)) return;
  const { threadId, messageId } = event.params;
  if (typeof before.senderId !== 'string' || !/^[A-Za-z0-9_-]{1,180}$/.test(before.senderId)) return;
  await bucket().file(audioObjectPath(before.senderId, threadId, messageId)).delete({ ignoreNotFound: true });
});
