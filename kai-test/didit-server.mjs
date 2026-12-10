import { loadEnvFile } from 'node:process';
import express from 'express';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { DiditError, diditSandboxApi } from './didit-api.mjs';
import { diditVerification } from './didit-verification.mjs';

try {
  loadEnvFile(new URL('.didit.local', import.meta.url));
} catch (error) {
  if (error.code !== 'ENOENT') {
    console.error('Não foi possível ler kai-test/.didit.local.');
    process.exit(1);
  }
}
Object.assign(process.env, {
  GCLOUD_PROJECT: 'demo-hobbyhub',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180'
});
const firebase = initializeApp({ projectId: 'demo-hobbyhub' });
const auth = getAuth(firebase);
const db = getFirestore(firebase);
let service;
try {
  service = diditVerification(db, diditSandboxApi(
    process.env.DIDIT_SANDBOX_API_KEY, process.env.DIDIT_SANDBOX_WORKFLOW_ID));
} catch (error) {
  if (!(error instanceof DiditError)) throw error;
  console.info('Configure a chave e o ID do workflow de sandbox em kai-test/.didit.local.');
}

const app = express();
const origins = ['http://localhost:3000', 'http://127.0.0.1:3000'];
app.disable('x-powered-by');
app.use('/didit-sandbox', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const origin = req.get('origin');
  if (origin && !origins.includes(origin)) return res.status(403).json({ code: 'denied' });
  if (origin) res.vary('Origin').set('Access-Control-Allow-Origin', origin);
  if (req.method === 'OPTIONS') {
    return res.set('Access-Control-Allow-Methods', 'POST')
      .set('Access-Control-Allow-Headers', 'Authorization, Content-Type').status(204).end();
  }
  next();
});
app.post('/didit-sandbox', express.json({ limit: '2kb' }), async (req, res) => {
  const token = req.get('authorization')?.match(/^Bearer (\S{1,8192})$/)?.[1];
  const account = token && await auth.verifyIdToken(token, true).catch(() => null);
  if (!account) return res.status(401).json({ code: 'authentication-required' });
  if (!account.email_verified) return res.status(403).json({ code: 'email-verification-required' });
  const body = req.body;
  const action = body?.action;
  const allowedFields = action === 'start' ? ['action', 'scenario', 'restart'] : ['action'];
  if (!['start', 'refresh'].includes(action) || Object.keys(body).some(key => !allowedFields.includes(key)) ||
      (action === 'start' && (!['approve', 'decline_minimum_age'].includes(body.scenario) || typeof body.restart !== 'boolean'))) {
    return res.status(400).json({ code: 'invalid-request' });
  }
  if (!service) return res.status(503).json({ code: 'configuration-required' });
  try {
    const result = action === 'start' ? await service.start(account.uid, body.scenario, body.restart) : await service.refresh(account.uid);
    return res.json(result);
  } catch (error) {
    if (error instanceof DiditError) return res.status(error.status).json({ code: error.code });
    return res.status(503).json({ code: 'unavailable' });
  }
});
app.use((error, _req, res, _next) => {
  res.status(error.status === 413 ? 413 : 400).json({ code: 'invalid-request' });
});
const listener = app.listen(5003, '127.0.0.1', () => {
  console.log('Didit sandbox local pronto em http://127.0.0.1:5003.');
});
listener.on('error', error => {
  console.error(`Não foi possível iniciar o sandbox local (${error.code ?? 'erro'}).`);
  process.exitCode = 1;
});
