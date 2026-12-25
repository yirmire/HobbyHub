/* Cache apenas dos arquivos públicos da interface. Dados de usuários nunca entram aqui. */
const CACHE = 'hobbyhub-shell-v2-74';
const ASSETS = ['./', './index.html', './termos.html', './privacidade.html', './styles.css', './app.js', './favicon.svg', './manifest.webmanifest', './brand/logo.svg', './brand/logo-light.svg', './brand/symbol.svg', './brand/symbol-light.svg', './brand/now-neon.png', './brand/HH-CONNECTIONS-01.webp', './brand/HH-PASSIONS-01.webp', './brand/HH-DISCOVERY-01.webp', './brand/HH-COMMUNITY-01.webp', './brand/HH-NOW-01.webp'];
ASSETS.push('./icon-192.png','./icon-512.png');
ASSETS.push('./seguranca-etaria.html','./seguranca-etaria.css');
ASSETS.push('./idade-inscricao-previa.html','./idade-inscricao-previa.js');
// Exact, scope-relative public shell allowlist. No query strings or arbitrary same-origin GET.
const PUBLIC_SHELL = new Set(ASSETS.map(asset=>new URL(asset,self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('hobbyhub-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request=event.request;
  if(request.method!=='GET'||!PUBLIC_SHELL.has(request.url)||
     request.headers.has('authorization')||request.headers.has('range'))return;
  event.respondWith((async()=>{
    let response;
    try{response=await fetch(request);}
    catch{
      // Never search other caches (including the push worker or an earlier shell).
      try{return await (await caches.open(CACHE)).match(request)||Response.error();}
      catch{return Response.error();}
    }
    // Do not let cache failures turn a successful network response into an offline response.
    try{
      const cache=await caches.open(CACHE);
      const control=response.headers.get('cache-control')||'';
      if(response.ok&&response.status===200&&!response.redirected&&
         response.url===request.url&&!/(?:^|,)\s*(?:private|no-store)\b/i.test(control)&&
         response.headers.get('vary')!=='*'){
        await cache.put(request,response.clone());
      }else{
        // Avoid stale fallback after a new no-store/private, denied, or redirected response.
        await cache.delete(request);
      }
    }catch{}
    return response;
  })());
});
