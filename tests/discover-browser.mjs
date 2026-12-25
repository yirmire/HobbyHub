// Real Chromium, synthetic components, no Firebase initialization or network.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.HH_PLAYWRIGHT_PATH);
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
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
   if(url==='http://127.0.0.1:8123/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="app"></main><div id="toast"></div></body></html>'});
   requests.push(url);return route.abort();
  });
  await page.goto('http://127.0.0.1:8123/');
  await page.addStyleTag({content:read('styles.css')});
  await page.addScriptTag({content:isolated});
  await page.evaluate(()=>{
   state.user={uid:'fixture-browser',emailVerified:true};
   state.profile={name:'Membro fictício',location:'Brasil',hobbies:['Arte']};
   firebase={doc:(db,...parts)=>parts.join('/'),getDoc:async path=>{if(!path.endsWith('/adolescentProtection/fixture-browser/preferences/city'))throw Error('Unexpected read');return {data:()=>({location:'Nova Friburgo, RJ'})};}};
   state.groupsLoaded=true;state.homeBlocksLoaded=true;state.blockedIds=['blocked'];
   state.groups=[{id:'a',name:'Clube de arte fictício com um nome longo',hobby:'Arte',members:[]},{id:'b',name:'Grupo bloqueado',hobby:'Arte',members:[],createdBy:'blocked'}];
   // Use real markup, action handler, composer and local draft logic, but isolate the component.
   state.groups.push({id:'joined',name:'Comunidade de arte',hobby:'Arte',members:['fixture-browser']});
   state.eventsLoaded=true;
   state.events=[{id:'weekly',groupId:'joined',title:'Oficina de desenho para quem está começando',date:'2099-01-02',time:'18:00'}];
   render=()=>{document.getElementById('app').innerHTML=renderWeeklyActivity(new Date(2099,0,1,10))+renderHomeDiscovery()+renderModal();restoreDrafts();};
   setTab=tab=>{state.tab=tab;}; // navigation contract, not full agenda integration
   openEventDetail=id=>{state.selectedEvent=id;};
   render();
  });
  const section=page.getByRole('region',{name:'Descubra algo novo'});
  await section.waitFor();
  const expand=section.getByRole('button',{name:'Mais opções de descoberta'});
  assert.equal(await expand.getAttribute('aria-expanded'),'false');
  assert.equal(await section.getByRole('button',{name:'Resumo da semana'}).isVisible(),true);
  assert.equal(await section.getByRole('button',{name:'Responder à ideia do dia'}).count(),0);
  await expand.focus();await page.keyboard.press('Enter');
  const collapse=section.getByRole('button',{name:'Recolher opções'});
  assert.equal(await collapse.getAttribute('aria-expanded'),'true');
  await page.evaluate(()=>render());
  assert.equal(await collapse.getAttribute('aria-expanded'),'true');
  await collapse.click();assert.equal(await expand.getAttribute('aria-expanded'),'false');
  assert.equal(await section.getByRole('button',{name:'Ver agenda local'}).count(),0);
  await expand.click();
  assert.equal(await section.getByText('Grupo bloqueado').count(),0);
  assert.equal(await section.getByRole('button',{name:'Ver prévia de Clube de arte fictício com um nome longo'}).count(),1);
  assert.equal(await section.getByRole('button',{name:'Ver agenda local'}).count(),1);
  const homeWeekly=page.getByRole('region',{name:'Atividade da semana'});
  await homeWeekly.getByRole('button',{name:'Participar do evento'}).click();
  assert.equal(await page.evaluate(()=>state.selectedEvent),'weekly');
  assert.match(await homeWeekly.locator('time').innerText(),/18:00/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
   assert.equal(overflow,false,'horizontal overflow '+viewport.width+' dark='+dark);
   // Check actual computed foreground/background pairs of the newly scoped buttons.
   const contrast=await section.locator('.btn').evaluateAll(buttons=>{
    const luminance=rgb=>{
     const parts=rgb.match(/[\d.]+/g)?.map(Number)||[];
     if(parts.length!==3&&!(parts.length===4&&parts[3]===1))throw Error('Expected opaque RGB: '+rgb);
     const channels=parts.slice(0,3).map(v=>{const s=v/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;});
     return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
    };
    return buttons.filter(button=>button.getClientRects().length).map(button=>{
     const style=getComputedStyle(button),a=luminance(style.color),b=luminance(style.backgroundColor);
     return {label:button.textContent.trim(),ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)};
    });
   });
   // Color pairs must switch atomically, not interpolate against the new text color.
   const transitions=await section.locator('.btn').evaluateAll(buttons=>buttons.map(button=>getComputedStyle(button).transitionProperty));
   for(const property of transitions)assert.ok(property.split(',').every(value=>['transform','none'].includes(value.trim())),'Unexpected button color transition: '+property);
   assert.ok(contrast.length>=4);
   for(const entry of contrast)assert.ok(entry.ratio>=4.5,'Low button contrast '+viewport.width+' dark='+dark+' '+entry.label+' '+entry.ratio);

   if(evidence)await page.screenshot({path:join(evidence,'home-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await page.evaluate(()=>{localStorage.setItem(postDraftKey(),JSON.stringify({content:'Rascunho preservado',hobby:'Arte',format:'text',updatedAt:Date.now()}));});
  const daily=section.getByRole('button',{name:'Responder à ideia do dia'});
  await daily.focus();await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Continuar escrevendo'}).click();
  await dialog.locator('#daily-compose-context').waitFor();
  assert.equal(await dialog.locator('#post-content').inputValue(),'Rascunho preservado');
  if(evidence)await page.screenshot({path:join(evidence,'daily-'+viewport.width+'.png'),fullPage:true});
  await dialog.getByRole('button',{name:'Cancelar'}).click();
  const challenge=section.getByRole('article',{name:'Desafio criativo da semana'});
  await challenge.getByRole('button',{name:'Compartilhar experiência'}).focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('button',{name:'Continuar escrevendo'}).click();
  assert.match(await dialog.locator('#daily-compose-context').innerText(),/Desafio da semana/i);
  assert.equal(await dialog.locator('#post-content').inputValue(),'Rascunho preservado');
  await dialog.getByRole('button',{name:'Cancelar'}).click();
  const missions=section.getByRole('article',{name:'Pequenos passos, novas conexões'});
  await missions.locator('summary').focus();await page.keyboard.press('Enter');
  assert.equal(await missions.getByRole('button',{name:'Abrir meu grupo'}).isVisible(),true);
  await missions.getByRole('button',{name:'Explorar publicações'}).click();
  assert.deepEqual(await page.evaluate(()=>[state.tab,state.exploreView]),['explore','posts']);
  await page.evaluate(()=>{state.tab='home';render();});
  await page.getByRole('button',{name:'Ver agenda local'}).click();
  await page.waitForFunction(()=>state.tab==='events');
  assert.deepEqual(await page.evaluate(()=>[state.tab,state.eventFilter,state.eventFormat,state.eventCityFilter]),['events','upcoming','in-person','city:nova friburgo']);
  await page.evaluate(()=>{
   state.events=[
    {id:'local',title:'Oficina local fictícia',hobby:'Arte',date:'2099-01-02',time:'10:00',format:'in-person',city:'Nova Friburgo, RJ',location:'Parque fictício',createdBy:'host'},
    {id:'online',title:'Oficina online fictícia',hobby:'Arte',date:'2099-01-02',format:'online'},
    {id:'other-city',title:'Oficina em outra cidade',hobby:'Arte',date:'2099-01-02',format:'in-person',city:'Petrópolis'},
    {id:'cancelled',title:'Oficina cancelada fictícia',hobby:'Arte',date:'2099-01-02',format:'in-person',city:'Nova Friburgo',cancelled:true}
   ];
   document.getElementById('app').innerHTML=renderEvents(new Date(2099,0,1,10));
  });
  assert.equal(await page.getByText('Oficina local fictícia',{exact:true}).count()>0,true);
  assert.equal(await page.getByText('Oficina online fictícia',{exact:true}).count(),0);
  assert.equal(await page.getByText('Oficina em outra cidade',{exact:true}).count(),0);
  assert.equal(await page.getByText('Oficina cancelada fictícia',{exact:true}).count(),0);
  if(evidence)await page.screenshot({path:join(evidence,'local-'+viewport.width+'.png'),fullPage:true});
  await page.evaluate(()=>{
   state.tab='groups';state.groups=[{id:'fixture-week',name:'Clube de Arte',hobby:'Arte',members:[me()],createdBy:me()}];
   state.homeBlocksLoaded=true;state.eventsLoaded=true;state.selectedGroup='fixture-week';state.modal='group-detail';
   state.events=[];document.getElementById('app').innerHTML=renderModal();
  });
  const weekly=page.getByRole('region',{name:'Sua semana na comunidade'});
  await weekly.waitFor();
  assert.match(await weekly.innerText(),/Inspiração da semana/);
  assert.match(await weekly.innerText(),/Nenhum encontro disponível/);
  await weekly.getByText('Guia para organizar a semana',{exact:true}).click();
  assert.equal(await weekly.getByRole('button',{name:'Organizar encontro'}).isVisible(),true);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'community-week-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await page.evaluate(()=>{
   state.tab='explore';state.exploreView='people';state.search='';state.exploreCity='';state.exploreHobby='';
   state.members=[{uid:'blocked',name:'Pessoa bloqueada fictícia',hobbies:['Arte']},{uid:'visible',name:'Pessoa visível fictícia',hobbies:['Arte']}];
   state.modal=null;render=()=>{document.getElementById('app').innerHTML=renderExplore()+renderModal();};render();
  });
  const match=page.getByRole('region',{name:'HobbyHub Match'});
  await match.waitFor();
  assert.equal(await page.getByText('Pessoa bloqueada fictícia',{exact:true}).count(),0);
  await match.getByRole('button',{name:'Conhecer o Match'}).focus();await page.keyboard.press('Enter');
  const preview=page.getByRole('dialog',{name:'HobbyHub Match'});
  await preview.waitFor();assert.match(await preview.innerText(),/Ainda não disponível/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'match-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await preview.getByRole('button',{name:'Enviar uma sugestão à equipe'}).click();
  const feedback=page.getByRole('dialog',{name:'Enviar feedback'});
  await feedback.waitFor();assert.equal(await feedback.locator('textarea').inputValue(),'');
  await page.evaluate(()=>{
   state.tab='profile';state.modal=null;state.groupsLoaded=true;state.eventsLoaded=false;state.homeBlocksLoaded=true;
   document.getElementById('app').innerHTML=renderAchievements();
  });
  const journey=page.getByRole('region',{name:'Sua jornada na HobbyHub'});
  await journey.locator('summary').focus();await page.keyboard.press('Enter');
  assert.equal(await journey.getByText('Identificado nesta sessão',{exact:true}).count(),2);
  assert.equal(await journey.getByText('Indisponível nesta sessão',{exact:true}).count(),1);
  assert.match(await journey.innerText(),/não são selos concedidos/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'achievements-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await page.evaluate(()=>{
   state.tab='explore';state.exploreView='posts';state.modal=null;state.search='';state.postSearchHobby='';state.postSearchGroup='';state.homeBlocksLoaded=true;
   state.posts=[{id:'spot',userId:'new-creator',userName:'Criador fictício',hobby:'Arte',content:'Projeto criativo fictício',createdAt:Date.now()-1000},{id:'private',userId:'other',hobby:'Arte',content:'Não mostrar',createdAt:Date.now()-1000,groupId:'fixture-week'}];
   openComments=id=>{state.selectedPost=id;};document.getElementById('app').innerHTML=renderSpotlight();
  });
  const spotlight=page.getByRole('region',{name:'Ideias para descobrir'});
  await spotlight.waitFor();assert.equal(await spotlight.getByText('Não mostrar').count(),0);
  await spotlight.getByRole('button',{name:'Abrir sugestão de Criador fictício'}).focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>state.selectedPost),'spot');
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'spotlight-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await page.evaluate(()=>{
   state.tab='profile';state.modal=null;state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;
   localStorage.setItem(postDraftKey(),JSON.stringify({content:'Rascunho do criador',hobby:'Arte',format:'text',updatedAt:Date.now()}));
   render=()=>{document.getElementById('app').innerHTML=renderCreatorsEntry()+renderModal();restoreDrafts();};render();
  });
  const creators=page.getByRole('region',{name:'Seu espaço de criação'});
  await creators.getByRole('button',{name:'Abrir espaço do criador'}).focus();await page.keyboard.press('Enter');
  const studio=page.getByRole('dialog',{name:'HobbyHub Creators'});
  await studio.locator('summary').click();assert.match(await studio.innerText(),/não agenda publicações/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'creators-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await studio.getByRole('button',{name:'Criar: Ensine algo'}).click();
  const creatorDialog=page.getByRole('dialog');
  await creatorDialog.getByRole('button',{name:'Continuar escrevendo'}).click();
  assert.match(await creatorDialog.locator('#daily-compose-context').innerText(),/Inspiração do criador/i);
  assert.equal(await creatorDialog.locator('#post-content').inputValue(),'Rascunho do criador');
  await page.evaluate(()=>{
   state.tab='home';state.modal=null;state.selectedEvent=null;state.groupsLoaded=true;state.homeBlocksLoaded=true;state.eventsLoaded=true;state.groupNewsReadsLoaded=true;
   state.groups=[{id:'weekly-own',name:'Grupo semanal fictício',members:[me()],hobby:'Arte'}];
   state.events=[{id:'weekly-next',groupId:'weekly-own',title:'Encontro semanal fictício',date:localDateKey(new Date(Date.now()+86400000)),time:'12:00'}];
   state.posts=[{id:'weekly-news',groupId:'weekly-own',userId:'another',createdAt:Date.now()-1000,content:'Novidade fictícia'}];
   state.groupNewsReads.clear();openEventDetail=id=>{state.selectedEvent=id;};
   render=()=>{document.getElementById('app').innerHTML=renderHomeDiscovery()+renderModal();restoreDrafts();};render();
  });
  await page.getByRole('button',{name:'Resumo da semana'}).focus();await page.keyboard.press('Enter');
  const digest=page.getByRole('dialog',{name:'HobbyHub Weekly'});
  await digest.waitFor();assert.match(await digest.innerText(),/1 publicação recente não vista/);
  await digest.getByRole('button',{name:'Abrir encontro: Encontro semanal fictício'}).click();
  assert.equal(await page.evaluate(()=>state.selectedEvent),'weekly-next');
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'weekly-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await digest.getByRole('button',{name:'Escrever sobre o desafio'}).click();
  const weeklyDialog=page.getByRole('dialog');
  await weeklyDialog.getByRole('button',{name:'Continuar escrevendo'}).click();
  assert.match(await weeklyDialog.locator('#daily-compose-context').innerText(),/Desafio da semana/i);
  assert.equal(await weeklyDialog.locator('#post-content').inputValue(),'Rascunho do criador');
  await page.evaluate(()=>{
   state.tab='home';state.modal=null;state.feed='all';state.topic='Todos';state.search='';resetHomeFeedWindow();
   state.posts=Array.from({length:25},(_,i)=>({id:'feed-fixture-'+i,userId:'creator',userName:'Pessoa fictícia',hobby:i%2?'Arte':'Música',content:'Publicação fictícia '+i,location:'Brasil',createdAt:Date.now()-i*1000,likes:[]}));
   render=()=>{document.getElementById('app').innerHTML=renderHomeFeed();};render();
  });
  const feedList=page.locator('#home-feed-posts');
  assert.equal(await feedList.locator('.post').count(),12);
  const more=page.getByRole('button',{name:'Mostrar mais publicações'});
  await more.focus();await page.keyboard.press('Enter');
  assert.equal(await feedList.locator('.post').count(),24);
  assert.equal(await feedList.locator('.post').nth(12).evaluate(el=>document.activeElement===el),true);
  await more.click();assert.equal(await feedList.locator('.post').count(),25);
  assert.equal(await more.count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.evaluate(()=>{
   state.tab='profile';state.modal=null;state.ageEntryRequired=false;state.ageProfileSetup=false;state.homeBlocksLoaded=true;state.blockedIds=['blocked'];
   render=()=>{document.getElementById('app').innerHTML=renderPrivacyCenterEntry()+renderModal();};render();
  });
  const privacy=page.getByRole('button',{name:'Abrir central de privacidade'});
  await privacy.focus();await page.keyboard.press('Enter');
  const privacyDialog=page.getByRole('dialog',{name:'Central de privacidade'});
  await privacyDialog.waitFor();assert.match(await privacyDialog.innerText(),/1 pessoa bloqueada/);
  assert.match(await privacyDialog.getByRole('link',{name:'Solicitar acesso aos meus dados'}).getAttribute('href'),/^mailto:hobbyhubsuporte@gmail\.com/);
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'privacy-center-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await privacyDialog.getByRole('button',{name:'Configurar avisos',exact:true}).click();
  await page.getByRole('dialog',{name:'Configurar avisos'}).waitFor();
  await page.evaluate(()=>{
   state.modal=null;state.tab='profile';
   render=()=>{document.getElementById('app').innerHTML=renderTrustCenterEntry()+renderModal();};render();
  });
  const trust=page.getByRole('button',{name:'Abrir central de confiança'});
  await trust.focus();await page.keyboard.press('Enter');
  const trustDialog=page.getByRole('dialog',{name:'Central de confiança'});
  await trustDialog.waitFor();
  assert.match(await trustDialog.innerText(),/não prometemos análise imediata/);
  assert.equal(await trustDialog.getByRole('link',{name:'Consultar regras nos Termos de Uso'}).getAttribute('href'),'./termos.html');
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(evidence)await page.screenshot({path:join(evidence,'trust-center-'+viewport.width+(dark?'-dark':'-light')+'.png'),fullPage:true});
  }
  await trustDialog.getByRole('button',{name:'Consultar controles de privacidade'}).click();
  await page.getByRole('dialog',{name:'Central de privacidade'}).waitFor();
  assert.deepEqual(errors,[]);
  assert.equal(requests.some(url=>/firebase|googleapis|identitytoolkit/i.test(url)),false);
  console.log('PASS: Chromium '+viewport.width+'px, light/dark, draft, keyboard and local navigation (synthetic fixture)');
  await ctx.close();
 }
}finally{await browser.close();}
