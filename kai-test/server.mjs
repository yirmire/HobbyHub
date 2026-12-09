import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { region } from 'firebase-functions/v1';
import { isTestKey, isTestSecret, kaiApi } from './kai-api.mjs';
import { kaiHttp } from './http.mjs';
import { verificationService } from './verification.mjs';

const project = 'demo-hobbyhub';
const location = 'southamerica-east1';
const localHost = /^127\.0\.0\.1:\d+$/;
const emulatorOnly = () => process.env.FUNCTIONS_EMULATOR === 'true' && process.env.GCLOUD_PROJECT === project &&
  localHost.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') && localHost.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '');
const origins = ['http://127.0.0.1:3000', 'http://localhost:3000'];
const secret = defineSecret('KID_SECRET_KEY');
const key = defineString('KID_PUBLISHABLE_KEY', { default: '' });
const app = initializeApp({ projectId: project });
const store = getFirestore(app);
// Resolve the secret lazily so account deletion can revoke local access even if Kai is down.
const provider = Object.fromEntries(['claim', 'challenge', 'session', 'deleteSession'].map(method => [
  method, value => kaiApi(secret.value())[method](value)
]));
const service = verificationService(store, provider);
const handler = kaiHttp({
  verify: token => getAuth(app).verifyIdToken(token, true).catch(() => null),
  config: () => ({
    publishableKey: isTestSecret(secret.value()) && isTestKey(key.value()) ? key.value() : undefined
  }),
  service
});

export const kaiTest = onRequest({ region: location, cors: origins, secrets: [secret], timeoutSeconds: 45 },
  (req, res) => {
    if (!emulatorOnly()) return res.status(404).end();
    return handler(req, res);
  });

export const kaiTestAccountDeleted = region(location).runWith({ secrets: ['KID_SECRET_KEY'], failurePolicy: true })
  .auth.user().onDelete(async user => {
    if (!emulatorOnly()) return;
    try {
      await service.deleteAccount(user.uid);
    } catch {
      // Error payloads from the provider can include identifiers. Let Firebase retry with a fixed message.
      throw new Error('Falha ao excluir uma sessão Kai de teste.');
    }
  });
