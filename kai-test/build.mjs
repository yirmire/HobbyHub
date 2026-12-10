import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const repo = new URL('../', import.meta.url);
const publicRoot = new URL('.web/', import.meta.url);
await mkdir(publicRoot, { recursive: true });

// Serve only public assets. .secret.local and all server sources stay outside the web root.
const assets = [
  'app.js', 'index.html', 'styles.css', 'sw.js', 'firebase-messaging-sw.js',
  'termos.html', 'privacidade.html', 'manifest.webmanifest', 'favicon.svg',
  'icon-192.png', 'icon-512.png', 'brand'
];
await Promise.all(assets.map(path => cp(new URL(path, repo), new URL(path, publicRoot), { recursive: true })));
await build({
  entryPoints: [fileURLToPath(new URL('widget.jsx', import.meta.url))],
  outfile: fileURLToPath(new URL('kai-test/browser.mjs', publicRoot)),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') }
});
