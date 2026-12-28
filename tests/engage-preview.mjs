// Produces a standalone synthetic HTML preview from real RC markup. No production client JS in output.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.HH_PLAYWRIGHT_PATH);
const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const source=read('app.js').toString('utf8');
assert.match(source,/\binit\(\);\s*$/);
const isolated=source.replace(/\binit\(\);\s*$/,'').replace(/^if \('serviceWorker' in navigator\).*$/m,'');
const css=read('styles.css').toString('utf8');
assert.ok(!/<\/style/i.test(css));
const dir=process.env.HH_PREVIEW_DIR;
assert.ok(dir);
const views=[['home','Início'],['discover','Descoberta'],['more','Feed: 24 posts'],['weekly','Weekly'],['profile','Perfil'],['creators','Creators'],['privacy','Privacidade'],['trust','Confiança']];
const assets={};
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage(),errors=[],requests=[];
 let html='';
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
  const url=route.request().url();
  if(url==='http://127.0.0.1:8123/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="app"></main><div id="toast"></div></body></html>'});
  if(url==='http://127.0.0.1:8123/preview')return route.fulfill({contentType:'text/html',body:html});
  requests.push(url);return route.abort();
 });
 await page.goto('http://127.0.0.1:8123/');
 await page.addScriptTag({content:isolated});
 await page.evaluate(()=>{
  state.boot=false;state.user={uid:'fixture-viewer',emailVerified:true};state.profile={uid:me(),name:'Alex · perfil fictício',location:'Brasil',bio:'Criatividade, fotografia e boas conversas.',avatar:'🎨',hobbies:['Arte','Fotografia']};
  state.members=[state.profile,{uid:'fixture-a',name:'Lia · exemplo',location:'Brasil',avatar:'📷',hobbies:['Fotografia']},{uid:'fixture-b',name:'Rui · exemplo',location:'Brasil',avatar:'🎸',hobbies:['Música']}];
  state.groupsLoaded=true;state.eventsLoaded=true;state.homeBlocksLoaded=true;state.groupNewsReadsLoaded=true;state.eventReadsLoaded=true;state.notificationSettingsLoaded=true;
  state.groups=[{id:'fixture-art',name:'Ateliê criativo',hobby:'Arte',description:'Comunidade fictícia de desenho e pintura.',members:[me(),'fixture-a'],createdBy:'fixture-a',location:'Brasil'},{id:'fixture-photo',name:'Clube de fotografia',hobby:'Fotografia',description:'Experimente novas perspectivas.',members:['fixture-b'],createdBy:'fixture-b',location:'Brasil'}];
  state.events=[{id:'fixture-event',title:'Oficina de desenho · exemplo',groupId:'fixture-art',date:localDateKey(new Date(Date.now()+86400000)),time:'15:00',format:'online',createdBy:'fixture-a',attendees:[],location:'Online'}];
  const samples=['Qual técnica de desenho você gostaria de aprender?','Uma pequena caminhada e um novo olhar sobre a fotografia.','Hoje experimentei uma paleta diferente. O que inspira você?','Compartilhe uma música que marcou sua semana.'];
  state.posts=Array.from({length:25},(_,i)=>({id:'fixture-post-'+i,userId:i%5===0?me():i%2?'fixture-a':'fixture-b',userName:'Pessoa fictícia',hobby:i%2?'Fotografia':'Arte',location:'Brasil',content:samples[i%4]+' · Exemplo '+(i+1),createdAt:Date.now()-i*60000,likes:[],...(i%3===0?{groupId:'fixture-art'}:{})}));
  state.savedIds=['fixture-post-1'];state.followingIds=['fixture-a'];state.blockedIds=[];
 });
 const templates=[];
 for(const [key,label] of views){
  const snapshot=await page.evaluate(key=>{
   state.tab=['profile','creators','privacy','trust'].includes(key)?'profile':'home';
   state.modal=({creators:'creators-studio',privacy:'privacy-center',trust:'trust-center',weekly:'weekly-digest'})[key]||null;
   homeDiscoveryOwner=key==='discover'?me():'';
   resetHomeFeedWindow();
   if(key==='more')homeFeedWindow={key:homeFeedScope(),limit:24};
   // Render into an inert template; do not run real app navigation or initialize Firebase.
   const t=document.createElement('template');t.innerHTML=renderLayout();
   const root=t.content;
   root.querySelectorAll('script,iframe,object,embed,link,meta,base,video,audio,source').forEach(e=>e.remove());
   const assetPaths=[];
   const map={'privacy-center-open':'privacy','trust-center-open':'trust','weekly-digest':'weekly','creators-open':'creators','home-feed-more':'more'};
   for(const el of root.querySelectorAll('*')){
    for(const a of [...el.attributes])if(/^on/i.test(a.name)||['srcset','srcdoc','formaction','action','ping','target','download','xlink:href'].includes(a.name))el.removeAttribute(a.name);
    if(el.hasAttribute('src')){
     const src=el.getAttribute('src');el.removeAttribute('src');
     if(el.tagName==='IMG'&&/^\.\/(?:brand\/[A-Za-z0-9_.-]+|icon-[0-9]+\.png)$/.test(src)){
      assetPaths.push(src.slice(2));el.setAttribute('data-preview-asset',src.slice(2));
     }
    }
    if(el.tagName==='A'){el.removeAttribute('href');el.setAttribute('aria-disabled','true');el.setAttribute('title','Link desativado na prévia');}
    else if(el.hasAttribute('href'))el.removeAttribute('href');
    if(['INPUT','TEXTAREA','SELECT'].includes(el.tagName))el.disabled=true;
    if(el.tagName==='BUTTON'){
     const action=el.dataset.action;
     let dest=map[action];
     if(action==='home-discovery-toggle')dest=key==='discover'?'home':'discover';
     if(action==='tab'&&['home','profile'].includes(el.dataset.tab))dest=el.dataset.tab;
     if(action==='close')dest=state.tab;
     if(action==='trust-center-go'&&el.dataset.value==='privacy')dest='privacy';
     if(action==='theme')dest='theme';
     el.type='button';
     if(dest&&!el.disabled){el.setAttribute('data-preview-view',dest);}else{el.disabled=true;el.title='Ação desativada na prévia';}
    }
    for(const a of [...el.attributes])if(a.name.startsWith('data-')&&!['data-preview-view','data-preview-asset'].includes(a.name))el.removeAttribute(a.name);
   }
   root.querySelectorAll('form').forEach(form=>form.removeAttribute('action'));
   return {markup:t.innerHTML,assetPaths,postCount:root.querySelectorAll('#home-feed-posts .post').length,dialog:root.querySelector('[role=dialog]')?.getAttribute('aria-label')||''};
  },key);
  if(key==='home')assert.equal(snapshot.postCount,12);
  if(key==='more')assert.equal(snapshot.postCount,24);
  if(key==='privacy')assert.equal(snapshot.dialog,'Central de privacidade');
  if(key==='trust')assert.equal(snapshot.dialog,'Central de confiança');
  for(const path of snapshot.assetPaths){
   if(assets[path])continue;
   const extension=path.split('.').at(-1);
   const mime={svg:'image/svg+xml',webp:'image/webp',png:'image/png'}[extension];
   assert.ok(mime);assets[path]='data:'+mime+';base64,'+read(path).toString('base64');
  }
  templates.push('<template id="preview-'+key+'">'+snapshot.markup+'</template>');
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 const safeJSON=value=>JSON.stringify(value).replace(/</g,'\\u003c');
 const script=`(()=>{const assets=${safeJSON(assets)};const titles=${safeJSON(Object.fromEntries(views))};const root=document.getElementById('app');let current='home';function open(key){if(!Object.hasOwn(titles,key))return;current=key;root.replaceChildren(document.getElementById('preview-'+key).content.cloneNode(true));for(const image of root.querySelectorAll('[data-preview-asset]'))image.src=assets[image.dataset.previewAsset]||'';document.getElementById('preview-picker').value=key;window.scrollTo(0,0);document.getElementById('preview-status').textContent=titles[key];}document.getElementById('preview-picker').addEventListener('change',e=>open(e.target.value));document.addEventListener('click',e=>{const button=e.target.closest('button[data-preview-view]');if(!button)return;const key=button.dataset.previewView;if(key==='theme'){document.body.classList.toggle('dark');return;}open(key);});document.addEventListener('submit',e=>e.preventDefault(),true);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root.querySelector('[role=dialog]'))open(['privacy','trust','creators'].includes(current)?'profile':'home');});open('home');})();`;
 const hash=createHash('sha256').update(script).digest('base64');
 const policy="default-src 'none'; script-src 'sha256-"+hash+"'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; worker-src 'none'; frame-src 'none'";
 html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><title>HobbyHub Engage 2.0 — prévia offline</title><style>'+css+'\n#preview-bar{position:sticky;top:0;z-index:1000;background:#25203b;color:white;padding:10px 12px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}#preview-bar strong{font-size:13px}#preview-bar small{display:block;font-size:11px;color:#e5ddf7}#preview-bar select,#preview-bar button{background:#fff;color:#25203b;padding:8px;border-radius:8px;border:0;font-size:13px}#preview-bar label{font-size:12px}#app .overlay{top:86px;bottom:0}#app .modal{max-height:calc(100dvh - 122px)}#app .sidebar{top:90px}#app button:disabled{cursor:default}#app a[aria-disabled]{cursor:default;color:var(--muted)}@media(max-width:600px){#preview-bar{gap:6px}#app .overlay{top:112px;padding:8px}#app .modal{max-height:calc(100dvh - 140px)}}'+'</style></head><body><header id="preview-bar"><div><strong>HobbyHub Engage 2.0 · PRÉVIA FICTÍCIA</strong><small>Offline · sem conta, dados reais ou ações de escrita</small></div><label>Tela <select id="preview-picker">'+views.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label><button type="button" data-preview-view="theme">Tema</button><span id="preview-status" class="sr-only" role="status"></span></header><main id="app"></main>'+templates.join('')+'<script>'+script+'</script></body></html>';
 // Re-open the exact generated file content with the declared CSP, and exercise navigation.
 await page.goto('http://127.0.0.1:8123/preview');
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1280,height:900}]){
  await page.setViewportSize(viewport);
  for(const [key] of views){
   await page.locator('#preview-picker').selectOption(key);
   await page.locator('#app > *').first().waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,key+' '+viewport.width);
  }
 }
 await page.locator('#preview-picker').selectOption('profile');
 await page.getByRole('button',{name:'Abrir central de confiança'}).click();
 await page.getByRole('dialog',{name:'Central de confiança'}).waitFor();
 await page.getByRole('button',{name:'Consultar controles de privacidade'}).click();
 await page.getByRole('dialog',{name:'Central de privacidade'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Consultar ou solicitar exclusão'}).isDisabled(),true);
 await page.locator('#preview-picker').selectOption('home');
 await page.getByRole('button',{name:'Mostrar mais publicações'}).click();
 assert.equal(await page.locator('#home-feed-posts .post').count(),24);
 await page.locator('#preview-bar button').click();
 assert.equal(await page.evaluate(()=>document.body.classList.contains('dark')),true);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'HobbyHub-Engage-2.0-previa.html'),html);
 console.log('PASS: standalone preview, 8 views, three viewports, navigation, no external requests, no Firebase, no writes, CSP.');
 await context.close();
}finally{await browser.close();}
