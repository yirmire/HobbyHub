// Real Chromium, synthetic components, no Firebase initialization or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.HH_PLAYWRIGHT_PATH);
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('app.js');
assert.match(source,/\binit\(\);\s*$/);
const isolated=source.replace(/\binit\(\);\s*$/,'').replace(/^if \('serviceWorker' in navigator\).*$/m,'');
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1280,height:900}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
   const url=route.request().url();
   if(url==='http://127.0.0.1:8123/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="app"></main><div id="toast"></div></body></html>'});
   requests.push(url);return route.abort();
  });
  await page.goto('http://127.0.0.1:8123/');
  await page.addStyleTag({content:read('styles.css')});
  await page.addScriptTag({content:isolated});
  await page.evaluate(()=>{
   state.user={uid:'fixture-browser',emailVerified:true};
   state.profile={name:'Membro fictício',location:'Nova Friburgo, RJ',hobbies:['Arte']};
   state.groupsLoaded=true;state.homeBlocksLoaded=true;state.blockedIds=['blocked'];
   state.groups=[{id:'a',name:'Clube de arte fictício com um nome longo',hobby:'Arte',members:[]},{id:'b',name:'Grupo bloqueado',hobby:'Arte',members:[],createdBy:'blocked'}];
   // Use real markup, action handler, composer and local draft logic, but isolate the component.
   render=()=>{document.getElementById('app').innerHTML=renderHomeDiscovery()+renderModal();restoreDrafts();};
   setTab=tab=>{state.tab=tab;}; // navigation contract, not full agenda integration
   render();
  });
  const section=page.getByRole('region',{name:'Descubra algo novo'});
  await section.waitFor();
  assert.equal(await section.getByText('Grupo bloqueado').count(),0);
  assert.equal(await section.getByRole('button',{name:'Ver prévia de Clube de arte fictício com um nome longo'}).count(),1);
  assert.equal(await section.getByRole('button',{name:'Ver agenda local'}).count(),1);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
   assert.equal(overflow,false,'horizontal overflow '+viewport.width+' dark='+dark);
  }
  await page.evaluate(()=>{localStorage.setItem(postDraftKey(),JSON.stringify({content:'Rascunho preservado',hobby:'Arte',format:'text',updatedAt:Date.now()}));});
  const daily=section.getByRole('button',{name:'Responder à ideia do dia'});
  await daily.focus();await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Continuar escrevendo'}).click();
  await dialog.locator('#daily-compose-context').waitFor();
  assert.equal(await dialog.locator('#post-content').inputValue(),'Rascunho preservado');
  await dialog.getByRole('button',{name:'Cancelar'}).click();
  await page.getByRole('button',{name:'Ver agenda local'}).click();
  assert.deepEqual(await page.evaluate(()=>[state.tab,state.eventFilter,state.eventFormat,state.eventCityFilter]),['events','upcoming','in-person','mine']);
  assert.deepEqual(errors,[]);
  assert.equal(requests.some(url=>/firebase|googleapis|identitytoolkit/i.test(url)),false);
  console.log('PASS: Chromium '+viewport.width+'px, light/dark, draft, keyboard and local navigation (synthetic fixture)');
  await ctx.close();
 }
}finally{await browser.close();}
