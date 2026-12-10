import { loadEnvFile } from 'node:process';
import express from 'express';

for (const name of ['.env.local', '.secret.local']) {
  try {
    loadEnvFile(new URL(name, import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`Não foi possível ler kai-test/${name}.`);
      process.exit(1);
    }
  }
}

// Point the same Firebase Function at the existing local emulators.
Object.assign(process.env, {
  FUNCTIONS_EMULATOR: 'true',
  GCLOUD_PROJECT: 'demo-hobbyhub',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180'
});
const { kaiTest } = await import('./server.mjs');
const app = express();
app.disable('x-powered-by');
const parseJson = express.json({ limit: '8kb' });
app.all('/demo-hobbyhub/southamerica-east1/kaiTest', (req, res, next) => {
  parseJson(req, res, (error) => {
    if (error) {
      res.set('Cache-Control', 'private, no-store')
        .status(error.status === 413 ? 413 : 400).json({ code: 'invalid-request' });
      return;
    }
    Promise.resolve(kaiTest(req, res)).catch(next);
  });
});
app.use((_error, _req, res, _next) => {
  if (!res.headersSent) res.set('Cache-Control', 'private, no-store').status(503).json({ code: 'unavailable' });
});
const listener = app.listen(5002, '127.0.0.1', () => {
  console.log('Kai local pronto em http://127.0.0.1:5002. Mantenha Auth e Firestore abertos.');
});
listener.on('error', error => {
  console.error(`Não foi possível iniciar o Kai local na porta 5002 (${error.code ?? 'erro'}).`);
  process.exitCode = 1;
});
