import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.HH_PLAYWRIGHT_PATH);
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('app.js');
assert.match(source,/\binit\(\);\s*$/);
const isolated=source.replace(/\binit\(\);\s*$/,'').replace(/^if \('serviceWorker' in navigator\).*$/m,'');
const evidence=process.env.HH_EVIDENCE_DIR;
if(evidence)mkdirSync(evidence,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1280,height:900}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
   const url=route.request().url();
   if(url==='http://127.0.0.1:8123/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="app"></main></body></html>'});
   requests.push(url);return route.abort();
  });
  await page.goto('http://127.0.0.1:8123/');
  await page.addStyleTag({content:read('styles.css')});
  await page.addScriptTag({content:isolated});
  await page.evaluate(()=>{
   auth={currentUser:{uid:'fixture-browser',emailVerified:true}};
   state.user=auth.currentUser;state.profile={name:'Membro fictício',location:'Brasil',hobbies:[]};
   state.boot=false;state.tab='home';state.notificationSettingsLoaded=true;state.groupsLoaded=true;state.homeBlocksLoaded=true;
   state.testPrompts=0;state.testDeletes=0;
   // Fake only permission, FCM and database ports, not markup/actions.
   supportsMobilePush=()=>true;
   let permission='default';
   pushPermission=()=>permission;
   Notification.requestPermission=async()=>{state.testPrompts++;permission='granted';return 'granted';};
   registerMobilePushDevice=async user=>{localStorage.setItem(pushDeviceKey(user.uid),'fixture-device');return true;};
   firebase={doc:()=>null,deleteDoc:async()=>{state.testDeletes++;}};
   showToast=()=>{};
   render=()=>{document.getElementById('app').innerHTML=renderHome()+(state.modal==='notification-settings'?renderQuickDeviceSettings():renderModal());};
   render();
  });
  const card=page.getByRole('region',{name:'Acesso rápido à HobbyHub'});
  await card.waitFor();
  const discovery=page.getByRole('region',{name:'Descubra algo novo'});
  await discovery.waitFor();
  assert.equal(await discovery.getByRole('button',{name:'Responder à ideia do dia'}).count(),0);
  await discovery.getByRole('button',{name:'Mais opções de descoberta'}).click();
  assert.equal(await discovery.getByRole('button',{name:'Responder à ideia do dia'}).count(),1);
  assert.equal(await discovery.getByRole('button',{name:'Ver agenda local'}).count(),1);
  assert.equal(await page.evaluate(()=>state.testPrompts),0);
  const founders=page.getByRole('button',{name:'Conhecer o programa'});
  await founders.focus();await page.keyboard.press('Enter');
  const program=page.getByRole('dialog',{name:'HobbyHub Founders'});
  await program.waitFor();
  assert.match(await program.innerText(),/até 50/);
  assert.match(await program.innerText(),/Não há inscrição automática/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(evidence)await page.screenshot({path:join(evidence,'founders-'+viewport.width+'.png'),fullPage:true});
  await program.getByRole('button',{name:'Enviar uma ideia à equipe'}).click();
  const feedback=page.getByRole('dialog',{name:'Enviar feedback'});
  await feedback.waitFor();
  assert.equal(await feedback.locator('textarea').inputValue(),'');
  await page.evaluate(()=>{state.modal=null;render();}); // no submission; isolate next scenario

  await card.getByRole('button',{name:'Como instalar no celular'}).click();
  assert.match(await card.innerText(),/Android:/);assert.match(await card.innerText(),/iPhone:/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'quick-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await card.getByRole('button',{name:'Ativar notificações'}).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>state.testPrompts===1&&pushChoice(me())==='on'&&!!currentPushDevice(me()));
  assert.equal(await card.getByRole('button',{name:'Ativar notificações'}).count(),0);
  assert.equal(await discovery.getByRole('button',{name:'Responder à ideia do dia'}).count(),1);
  await page.evaluate(()=>{state.modal='notification-settings';render();});
  const settings=page.getByRole('region',{name:'Avisos neste aparelho'});
  assert.match(await settings.innerText(),/Aparelho registrado/);
  assert.equal(await settings.getByRole('button',{name:'Solicitar aviso remoto'}).count(),0);
  if(evidence)await page.screenshot({path:join(evidence,'settings-'+viewport.width+'.png'),fullPage:true});
  await settings.getByRole('button',{name:'Desativar avisos'}).click();
  await page.waitForFunction(()=>pushChoice(me())==='off'&&!currentPushDevice(me()));
  assert.equal(await page.evaluate(()=>state.testDeletes),1);
  assert.match(await settings.innerText(),/desativados neste aparelho/);
  await page.evaluate(()=>renewMobilePush(me()));
  assert.equal(await page.evaluate(()=>state.testPrompts),1);
  assert.deepEqual(errors,[]);
  assert.equal(requests.some(url=>/firebase|googleapis|cloudfunctions/i.test(url)),false);
  console.log('PASS: Quick Start '+viewport.width+'px, install help, explicit permission, settings and opt-out (synthetic ports)');
  await ctx.close();
 }
}finally{await browser.close();}
