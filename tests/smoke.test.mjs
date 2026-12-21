import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Tests the UI and chat creation logic without real Firebase credentials.
function appContext(handlers = {}, page = 'https://example.test/HobbyHub/', timeout = 1500) {
  const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8')
    .replace(/\binit\(\);\s*$/, '');
  const context = vm.createContext({
    console, Date, URL, URLSearchParams, TextEncoder, Blob, setTimeout, clearTimeout, navigator: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    window: { addEventListener: () => {}, scrollTo: () => {}, scrollY: 0,
      location: new URL(page) },
    document: { addEventListener: (event, handler) => { handlers[event] = handler; }, getElementById: () => null }
  });
  vm.runInContext(source, context, {filename: 'app.js', timeout});
  return context;
}

test('the weekly home activity opens a real event from a joined community or offers a Now shortcut',async()=>{
  const context=appContext({},undefined,3000);
  const run=code=>vm.runInContext(code,context);
  run(`state.user={uid:'viewer',emailVerified:true};auth={currentUser:state.user};state.profile={name:'Fixture'};
    state.groups=[
      {id:'joined',name:'Leitura & Cia',members:['viewer']},
      {id:'elsewhere',name:'Outra comunidade',members:['someone']},
      {id:'muted',name:'Comunidade silenciada',members:['viewer']}
    ];
    state.mutedCommunityIds=new Set(['muted']);state.blockedIds=['blocked'];
    state.events=[
      {id:'valid',groupId:'joined',title:'Clube de <livros>',date:'2026-12-22',time:'18:00',timeZone:'America/Sao_Paulo'},
      {id:'later',groupId:'joined',title:'Mais tarde',date:'2026-12-23',time:'14:00'},
      {id:'past',groupId:'joined',date:'2026-12-20',time:'08:00'},
      {id:'cancelled',groupId:'joined',date:'2026-12-21',time:'12:00',cancelled:true},
      {id:'no-time',groupId:'joined',date:'2026-12-21'},
      {id:'blocked',groupId:'joined',date:'2026-12-21',time:'10:00',createdBy:'blocked'},
      {id:'excluded',groupId:'elsewhere',date:'2026-12-20',time:'16:00'},
      {id:'muted',groupId:'muted',date:'2026-12-21',time:'12:00'},
      {id:'after-week',groupId:'joined',date:'2026-12-28',time:'12:00'}
    ];openEventDetail=id=>{state.selectedEvent=id;};`);
  const card=()=>run('renderWeeklyActivity(new Date(2026,11,20,12))');
  assert.equal(card(),'');
  run('state.groupsLoaded=true;state.eventsLoaded=true;');
  assert.equal(card(),''); // never show events before own block list is loaded
  run('state.homeBlocksLoaded=true;');
  const html=card();
  assert.match(html,/Clube de &lt;livros&gt;/);
  assert.match(html,/Leitura &amp; Cia/);
  assert.match(html,/<time datetime="2026-12-22T21:00:00.000Z">/);
  assert.match(html,/data-action="view-event" data-id="valid"/);
  assert.equal((html.match(/data-action="view-event"/g)||[]).length,1);
  await run("onAction({dataset:{action:'view-event',id:'valid'}})");
  assert.equal(run('state.selectedEvent'),'valid');
  run("state.events=state.events.filter(event=>!['valid','later'].includes(event.id));");
  assert.match(card(),/data-action="now-home"/);
  run('state.user.emailVerified=false;');
  assert.match(card(),/data-action="upcoming-events"/);
  run("state.tab='home';setTab=tab=>{state.tab=tab;};");
  await run("onAction({dataset:{action:'upcoming-events'}})");
  assert.equal(run('state.tab'),'events');
  assert.equal(run('state.eventFilter'),'upcoming');
});

test('the opt-in Live entry pilot queries server-confirmed age before entering the social interface',async()=>{
  const context=appContext({},'https://www.hobbyhub.app.br/?entrada-18=1');
  const run=code=>vm.runInContext(code,context);
  const calls=[];
  context.AbortSignal=AbortSignal;
  context.fetch=async(url,options)=>{calls.push({url,options});return {status:200,ok:true,json:async()=>({state:context.serverState})};};
  run(`state.user={uid:'pilot',emailVerified:true,getIdToken:async()=>'fixture-id'};
    auth={currentUser:state.user};requestAppCheckToken=async()=>'fixture-check';`);
  context.serverState='verified_adult_live';
  assert.equal(await run('checkLiveAgeEntry(state.user)'),'verified_adult_live');
  assert.match(calls[0].url,/hobbyHubAgeLive$/);
  assert.deepEqual(JSON.parse(calls[0].options.body),{action:'status'});
  assert.equal(calls[0].options.headers['X-Firebase-AppCheck'],'fixture-check');
  for(const status of ['not_started','pending','not_confirmed']){
    context.serverState=status;
    assert.equal(await run('checkLiveAgeEntry(state.user)'),status);
    run('state.ageEntryState='+JSON.stringify(status));
    assert.match(run('renderAgeEntry()'),/kai-live.html\?return=entry/);
    assert.match(run('renderAgeEntry()'),/Voltar à versão normal/);
  }
  context.serverState='verified_adult_test';
  assert.equal(await run('checkLiveAgeEntry(state.user)'),'unavailable');
  context.fetch=async()=>({status:403,ok:false});
  assert.equal(await run('checkLiveAgeEntry(state.user)'),'restricted');
  run("state.ageEntryState='restricted'");
  assert.doesNotMatch(run('renderAgeEntry()'),/kai-live.html/);
  run('state.authMode="register"');
  assert.doesNotMatch(run('renderAuth()'),/register-name|Cadastre-se grátis/);
  assert.match(run('renderAuth()'),/Piloto privado de entrada 18\+/);
  run('requestAppCheckToken=undefined');
  assert.equal(await run('checkLiveAgeEntry(state.user)'),'unavailable');
  run('state.user.emailVerified=false');
  assert.equal(await run('checkLiveAgeEntry(state.user)'),'email');
});

test('normal HobbyHub login is unaffected by the private 18+ entry pilot',async()=>{
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  context.fetch=()=>{throw new Error('normal entry must not call live age service');};
  assert.equal(await run('checkLiveAgeEntry(null)'),'bypassed');
  assert.doesNotMatch(run('renderAuth()'),/Piloto privado de entrada/);
  run('state.authMode="register"');
  assert.match(run('renderAuth()'),/register-name/);
  assert.match(run('renderAuth()'),/seguranca-etaria\.html/);
  assert.match(run('renderAuth()'),/implantada gradualmente/);
});

test('age-gated entry can confirm email without loading the profile or bypassing proof',async()=>{
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  run(`const actions=[]; render=()=>{};showToast=()=>{};
    const account={uid:'pilot',email:'pilot@example.test',emailVerified:false,
      reload:async()=>{actions.push('reload-user');account.emailVerified=true;},
      getIdToken:async force=>{actions.push(force);return 'fixture';}};
    state.user=account;auth={currentUser:account};state.profile=null;state.ageEntryRequired=true;state.ageEntryState='email';
    firebase={sendEmailVerification:async user=>{actions.push(user.uid);}};
    window.location.reload=()=>actions.push('reload-page');
  `);
  assert.match(run('renderAgeEntry()'),/data-action="verify-account-email"/);
  assert.match(run('renderAgeEntry()'),/data-action="refresh-account-email"/);
  assert.doesNotMatch(run('renderAgeEntry()'),/kai-live\.html\?return=entry/);
  await run("onAction({dataset:{action:'verify-account-email'}})");
  await run("onAction({dataset:{action:'refresh-account-email'}})");
  assert.deepEqual(Array.from(run('actions')),['pilot','reload-user',true,'reload-page']);
  assert.equal(run('state.ageEntryState'),'email');
  assert.equal(run('state.profile'),null);
});

test('age-gated entry keeps account closure available without opening social data',async()=>{
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  await run(`
    state.user={uid:'reader',emailVerified:true};state.profile=null;state.ageEntryRequired=true;state.ageEntryState='not_confirmed';
    render=()=>{};showToast=()=>{};openModal=alias=>state.modal=alias;
    firebase={doc:(_db,...path)=>path.join('/'),
      getDocFromServer:async()=>({data:()=>undefined}),serverTimestamp:()=> 'server-time',
      setDoc:async(path,data)=>{globalThis.closureWrite={path,data};}};
  `);
  assert.match(run('renderAgeEntry()'),/data-action="my-account-closure"/);
  assert.match(run('renderAgeEntry()'),/seguranca-etaria\.html#direitos/);
  await run("onAction({dataset:{action:'my-account-closure'}})");
  assert.match(run('renderAgeEntry()'),/Enviar pedido de exclusão/);
  await run("onAction({dataset:{action:'submit-account-closure'}})");
  assert.equal(context.closureWrite.path,'artifacts/hubbyhub-98c71/accountClosureRequests/reader');
  assert.deepEqual({...context.closureWrite.data},{status:'received',createdAt:'server-time',updatedAt:'server-time'});
  assert.match(run('renderAgeEntry()'),/Recebido/);
  assert.equal(run('state.profile'),null);
  run('state.modal=null;state.user.emailVerified=false');
  assert.doesNotMatch(run('renderAgeEntry()'),/data-action="my-account-closure"/);
  assert.match(run('renderAgeEntry()'),/Solicitar encerramento pelo suporte/);
});

test('enrolled normal login refreshes Live proof and waits for the Firestore mirror',async()=>{
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  context.AbortSignal=AbortSignal;
  context.fetch=async()=>({status:200,ok:true,json:async()=>({state:context.serverState})});
  context.setTimeout=fn=>{fn();};
  run(`state.user={uid:'pilot',emailVerified:true,getIdToken:async()=>'id'};
    auth={currentUser:state.user};requestAppCheckToken=async()=>'check';
    firebase={doc:(_db,...segments)=>segments.join('/'),getDocFromServer:async path=>{
      if(path.includes('ageAccessEnrollment')&&!enrolled)throw Error('denied');
      if(path.includes('ageAccessCheck')&&!mirrored)throw Error('denied');
      return {};
    }};`);
  context.enrolled=true;context.mirrored=false;context.serverState='verified_adult_live';
  assert.equal(await run('requireAgeEntry(state.user)'),true);
  assert.equal(await run('confirmRequiredAgeEntry(state.user)'),'sync_pending');
  context.mirrored=true;
  assert.equal(await run('confirmRequiredAgeEntry(state.user)'),'verified_adult_live');
  context.serverState='not_confirmed';
  assert.equal(await run('confirmRequiredAgeEntry(state.user)'),'not_confirmed');
  context.serverState='unknown';
  assert.equal(await run('confirmRequiredAgeEntry(state.user)'),'verified_adult_live');
  context.mirrored=false;
  assert.equal(await run('confirmRequiredAgeEntry(state.user)'),'unavailable');
  context.enrolled=false;
  assert.equal(await run('requireAgeEntry(state.user)'),false);
});

test('Now lists joined communities from the home shortcut and opens chat after mutual acceptance', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  context.opened=[];
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'member',emailVerified:true};
    auth={currentUser:state.user};
    state.groups=[{id:'photo',hobby:'Fotografia',name:'Fotografia',members:['member']},
      {id:'reading',hobby:'Leitura',name:'Leitura',members:['other']}];
    render=()=>{};showToast=()=>{};
    startDirect=async (uid,_messageId,draft)=>opened.push({uid,draft});
    nowRequest=async(_view,action)=>action==='dashboard'?{
      intent:{activity:'Fotografar no parque',time:'today',expiresAt:1796428800000},
      suggestions:[{id:'fixture',goal:'learn',accepted:true,mutual:true}]
    }:{state:'mutual',peer:'other'};
  `);
  await run("onAction({dataset:{action:'open-hobbyhub-now',id:'other'}})");
  assert.notEqual(run('state.modal'),'hobbyhub-now');
  await run("onAction({dataset:{action:'now-home'}})");
  assert.match(run('renderModal()'),/data-id="photo">Fotografia/);
  assert.doesNotMatch(run('renderModal()'),/data-id="reading"/);
  await run("onAction({dataset:{action:'open-hobbyhub-now',id:'photo'}})");
  assert.match(run('renderModal()'),/Fotografar no parque/);
  assert.match(run('renderModal()'),/Substituir intenção/);
  assert.match(run('renderModal()'),/name="optIn" required/);
  const tap=()=>run("onAction({dataset:{action:'now-open-match',id:'fixture'}})");
  assert.deepEqual(context.opened,[]);
  assert.match(run('renderModal()'),/>Combinar no chat<\/button>/);
  await tap();
  assert.equal(context.opened[0].uid,'other');
  assert.match(context.opened[0].draft,/para hoje: Fotografar no parque/);
});

test('Now seeds the private composer only after opening the chat and preserves existing drafts', async () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    const storage=new Map();
    localStorage.getItem=key=>storage.get(key);
    localStorage.setItem=(key,value)=>storage.set(key,value);
    localStorage.removeItem=key=>storage.delete(key);
    state.user={uid:'owner'};
    render=()=>{};showToast=()=>{};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),collection:()=>({}),onSnapshot:()=>()=>{},
      runTransaction:async(_db,callback)=>callback({get:async()=>({exists:()=>false}),set:()=>{}})
    };
  `);
  const read=()=>JSON.parse(run("JSON.stringify(readPrivateMessageDraft(privateMessageDraftKey('peer')))"));
  await run("startDirect('peer','','Sugestão do Now')");
  assert.deepEqual(read(),{message:'Sugestão do Now',replyTo:''});
  assert.match(run('renderMessages()'),/value="Sugestão do Now"/);
  run("savePrivateMessageDraft(privateMessageDraftKey('peer'),'Já estava escrevendo','')");
  await run("startDirect('peer','','Outra sugestão')");
  assert.deepEqual(read(),{message:'Já estava escrevendo',replyTo:''});
  run("savePrivateMessageDraft(privateMessageDraftKey('peer'),'','reply')");
  await run("startDirect('peer','','Outra sugestão')");
  assert.deepEqual(read(),{message:'',replyTo:'reply'});
  assert.equal(run('state.directReply.id'),'reply');
});

test('Now introduces the feature once and skips the introduction when suggestions already exist', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  let focused=false;
  context.document.querySelector=()=>({focus:()=>{focused=true;}});
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'new-member',emailVerified:true};
    auth={currentUser:state.user};
    state.groups=[{id:'photo',name:'Fotografia',members:['new-member','returning-member']}];
    render=()=>{};
    nowRequest=async()=>({intent:null,suggestions:[]});
  `);
  const open=()=>run("onAction({dataset:{action:'open-hobbyhub-now',id:'photo'}})");
  await open();
  assert.match(run('renderModal()'),/HH-NOW-01\.webp/);
  assert.doesNotMatch(run('renderModal()'),/id="now-intent-form"/);
  await run("onAction({dataset:{action:'now-start-intention'}})");
  assert.equal(focused,true);
  assert.match(run('renderModal()'),/id="now-intent-form"/);
  await open();
  assert.doesNotMatch(run('renderModal()'),/HH-NOW-01\.webp/);
  run(`
    state.user={uid:'returning-member',emailVerified:true};
    auth.currentUser=state.user;
    nowRequest=async()=>({intent:null,suggestions:[{id:'match',goal:'learn'}]});
  `);
  await open();
  assert.match(run('renderModal()'),/data-action="now-accept"/);
  assert.doesNotMatch(run('renderModal()'),/HH-NOW-01\.webp/);
});

test('the Now notification opens and highlights the exact mutual suggestion', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  let focused=false;
  context.document.getElementById=id=>id==='now-selected-match'?{focus:()=>{focused=true;}}:null;
  run(`
    state.user={uid:'owner',emailVerified:true};
    auth={currentUser:state.user};
    state.groups=[{id:'photo',name:'Fotografia',members:['owner','peer']}];
    render=()=>{};
    nowRequest=async(_view,action)=>action==='dashboard'
      ?{intent:{activity:'Fotografar',time:'today',expiresAt:Date.now()+60000},suggestions:[]}
      :{state:'mutual',peer:'peer'};
    nowNotices=[{matchId:'selected',groupId:'photo',actorId:'peer',createdAt:Date.now(),expiresAt:Date.now()+60000}];
  `);
  assert.match(run('renderNotifications()'), /foi aceita pelas duas pessoas[\s\S]*Ver combinação/);
  const key=run("notificationItems().find(item=>item.type==='now-mutual').readKey");
  await run(`onAction({dataset:{action:'open-notification',id:${JSON.stringify(key)}}})`);
  assert.equal(focused,true);
  assert.equal(run('state.notificationReads.has('+JSON.stringify(key)+')'),true);
  assert.match(run('renderModal()'), /id="now-selected-match"[\s\S]*data-id="selected"[^>]*>Combinar no chat/);
  assert.equal(run("state.blockedIds=['peer'];notificationItems().some(item=>item.type==='now-mutual')"),false);
});

test('the Now push link resolves through the signed-in recipient inbox and handles expiration', async () => {
  const match='a'.repeat(64);
  const context=appContext({},'https://www.hobbyhub.app.br/#now-match='+match);
  const run=code=>vm.runInContext(code,context);
  context.window.history={replaceState:()=>{context.window.location.hash='';}};
  run(`
    state.user={uid:'owner',emailVerified:true};auth={currentUser:state.user};
    state.groupsLoaded=true;state.groups=[{id:'photo',name:'Fotografia',members:['owner']}];
    const calls=[];
    const notices=[{matchId:'${match}',actorId:'peer',groupId:'photo',createdAt:Date.now(),expiresAt:Date.now()+60000}];
    nowRequest=async(_view,action)=>{calls.push(action);return action==='notices'?notices:action==='status'?{state:'mutual'}:{intent:null,suggestions:[]};};
    render=()=>{};showToast=message=>{state.testToast=message;};
  `);
  await run("openNowPushLink('"+match+"')");
  assert.match(run('renderModal()'), /id="now-selected-match"/);
  assert.equal(context.window.location.hash,'');
  assert.deepEqual(JSON.parse(run('JSON.stringify(calls)')),['notices','dashboard','status']);
  context.window.location.hash='now-match='+match;
  run('notices.length=0;state.modal=null');
  await run("openNowPushLink('"+match+"')");
  assert.match(run('state.testToast'),/expirou ou está indisponível/);
  assert.equal(run('state.modal'),null);
});

test('mobile notification renewal and display check refresh the remote device registration', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  context.Notification={permission:'granted'};
  const run=code=>vm.runInContext(code,context);
  run(`
    auth={currentUser:{uid:'pilot'}};state.user=auth.currentUser;state.profile={name:'Pilot'};
    render=()=>{};supportsMobilePush=()=>true;
    const actions=[];
    localStorage.getItem=key=>key.endsWith(':renewed')?'0':'device';
    registerMobilePushDevice=async user=>{
      actions.push('register:'+user.uid);
      return {active:true,scope:'https://www.hobbyhub.app.br/push/',showNotification:async()=>actions.push('display')};
    };
    showToast=()=>{};
    renewMobilePush('pilot');
  `);
  await run('automaticPushRenewal.promise');
  await run('testMobilePushDisplay()');
  assert.deepEqual(JSON.parse(run('JSON.stringify(actions)')),['register:pilot','register:pilot','display']);
});

test('chat fields, recording controls, and notification switches have accessible names', () => {
  const context = appContext();
  const run = code => vm.runInContext(code, context);
  run("state.user={uid:'reader'};state.chatMode='global';state.notificationSettingsLoaded=true;state.notificationSettings={pushGlobal:false};");
  assert.match(run('renderMessages()'), /<label class="sr-only" for="message-text">Mensagem<\/label>/);
  assert.match(run('renderMessages()'), /aria-label="Enviar mensagem"/);
  run("voiceDraft={recorder:{}};");
  assert.match(run('voiceComposer()'), /aria-label="Parar gravação de áudio"/);
  assert.match(run('voiceComposer()'), /aria-label="Cancelar gravação de áudio"/);
  run("voiceDraft={url:'blob:fixture'};");
  assert.match(run('voiceComposer()'), /aria-label="Descartar gravação de áudio"/);
  assert.match(run('renderNotificationSettings()'), /role="switch" aria-checked="false" aria-label="Chat global"/);
  assert.match(run('renderNotificationSettings()'), /role="switch" aria-checked="true" aria-label="Mensagens privadas"/);
});

test('successes and errors are passed to separate screen reader announcement regions', () => {
  const context = appContext();
  const nodes = {toast:{}, 'toast-status':{}, 'toast-error':{}};
  context.document.getElementById = id => nodes[id];
  context.setTimeout = () => 1;
  vm.runInContext("showToast('Mensagem enviada.');", context);
  assert.equal(nodes['toast-status'].textContent, 'Mensagem enviada.');
  assert.equal(nodes['toast-error'].textContent, '');
  vm.runInContext("showToast('Não foi possível enviar.',true);", context);
  assert.equal(nodes['toast-error'].textContent, 'Não foi possível enviar.');
  assert.equal(nodes['toast-status'].textContent, '');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="toast-status"[^>]*role="status"/);
  assert.match(html, /id="toast-error"[^>]*role="alert"/);
});

test('signup and profile controls send and refresh email verification without blocking access', async () => {
  const handlers={}, context=appContext(handlers), actions=[];
  context.actions=actions;
  context.FormData=function(){return [['email','test@example.test'],['password','password123'],['name','Ana'],['location','Recife']];};
  const run=code=>vm.runInContext(code,context);
  run(`
    const account={uid:'reader',email:'test@example.test',emailVerified:false,
      reload:async()=>{account.emailVerified=true;},getIdToken:async force=>actions.push(force)};
    auth={currentUser:account};
    firebase={createUserWithEmailAndPassword:async()=>{actions.push('signup');return {user:account};},sendEmailVerification:async user=>actions.push(user.uid)};
    state.authMode='register';render=()=>{};showToast=()=>{};
  `);
  await handlers.submit({target:{id:'auth-form'},preventDefault(){}});
  run("state.user=account;state.profile={name:'Ana',location:'Recife'}");
  assert.match(run('renderProfile()'),/data-action="verify-account-email"/);
  await run("onAction({dataset:{action:'verify-account-email'}})");
  await run("onAction({dataset:{action:'refresh-account-email'}})");
  assert.deepEqual(actions,['signup','reader','reader',true]);
  assert.equal(run('account.emailVerified'),true);
  assert.doesNotMatch(run('renderProfile()'),/data-action="verify-account-email"/);
});

test('the production chat changes queries only when the protected-room flag is enabled', () => {
  const context=appContext(),listeners=new Map(),stopped=[];
  context.listeners=listeners;
  context.stopped=stopped;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};db={};render=()=>{};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),
      collection:(_db,...parts)=>parts.join('/'),
      where:(key,op,value)=>[key,op,value].join(':'),
      query:(path,filter)=>path+'?'+filter,
      onSnapshot:(path,callback)=>{listeners.set(path,callback);return ()=>stopped.push(path);}
    };
    watchCommunityChatMode('reader');
  `);
  const project='artifacts/hubbyhub-98c71';
  const mode=listeners.get(project+'/settings/localChatRollout');
  const messages=project+'/public/data/messages';
  mode({data:()=>undefined});
  assert.ok(listeners.has(messages));
  assert.equal(run('protectedLocalChat'),false);
  mode({data:()=>({protectedRooms:true})});
  assert.ok(listeners.has(messages+'?scope:==:global'));
  assert.ok(listeners.has(project+'/localChatMemberships/reader'));
  assert.equal(run('protectedLocalChat'),true);
  mode({data:()=>({protectedRooms:false})});
  assert.equal(run('protectedLocalChat'),false);
  assert.deepEqual(stopped,[messages,messages+'?scope:==:global']);
});

test('the localhost pilot uses only the assigned city room for the local chat', async () => {
  const handlers={},context=appContext(handlers,'http://127.0.0.1:8000/?piloto=1'),writes=[];
  context.writes=writes;
  context.FormData=function(){return [['message','Mensagem nova']];};
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.profile={name:'Ana',location:'Olinda'};state.tab='messages';state.chatMode='community';
    state.messages=[{id:'old',text:'Histórico legado',senderId:'peer',location:'Olinda'}];
    pilotLocalRoom={id:'recife-pe',messages:[{id:'current',text:'Sala atribuída',senderId:'peer'}]};
    db={};firebase={collection:(_db,...path)=>path,addDoc:async(path,data)=>writes.push([path.join('/'),data.text])};
    render=()=>{};showToast=()=>{};
  `);
  const panel=run('renderMessages()');
  assert.match(panel,/Sala atribuída/);
  assert.match(panel,/Solicitar troca de cidade/);
  assert.doesNotMatch(panel,/Histórico legado/);
  const form={id:'message-form',dataset:{draftKey:'message-form:reader:pilot:recife-pe'},elements:{message:{value:'Mensagem nova'}}};
  context.document.getElementById=id=>id==='message-form'?form:null;
  await handlers.submit({target:form,preventDefault(){}});
  assert.equal(form.elements.message.value,'');
  assert.deepEqual(writes.map(entry=>Array.from(entry)),[['artifacts/demo-hobbyhub/localChatRooms/recife-pe/messages','Mensagem nova']]);
  run("state.communitySavedCloud={uid:'reader',markers:new Map([['current',true]])}");
  await run("onAction({dataset:{action:'toggle-community-saved'}})");
  assert.match(run('renderMessages()'),/data-action="jump-community-message" data-id="current"/);
  const focused=[];
  context.document.getElementById=id=>id==='community-message-current'?
    {focus:()=>focused.push(id),scrollIntoView:()=>focused.push('scroll')}:null;
  await run("onAction({dataset:{action:'jump-community-message',id:'current'}})");
  assert.deepEqual(focused,['community-message-current','scroll']);
  run("pilotLocalRoom={id:'olinda-pe',messages:[]}");
  await run("onAction({dataset:{action:'toggle-community-saved'}})");
  assert.doesNotMatch(run('renderMessages()'),/Sala atribuída|data-id="current"/);
  assert.equal(vm.runInContext('LOCAL_CHAT_PILOT',appContext({},'https://example.test/HobbyHub/?piloto=1')),false);
});

test('the compact event filter button counts only active facets and preserves them when folded', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.eventSearch='caminhada';state.eventHobby='Fotografia';state.eventCityFilter='mine';
  `,context);
  const closed=vm.runInContext('renderEvents()',context);
  assert.match(closed,/data-action="toggle-event-filters" aria-expanded="false"[^>]*>Filtros \(2\)/);
  assert.match(closed,/data-action="saved-event-searches"[^>]*>Minhas buscas/);
  await vm.runInContext("onAction({dataset:{action:'toggle-event-filters'}})",context);
  assert.match(vm.runInContext('renderEvents()',context),/event-extra-filters is-open/);
  await vm.runInContext("onAction({dataset:{action:'toggle-event-filters'}})",context);
  assert.match(vm.runInContext('renderEvents()',context),/Filtros \(2\)/);
  await vm.runInContext("onAction({dataset:{action:'clear-event-filters'}})",context);
  assert.doesNotMatch(vm.runInContext('renderEvents()',context),/Filtros \(2\)/);
});

test('saved search news counts matching events and sorts them from the next date', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.savedEventSearchesLoaded=true;
    state.savedEventSearches.set('photo',{id:'photo',name:'Fotografia',query:'',hobby:'Fotografia',
      community:'',format:'',city:'',alertSince:{toMillis:()=>100}});
    state.events=[
      {id:'late',title:'Encontro distante',hobby:'Fotografia',date:'2099-05-20',time:'10:00',createdAt:300},
      {id:'early',title:'Encontro próximo',hobby:'Fotografia',date:'2099-05-05',time:'11:00',createdAt:200},
      {id:'old',title:'Anúncio anterior',hobby:'Fotografia',date:'2099-05-01',time:'11:00',createdAt:99}
    ];
    state.modal='saved-event-searches';
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/2 eventos novos/);
  await vm.runInContext("onAction({dataset:{action:'view-saved-event-search-news',id:'photo'}})",context);
  const news=vm.runInContext('renderModal()',context);
  assert.match(news,/Encontro próximo[\s\S]*Encontro distante/);
  assert.doesNotMatch(news,/Anúncio anterior/);
  assert.match(news,/data-action="view-event" data-id="early"/);
  await vm.runInContext("onAction({dataset:{action:'back-saved-event-search-news'}})",context);
  assert.equal(vm.runInContext('state.modal',context),'saved-event-searches');
  assert.match(vm.runInContext('renderNotifications()',context),/data-action="view-saved-event-search-news" data-id="photo"/);
  vm.runInContext(`
    const photo=state.savedEventSearches.get('photo');
    state.savedEventSearches.set('other',{...photo,id:'other',name:'Outra busca'});
    showToast=()=>{};
    firebase={doc:(_db,...segments)=>segments.join('/'),serverTimestamp:()=>({toMillis:()=>300}),
      updateDoc:async(path,fields)=>{state.reviewedSearchPath=path;Object.assign(photo,fields);}};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'view-saved-event-search-news',id:'photo'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Marcar novidades como vistas/);
  await vm.runInContext("onAction({dataset:{action:'review-saved-event-search-news'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Nenhum evento novo nesta busca/);
  assert.match(vm.runInContext('state.reviewedSearchPath',context),/savedEventSearches\/photo$/);
  assert.equal(vm.runInContext("savedEventSearchNews(state.savedEventSearches.get('other')).length",context),2);
  vm.runInContext("state.events.push({...state.events[0],id:'new',title:'Publicado depois',createdAt:301})",context);
  assert.match(vm.runInContext('renderModal()',context),/Publicado depois/);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Encontro próximo|Encontro distante/);
});

test('saved search alerts match the agenda filters and do not duplicate hobby alerts', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    const search={name:'Fotos na praça',query:'praça',hobby:'Fotografia',community:'g',
      city:'city:petropolis',format:'in-person',alertSince:{toMillis:()=>100}};
    state.savedEventSearches=new Map([['one',search],['two',search]]);
    state.eventHobbyAlerts.set('Fotografia',{scope:'city',since:{toMillis:()=>100}});
    state.profile={location:'Petrópolis'};
    const event={date:'2099-05-01',time:'10:00',attendees:[],title:'Caminhada',location:'Praça',
      city:'Petrópolis',hobby:'Fotografia',groupId:'g',createdBy:'other',createdAt:200,format:'in-person'};
    state.events=[{...event,id:'match'},{...event,id:'older',createdAt:99},
      {...event,id:'other-city',city:'Santos'},{...event,id:'different-hobby',hobby:'Leitura'}];
  `,context);
  const matching="notificationItems().filter(item=>item.type==='event-hobby-alert')";
  assert.equal(vm.runInContext(matching+".map(item=>item.eventId).join(',')",context),'match');
  assert.equal(vm.runInContext(matching+'[0].searchName',context),'Fotos na praça');
  vm.runInContext('state.eventHobbyAlerts.clear();state.savedEventSearches.clear()',context);
  assert.equal(vm.runInContext(matching+'.length',context),0);
});

test('named event searches restore all saved filters and can be removed', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='events';state.modal='saved-event-searches';
    state.savedEventSearchesLoaded=true;
    state.savedEventSearches.set('photo',{id:'photo',name:'Fotografia <Petrópolis>',query:'caminhada',
      hobby:'Fotografia',community:'group',format:'in-person',city:'city:petropolis'});
    showToast=()=>{};
    firebase={doc:(_db,...parts)=>parts.join('/'),deleteDoc:async path=>{state.removedSearch=path;state.savedEventSearches.clear();}};
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/Fotografia &lt;Petrópolis&gt;/);
  await vm.runInContext("onAction({dataset:{action:'apply-event-search',id:'photo'}})",context);
  assert.equal(vm.runInContext('Object.values(currentEventSearch()).join("|")',context),'caminhada|Fotografia|group|in-person|city:petropolis');
  assert.match(vm.runInContext('renderEvents()',context),/value="city:petropolis" selected/);
  await vm.runInContext("onAction({dataset:{action:'saved-event-searches'}})",context);
  await vm.runInContext("onAction({dataset:{action:'delete-event-search',id:'photo'}})",context);
  assert.match(vm.runInContext('state.removedSearch',context),/members\/reader\/savedEventSearches\/photo$/);
  assert.match(vm.runInContext('renderModal()',context),/Nenhuma busca salva/);
});

test('the city filter prefers an explicit event city and still finds legacy venues', () => {
  const handlers={};
  const context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};state.profile={location:'São Paulo, SP'};
    const schedule={date:'2099-05-01',time:'10:00',attendees:[]};
    state.events=[
      {...schedule,id:'explicit',title:'No parque',city:'São Paulo',location:'Parque'},
      {...schedule,id:'legacy',title:'Na biblioteca',location:'Biblioteca, São Paulo'},
      {...schedule,id:'different',title:'Outra cidade',city:'Santos',hobby:'Fotografia',location:'Espaço São Paulo'},
      {...schedule,id:'different-hobby',title:'Encontro de leitura',city:'Santos',hobby:'Leitura',location:'Biblioteca'},
      {...schedule,id:'remote',title:'Sessão online',format:'online',location:'Online'}
    ];
  `,context);
  handlers.change({target:{id:'event-city-filter',value:'mine'}});
  const agenda=vm.runInContext('renderEvents()',context);
  assert.match(agenda,/No parque/);
  assert.match(agenda,/Na biblioteca/);
  assert.match(agenda,/Parque, São Paulo/);
  assert.doesNotMatch(agenda,/Outra cidade|Sessão online/);
  assert.match(agenda,/value="city:santos"[^>]*>Santos/);
  handlers.change({target:{id:'event-city-filter',value:'city:santos'}});
  handlers.change({target:{id:'event-hobby',value:'Fotografia'}});
  const selected=vm.runInContext('renderEvents()',context);
  assert.match(selected,/Outra cidade/);
  assert.doesNotMatch(selected,/No parque|Na biblioteca|Encontro de leitura|Sessão online/);
  assert.equal(vm.runInContext("eventMatchesProfileCity(state.events[2],{location:'São Paulo'})",context),false);
  assert.match(vm.runInContext("eventFormatFields('in-person','Parque','','','São Paulo')",context),/name="city".*value="São Paulo"/);
});

test('hobby notices include only new matching events and respect city and format', () => {
  const context=appContext();
  const alerts=vm.runInContext(`
    state.user={uid:'reader'};state.profile={location:'São Paulo, SP'};
    state.eventHobbyAlerts=new Map([
      ['Fotografia',{scope:'city',since:{toMillis:()=>100}}],
      ['Leitura',{scope:'online',since:{toMillis:()=>100}}]
    ]);
    const base={date:'2099-05-01',time:'10:00',createdAt:200,createdBy:'organizer',attendees:[]};
    state.events=[
      {...base,id:'local',hobby:'Fotografia',location:'Praça central, São Paulo - SP'},
      {...base,id:'online',hobby:'Leitura',format:'online',location:'Online'},
      {...base,id:'other-city',hobby:'Fotografia',location:'Rio de Janeiro'},
      {...base,id:'old',hobby:'Fotografia',location:'São Paulo',createdAt:99},
      {...base,id:'wrong-format',hobby:'Leitura',location:'São Paulo'},
      {...base,id:'cancelled',hobby:'Fotografia',location:'São Paulo',cancelled:true}
    ];
    notificationItems().filter(item=>item.type==='event-hobby-alert').map(item=>item.eventId).sort().join(',')
  `,context);
  assert.equal(alerts,'local,online');
});

test('mobile chat navigation preserves the inbox search and filter when returning from a conversation', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    window.matchMedia=()=>({matches:true});
    state.directThreadSearch='Lia';state.directThreadFilter='archived';
  `,context);
  assert.doesNotMatch(vm.runInContext('renderMessages()',context),/chat-shell mobile-chat-open/);
  await vm.runInContext("onAction({dataset:{action:'chat-community',value:'global'}})",context);
  assert.match(vm.runInContext('renderMessages()',context),/chat-shell mobile-chat-open/);
  vm.runInContext("state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'}",context);
  await vm.runInContext("onAction({dataset:{action:'toggle-mobile-chat-options'}})",context);
  assert.match(vm.runInContext('renderMessages()',context),/chat-options is-open/);
  await vm.runInContext("onAction({dataset:{action:'back-mobile-chats'}})",context);
  const inbox=vm.runInContext('renderMessages()',context);
  assert.doesNotMatch(inbox,/chat-shell mobile-chat-open|chat-options is-open/);
  assert.match(inbox,/value="Lia"/);
  assert.match(inbox,/data-value="archived" aria-pressed="true"/);
});

test('removed direct messages hide their content and disappear from saved messages and links', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=[
      {id:'deleted',senderId:'owner',createdAt:now()-100,text:'https://secret.example',deletedAt:{}},
      {id:'reply',senderId:'peer',createdAt:now()-50,text:'Entendido',replyTo:'deleted'}
    ];
    state.directSavedIds=new Set(['deleted']);
  `,context);
  const chat=vm.runInContext('renderMessages()',context);
  assert.equal((chat.match(/Mensagem apagada/g)||[]).length,2);
  assert.doesNotMatch(chat,/secret\.example|data-action="delete-direct-message" data-id="deleted"/);
  assert.match(vm.runInContext("state.directLinksLimit=25;renderMessages()",context),/Nenhum link compartilhado/);
  assert.match(vm.runInContext("state.directLinksLimit=0;state.directSavedLimit=25;renderMessages()",context),/Nenhuma mensagem salva/);
});

test('only the sender can edit a recent direct message and edited messages are labeled', () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'owner'};state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=[
      {id:'old',senderId:'owner',createdAt:now()-directMessageEditWindow,text:'Antiga'},
      {id:'peer',senderId:'peer',createdAt:now()-100,text:'Recebida',editedAt:{}},
      {id:'own',senderId:'owner',createdAt:now()-100,text:'Minha'}
    ];
    renderMessages()
  `,context);
  assert.match(html,/data-action="edit-direct-message" data-id="own"/);
  assert.doesNotMatch(html,/data-action="edit-direct-message" data-id="(?:old|peer)"/);
  assert.match(html,/Editada/);
});

test('muting a private conversation changes the navigation badge but keeps it in the unread filter', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.threads=[{id:'owner_peer',participants:['owner','peer']}];
    state.latestInboundAt.set('owner_peer',10);state.directThreadFilter='unread';
    render=()=>{};showToast=()=>{};
    firebase={doc:(_db,...parts)=>parts.join('/'),
      setDoc:async (path,data)=>{state.mutePath=path;state.mutedDirectThreads.set('owner_peer',data.until??0);},
      deleteDoc:async path=>{state.unmutePath=path;state.mutedDirectThreads.clear();}};
  `,context);
  assert.match(vm.runInContext("unreadBadge('messages')",context),/1 conversa não lida/);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-mute'}})",context);
  assert.match(vm.runInContext('renderMessages()',context),/1 hora[\s\S]*8 horas[\s\S]*Até reativar manualmente/);
  await vm.runInContext("onAction({dataset:{action:'set-direct-mute-duration',value:'1h'}})",context);
  assert.equal(vm.runInContext("unreadBadge('messages')",context),'');
  assert.match(vm.runInContext('renderMessages()',context),/data-id="peer"[\s\S]*Reativar contador/);
  assert.match(vm.runInContext('state.mutePath',context),/members\/owner\/privateMuted\/owner_peer$/);
  assert.equal(vm.runInContext("directThreadMuted('owner_peer',state.mutedDirectThreads.get('owner_peer'))",context),false);
  vm.runInContext("const expires=state.mutedDirectThreads.get('owner_peer');state.mutedDirectThreads.set('owner_peer',Date.now()-1);",context);
  assert.match(vm.runInContext("unreadBadge('messages')",context),/1 conversa não lida/);
  vm.runInContext("state.mutedDirectThreads.set('owner_peer',expires)",context);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-mute'}})",context);
  assert.equal(vm.runInContext('state.mutePath===state.unmutePath',context),true);
  assert.match(vm.runInContext("unreadBadge('messages')",context),/1 conversa não lida/);
});

test('the combined saved-message list fetches personal markers and searches names or message text', async () => {
  const handlers={};
  const context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'owner'};
    state.threads=[
      {id:'archive_owner',participants:['owner','archive'],names:{archive:'João'}},
      {id:'owner_peer',participants:['owner','peer'],names:{peer:'Lia'}}
    ];
    state.archivedDirectThreads.set('archive_owner',0);
    firebase={
      collection:(_db,...parts)=>parts.join('/'),
      doc:(path,id)=>path+'/'+id,
      getDocs:async path=>{
        if(!path.includes('/members/owner/privateSaved/'))throw Error('wrong marker path');
        return {docs:[{id:path.includes('archive_owner')?'first':'second'}]};
      },
      getDoc:async path=>({exists:()=>true,data:()=>path.endsWith('/first')
        ?{text:'Endereço da feira',createdAt:1}:{text:'Confirmado',createdAt:2}}),
      onSnapshot:(path,update)=>{if(path.endsWith('/first'))state.savedFirstUpdate=update;return ()=>{};}
    };
  `,context);
  await vm.runInContext('openAllSavedDirectMessages()',context);
  assert.match(vm.runInContext('renderMessages()',context),/Lia[\s\S]*João/);
  handlers.input({target:{id:'all-saved-direct-search',value:'JOAO'}});
  const byName=vm.runInContext('renderMessages()',context);
  assert.match(byName,/data-id="first" data-value="archive"/);
  assert.doesNotMatch(byName,/Confirmado/);
  handlers.input({target:{id:'all-saved-direct-search',value:'endereco'}});
  assert.match(vm.runInContext('renderMessages()',context),/Endereço da feira/);
  vm.runInContext('state.savedFirstUpdate({data:()=>({deletedAt:{},text:""})})',context);
  assert.doesNotMatch(vm.runInContext('renderMessages()',context),/Endereço da feira/);
});

test('saved private messages show only personal markers and can jump to their source', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=[
      {id:'saved',text:'Endereço <principal>',senderId:'peer',createdAt:1},
      {id:'other',text:'Mensagem comum',senderId:'owner',createdAt:2}
    ];
    state.directSavedIds=new Set(['saved']);
  `,context);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-saved-panel'}})",context);
  const panel=vm.runInContext('renderMessages()',context);
  assert.match(panel,/Endereço &lt;principal&gt;/);
  assert.match(panel,/data-action="toggle-direct-saved-message" data-id="saved"[^>]*>Remover dos salvos/);
  assert.doesNotMatch(panel,/Mensagem comum/);
  await vm.runInContext("onAction({dataset:{action:'jump-direct-message',id:'saved'}})",context);
  assert.equal(vm.runInContext('state.directSavedLimit',context),0);
  assert.equal(vm.runInContext('state.directHistoryAnchor',context),'saved');
});

test('shared private links render newest first with safe addresses and can jump to the source', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=[
      {id:'older',senderId:'owner',createdAt:1,text:'Veja (https://example.com/wiki/Foo(bar)).'},
      {id:'newer',senderId:'peer',createdAt:2,text:'https://example.org/?x=1&y=2; javascript:alert(1) https://user:pass@example.net/'}
    ];
    state.messages=[{id:'public',text:'https://public.example/'}];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-links'}})",context);
  const panel=vm.runInContext('renderMessages()',context);
  assert.match(panel,/href="https:\/\/example\.org\/\?x=1&amp;y=2"[\s\S]*href="https:\/\/example\.com\/wiki\/Foo\(bar\)"/);
  assert.match(panel,/target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(panel,/javascript:|example\.net|public\.example/);
  await vm.runInContext("onAction({dataset:{action:'jump-direct-message',id:'older'}})",context);
  assert.equal(vm.runInContext('state.directLinksLimit',context),0);
  assert.equal(vm.runInContext('state.directHistoryAnchor',context),'older');
});

test('private conversation name search normalizes names and works with the selected filter', () => {
  const handlers={};
  const context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'owner'};
    state.members=[{uid:'pin',name:'João da Silva'},{uid:'other',name:'Maria'}];
    state.threads=[
      {id:'owner_current',participants:['owner','current'],names:{current:'Joana'},createdAt:20},
      {id:'owner_pin',participants:['owner','pin'],createdAt:5},
      {id:'arch_owner',participants:['owner','arch'],names:{arch:'João Arquivado'}},
      {id:'other_owner',participants:['owner','other']}
    ];
    state.pinnedDirectThreads=['owner_pin'];
    state.archivedDirectThreads.set('arch_owner',0);
    state.latestInboundAt.set('owner_current',20);
  `,context);
  handlers.input({target:{id:'direct-thread-search',value:'JOA'}});
  const results=vm.runInContext('renderMessages()',context);
  assert.match(results,/data-id="pin"[\s\S]*data-id="current"/);
  assert.doesNotMatch(results,/data-id="arch"|data-id="other"/);
  const unread=vm.runInContext("state.directThreadFilter='unread';renderMessages()",context);
  assert.match(unread,/data-id="current"/);
  assert.doesNotMatch(unread,/data-id="pin"/);
  assert.match(vm.runInContext("state.directThreadFilter='archived';renderMessages()",context),/data-id="arch"/);
  handlers.input({target:{id:'direct-thread-search',value:'xyz'}});
  assert.match(vm.runInContext('renderMessages()',context),/Nenhuma conversa encontrada neste filtro/);
});

test('archived conversations return to the unread list when a newer message arrives', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.threads=[{id:'owner_peer',participants:['owner','peer']}];
    state.privateReadAt.set('owner_peer',10);
    state.latestInboundAt.set('owner_peer',10);
    state.archivedDirectThreads.set('owner_peer',10);
  `,context);
  assert.doesNotMatch(vm.runInContext('renderMessages()',context),/data-action="open-dm"/);
  assert.match(vm.runInContext("state.directThreadFilter='archived';renderMessages()",context),/data-action="open-dm" data-id="peer"/);
  const empty=vm.runInContext("state.latestInboundAt.set('owner_peer',11);renderMessages()",context);
  assert.match(empty,/Nenhuma conversa arquivada/);
  const unread=vm.runInContext("state.directThreadFilter='unread';renderMessages()",context);
  assert.match(unread,/chat-unread[^>]+data-action="open-dm" data-id="peer"/);
});

test('a personal unread marker restores a read conversation until it is opened again', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.threads=[{id:'owner_peer',participants:['owner','peer']}];
    state.directThreadFilter='unread';
    state.privateReadAt.set('owner_peer',10);
    state.latestInboundAt.set('owner_peer',10);
    render=()=>{};showToast=()=>{};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),collection:()=>({}),onSnapshot:()=>()=>{},
      setDoc:async path=>{state.savedUnreadMarker=path;state.manualUnreadThreads.add('owner_peer');},
      runTransaction:async(_db,callback)=>callback({
        get:async()=>({exists:()=>true}),
        delete:path=>{state.deletedUnreadMarker=path;state.manualUnreadThreads.delete('owner_peer');}
      })
    };
  `,context);
  await vm.runInContext("onAction({dataset:{action:'mark-direct-unread'}})",context);
  assert.match(vm.runInContext('state.savedUnreadMarker',context),/members\/owner\/privateUnread\/owner_peer$/);
  assert.match(vm.runInContext('renderMessages()',context),/data-action="open-dm" data-id="peer"/);
  await vm.runInContext("startDirect('peer')",context);
  assert.equal(vm.runInContext('state.savedUnreadMarker===state.deletedUnreadMarker',context),true);
  assert.match(vm.runInContext('renderMessages()',context),/Nenhuma conversa não lida/);
});

test('unread conversation filter keeps unread pins first and leaves the active chat open after reading', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'pin',name:'Lia'};
    state.threads=[
      {id:'owner_read',participants:['owner','read'],createdAt:100},
      {id:'owner_unread',participants:['owner','unread'],createdAt:3},
      {id:'owner_pin',participants:['owner','pin'],createdAt:1}
    ];
    state.latestInboundAt.set('owner_unread',4);
    state.latestInboundAt.set('owner_pin',2);
    state.pinnedDirectThreads=['owner_pin','owner_read'];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'filter-direct-threads',value:'unread'}})",context);
  const filtered=vm.runInContext('renderMessages()',context);
  assert.match(filtered,/data-value="unread" aria-pressed="true"/);
  assert.match(filtered,/data-action="open-dm" data-id="pin"[\s\S]*data-action="open-dm" data-id="unread"/);
  assert.doesNotMatch(filtered,/data-action="open-dm" data-id="read"/);
  const afterReading=vm.runInContext("state.privateReadAt.set('owner_pin',2);state.privateReadAt.set('owner_unread',4);renderMessages()",context);
  assert.doesNotMatch(afterReading,/data-action="open-dm"/);
  assert.match(afterReading,/Nenhuma conversa não lida/);
  assert.match(afterReading,/<strong>Lia<\/strong>/);
  await vm.runInContext("onAction({dataset:{action:'filter-direct-threads',value:'all'}})",context);
  assert.match(vm.runInContext('renderMessages()',context),/data-action="open-dm" data-id="read"/);
});

test('pinned private conversations appear before unread and recent conversations', () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'pin',name:'Lia'};
    state.threads=[
      {id:'owner_recent',participants:['owner','recent'],createdAt:100},
      {id:'owner_unread',participants:['owner','unread'],createdAt:3},
      {id:'owner_pin',participants:['owner','pin'],createdAt:1}
    ];
    state.latestInboundAt.set('owner_unread',4);
    state.pinnedDirectThreads=['owner_pin'];
    renderMessages()
  `,context);
  assert.match(html,/data-id="pin"[\s\S]*data-id="unread"[\s\S]*data-id="recent"/);
  assert.match(html,/Desafixar conversa/);
});

test('private message drafts save text and the reply independently for each account and peer', async () => {
  const context=appContext();
  vm.runInContext(`
    const storage=new Map();
    localStorage.getItem=key=>storage.get(key);
    localStorage.setItem=(key,value)=>storage.set(key,value);
    localStorage.removeItem=key=>storage.delete(key);
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directReply={id:'original'};
    saveCurrentPrivateMessageDraft('Texto <privado>');
  `,context);
  assert.equal(vm.runInContext('readPrivateMessageDraft(privateMessageDraftKey()).replyTo',context),'original');
  assert.match(vm.runInContext('renderMessages()',context),/value="Texto &lt;privado&gt;"/);
  assert.equal(vm.runInContext("readPrivateMessageDraft(privateMessageDraftKey('other'))",context),null);
  assert.equal(vm.runInContext("state.user={uid:'different'};readPrivateMessageDraft(privateMessageDraftKey())",context),null);
  vm.runInContext("state.user={uid:'owner'}",context);
  await vm.runInContext("onAction({dataset:{action:'cancel-direct-reply'}})",context);
  assert.equal(vm.runInContext('readPrivateMessageDraft(privateMessageDraftKey()).replyTo',context),'');
  assert.equal(vm.runInContext('readPrivateMessageDraft(privateMessageDraftKey()).message',context),'Texto <privado>');
  vm.runInContext("saveCurrentPrivateMessageDraft('')",context);
  assert.equal(vm.runInContext('readPrivateMessageDraft(privateMessageDraftKey())',context),null);
});

test('private replies quote messages from the same conversation and can be cancelled', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=[
      {id:'original',senderId:'peer',text:'Onde fica <o local>?',createdAt:1},
      {id:'answer',senderId:'owner',text:'Na praça',replyTo:'original',createdAt:2},
      {id:'missing',senderId:'owner',text:'Até logo',replyTo:'unknown',createdAt:3}
    ];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'reply-direct-message',id:'original'}})",context);
  const html=vm.runInContext('renderMessages()',context);
  assert.match(html,/Respondendo a/);
  assert.match(html,/data-action="jump-direct-message" data-id="original".*Onde fica &lt;o local&gt;\?/);
  assert.doesNotMatch(html,/data-action="jump-direct-message" data-id="unknown"/);
  await vm.runInContext("onAction({dataset:{action:'cancel-direct-reply'}})",context);
  assert.doesNotMatch(vm.runInContext('renderMessages()',context),/Respondendo a/);
});

test('private chat search finds accented text outside the recent window and opens its message', () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.directMessages=Array.from({length:220},(_,i)=>({
      id:'message-'+i,senderId:'owner',createdAt:i,text:i===12?'Endereço <principal>':'Outro assunto'
    }));
    state.messages=[{id:'public',text:'Endereço público',scope:'global'}];
  `,context);
  assert.ok(!vm.runInContext('renderMessages()',context).includes('id="direct-message-message-12"'));
  const results=vm.runInContext("state.directSearch={query:' ENDERECO ',limit:20};renderMessages()",context);
  assert.match(results,/1 mensagem encontrada/);
  assert.match(results,/data-id="message-12"/);
  assert.match(results,/Endereço &lt;principal&gt;/);
  assert.doesNotMatch(results,/Endereço público/);
  const opened=vm.runInContext("showDirectMessage('message-12');renderMessages()",context);
  assert.match(opened,/id="direct-message-message-12" tabindex="-1"/);
  assert.match(opened,/Ir para as mais recentes/);
  assert.doesNotMatch(vm.runInContext("state.chatMode='global';renderMessages()",context),/id="direct-search"|data-action="toggle-direct-search"/);
});

test('notifications count unread items and only show reports to current moderators', () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.members=[{uid:'visitor',name:'Lia'}];
    state.notifications=[{id:'follow-visitor',type:'follow',actorId:'visitor',createdAt:10}];
    state.receivedTestimonials=[{id:'visitor',createdAt:20}];
    state.groups=[{id:'owned',name:'Fotografia',createdBy:'owner'},{id:'other',name:'Pintura',createdBy:'visitor'}];
    state.reportNotices.set('owned',[{id:'one',createdAt:30}]);
    state.reportNotices.set('other',[{id:'two',createdAt:40}]);
  `, context);
  const html = vm.runInContext('renderNotifications()', context);
  assert.match(html, /Nova denúncia em Fotografia/);
  assert.match(html, /Lia começou a seguir você/);
  assert.match(html, /Ver depoimentos/);
  assert.doesNotMatch(html, /Pintura/);
  assert.match(vm.runInContext('notificationButton(true)', context), /4 não lidas/);
  vm.runInContext('markNotificationsRead(notificationItems())', context);
  assert.doesNotMatch(vm.runInContext('notificationButton()', context), /não lidas/);
  vm.runInContext("state.notifications[0].createdAt=50", context);
  assert.match(vm.runInContext('notificationButton()', context), /1 não lidas/);
});

test('group moderation history offers restoration to the creator only and escapes reasons', () => {
  const context = appContext();
  const owner = vm.runInContext(`
    state.user={uid:'owner'};state.modal='moderation-history';state.selectedGroup='g';
    state.groups=[{id:'g',createdBy:'owner',members:['owner','moderator']}];
    state.moderationHistory={groupId:'g',entries:[{id:'a',post:{content:'Texto original'},reason:'<b>Motivo</b>'}]};
    renderModal()
  `, context);
  assert.match(owner, /Restaurar publicação/);
  assert.match(owner, /&lt;b&gt;Motivo&lt;\/b&gt;/);
  const moderator = vm.runInContext(`state.user={uid:'moderator'};state.groupRoles.set('g','active');renderModal()`, context);
  assert.match(moderator, /Texto original/);
  assert.doesNotMatch(moderator, /Restaurar publicação/);
  assert.doesNotMatch(vm.runInContext(`state.groupRoles.clear();renderModal()`, context), /Texto original/);
});

test('comments left on a removed post do not render while the post is absent', () => {
  const context = appContext();
  const content = vm.runInContext(`
    state.modal='comments';state.selectedPost='removed';state.comments=[{text:'Comentário anterior'}];renderModal()
  `, context);
  assert.match(content, /Publicação indisponível/);
  assert.doesNotMatch(content, /Comentário anterior|id="comment-form"/);
});

test('group moderators can open a reason form for just the selected comment', async () => {
  const context = appContext();
  const comments = vm.runInContext(`
    state.user={uid:'moderator'};state.modal='comments';state.selectedPost='p';
    state.groups=[{id:'g',createdBy:'owner',members:['moderator']}];
    state.groupRoles.set('g','active');
    state.posts=[{id:'p',groupId:'g',content:'Publicação'}];
    state.comments=[{id:'c',userId:'owner',text:'Trecho selecionado'},{id:'sibling',userId:'owner',text:'Outro trecho'}];
    renderModal()
  `, context);
  assert.match(comments, /data-action="moderate-comment" data-id="c"/);
  await vm.runInContext(`onAction({dataset:{action:'moderate-comment',id:'c'}})`, context);
  const form = vm.runInContext('renderModal()', context);
  assert.match(form, /Remover comentário/);
  assert.match(form, /Trecho selecionado/);
  assert.doesNotMatch(form, /Outro trecho/);
});

test('a pending moderator can accept, and only active moderators get controls for that group', () => {
  const context = appContext();
  const pending = vm.runInContext(`
    state.user={uid:'member'};state.selectedGroup='g';state.modal='group-detail';
    state.groups=[{id:'g',name:'Fotografia',createdBy:'owner',members:['owner','member']},
      {id:'other',name:'Leitura',createdBy:'someone',members:['member','someone']}];
    state.posts=[{id:'p',groupId:'g',content:'Publicação do grupo'},{id:'p2',groupId:'other',content:'Publicação de outro grupo'}];
    state.groupRoles.set('g','pending');
    renderModal()
  `, context);
  assert.match(pending, /Aceitar convite/);
  assert.doesNotMatch(pending, /data-action="pin-group-post"/);
  const active = vm.runInContext(`state.groupRoles.set('g','active');renderModal()`, context);
  assert.match(active, /data-action="pin-group-post"/);
  assert.match(active, /data-action="moderate-post"/);
  assert.match(active, /Deixar a moderação/);
  assert.doesNotMatch(vm.runInContext(`state.selectedGroup='other';renderModal()`, context), /data-action="pin-group-post"/);
  assert.doesNotMatch(vm.runInContext(`state.selectedGroup='g';state.groupRoles.delete('g');renderModal()`, context), /data-action="pin-group-post"/);
});

test('community tabs separate memberships and show the latest post and nearest active event', () => {
  const context = appContext();
  const mine = vm.runInContext(`
    state.user={uid:'a'};
    state.groups=[
      {id:'mine',name:'Meu clube',members:['a'],hobby:'Fotografia',location:'São Paulo'},
      {id:'discovery',name:'Fotografia no litoral',members:['b'],hobby:'Fotografia',location:'Santos, SP'},
      {id:'wrongCity',name:'Fotografia da serra',members:['b'],hobby:'Fotografia',location:'Petrópolis'},
      {id:'wrongHobby',name:'Leitores do litoral',members:['b'],hobby:'Leitura',location:'Santos'}
    ];
    state.posts=[
      {id:'old',groupId:'mine',content:'Post antigo',createdAt:1},
      {id:'fresh',groupId:'mine',content:'Post mais recente',createdAt:2}
    ];
    state.events=[
      {id:'later',groupId:'mine',title:'Evento posterior',date:'2099-01-02',time:'15:00'},
      {id:'cancelled',groupId:'mine',title:'Evento cancelado',date:'2099-01-01',time:'10:00',cancelled:true},
      {id:'next',groupId:'mine',title:'Próximo encontro',date:'2099-01-01',time:'15:00'}
    ];
    renderGroups()
  `, context);
  assert.match(mine, /Meu clube/);
  assert.match(mine, /data-action="comments" data-id="fresh"/);
  assert.match(mine, /data-action="view-event" data-id="next"/);
  assert.doesNotMatch(mine, /Post antigo|Evento posterior|Evento cancelado|Fotografia no litoral/);
  const discovery = vm.runInContext(`
    state.groupView='discover';state.groupHobby='Fotografia';state.groupCity='santos';renderGroups()
  `, context);
  assert.match(discovery, /Fotografia no litoral/);
  assert.doesNotMatch(discovery, /Meu clube|Fotografia da serra|Leitores do litoral/);
});

test('the upcoming agenda groups filtered events by day and sorts each group by time', () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.eventHobby='Fotografia';
    state.events=[
      {id:'later',title:'À tarde',hobby:'Fotografia',date:'2026-11-25',time:'16:00'},
      {id:'before',title:'De manhã',hobby:'Fotografia',date:'2026-11-25',time:'09:00'},
      {id:'tomorrow',title:'Passeio de amanhã',hobby:'Fotografia',date:'2026-11-26',time:'11:00'},
      {id:'later-day',title:'Passeio de sábado',hobby:'Fotografia',date:'2026-11-28',time:'11:00'},
      {id:'other',title:'Outro hobby',hobby:'Leitura',date:'2026-11-25',time:'08:00'}
    ];
    renderEvents(new Date(2026,10,25,12))
  `,context);
  assert.match(html,/>Hoje<\/h2>[\s\S]*De manhã[\s\S]*À tarde[\s\S]*>Amanhã<\/h2>[\s\S]*Passeio de amanhã[\s\S]*Sábado, 28 de novembro[\s\S]*Passeio de sábado/);
  assert.doesNotMatch(html,/Outro hobby/);
});

test('the event agenda combines search, hobby, community and date filters', () => {
  const context = appContext();
  const results = vm.runInContext(`
    state.groups=[{id:'club',name:'Clube Litorâneo',location:'Santos, SP'},{id:'other',name:'Outro clube',location:'Santos'}];
    state.events=[
      {id:'match',title:'Passeio fotográfico',hobby:'Fotografia',groupId:'club',date:'2099-01-01',location:'Praça'},
      {id:'history',title:'Encontro antigo',hobby:'Fotografia',groupId:'club',date:'2000-01-01',location:'Praça'},
      {id:'hobby',title:'Outro hobby',hobby:'Leitura',groupId:'club',date:'2099-01-01'},
      {id:'group',title:'Outra comunidade',hobby:'Fotografia',groupId:'other',date:'2099-01-01'},
      {id:'city',title:'Outro local',hobby:'Fotografia',date:'2099-01-01',location:'Recife'}
    ];
    state.eventSearch='SANTOS';state.eventCommunity='club';state.eventHobby='Fotografia';
    renderEvents()
  `, context);
  assert.match(results, /Passeio fotográfico/);
  assert.match(results, /1 evento encontrado/);
  assert.doesNotMatch(results, /Encontro antigo|Outro hobby|Outra comunidade|Outro local/);
  assert.match(vm.runInContext(`state.eventFilter='past';renderEvents()`, context), /Encontro antigo/);
  assert.match(vm.runInContext(`state.eventSearch='Campinas';renderEvents()`, context), /Nenhum evento encontrado/);
});

test('the personal agenda recommends active events by profile hobby or community membership', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'reader'};
    state.profile={hobbies:[' Fotografia analógica ']};
    state.groups=[{id:'joined',name:'Clube local',members:['reader']},{id:'external',name:'Outro clube',members:['other']}];
    state.events=[
      {id:'hobby',title:'Câmera e filme',date:'2099-06-02',hobby:'FOTOGRAFIA ANALOGICA'},
      {id:'community',title:'Corrida do clube',date:'2099-06-01',time:'16:00',groupId:'joined',hobby:'Corrida'},
      {id:'earlier-today',title:'Corrida concluída hoje',date:'2099-06-01',time:'09:00',groupId:'joined'},
      {id:'outside',title:'Corrida de fora',date:'2099-06-01',groupId:'external',hobby:'Corrida'},
      {id:'past',title:'Corrida antiga do clube',date:'2000-01-01',groupId:'joined'},
      {id:'cancelled',title:'Corrida cancelada do clube',date:'2099-06-03',groupId:'joined',cancelled:true}
    ];
    state.eventFilter='recommended';renderEvents(new Date(2099,5,1,10))
  `, context);
  assert.match(markup, /Corrida do clube[\s\S]*Câmera e filme/);
  assert.doesNotMatch(markup, /Corrida de fora|Corrida antiga do clube|Corrida concluída hoje|Corrida cancelada do clube/);
  const filtered = vm.runInContext("state.eventCommunity='joined';renderEvents(new Date(2099,5,1,10))", context);
  assert.match(filtered, /Corrida do clube/);
  assert.doesNotMatch(filtered, /Câmera e filme/);
});

test('Meus eventos lists confirmed events chronologically and keeps cancellation details visible', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'reader'};
    state.events=[
      {id:'later',title:'Encontro da tarde',date:'2099-07-01',time:'15:00',location:'Praça',attendees:['reader']},
      {id:'earlier',title:'Encontro da manhã',date:'2099-07-01',time:'08:00',location:'Parque',attendees:['reader']},
      {id:'cancelled',title:'Encontro cancelado',date:'2099-06-30',cancelled:true,attendees:['reader']},
      {id:'outside',title:'Sem confirmação',date:'2099-06-30',attendees:['other']}
    ];
    state.eventFilter='mine';renderEvents()
  `, context);
  assert.match(markup, /Encontro cancelado[\s\S]*Evento cancelado[\s\S]*Encontro da manhã[\s\S]*Parque[\s\S]*Encontro da tarde[\s\S]*Praça/);
  assert.doesNotMatch(markup, /Sem confirmação/);
  const empty = vm.runInContext('state.events=[];renderEvents()', context);
  assert.match(empty, /Você ainda não confirmou nenhum evento/);
  assert.match(empty, /Ver próximos eventos/);
});

test('community polls present private ballots, totals after voting, and no controls after closing', () => {
  const context = appContext();
  const open = vm.runInContext(`
    state.user={uid:'member'};
    state.selectedGroup='club';
    state.groups=[{id:'club',createdBy:'owner',members:['owner','member']}];
    state.pollDetail={groupId:'club',poll:{id:'poll',question:'Passeio <especial>?',options:{a:'Sábado',b:'Domingo',c:'',d:''},
      endsAt:{toMillis:()=>Date.now()+10000,toDate:()=>new Date()}},loading:false};
    renderPoll()
  `, context);
  assert.match(open, /Passeio &lt;especial&gt;/);
  assert.match(open, /Votar nesta opção/);
  assert.match(open, /Os resultados aparecem depois que você votar/);
  assert.doesNotMatch(vm.runInContext('renderGroupPolls()', context), /Criar enquete/);
  vm.runInContext("state.groupRoles.set('club','active')", context);
  assert.match(vm.runInContext('renderGroupPolls()', context), /Criar enquete/);
  const voted = vm.runInContext("state.pollDetail.choice='b';state.pollDetail.totals={a:1,b:3,c:0,d:0};renderPoll()", context);
  assert.match(voted, /3 votos · 75%/);
  assert.match(voted, /disabled>Seu voto/);
  assert.match(voted, /Mudar para esta opção/);
  const closed = vm.runInContext("state.pollDetail.poll.endsAt.toMillis=()=>0;renderPoll()", context);
  assert.match(closed, /Encerrada em/);
  assert.doesNotMatch(closed, /data-action="vote-poll"/);
  assert.match(vm.runInContext("state.groups[0].members=['owner'];renderPoll()", context), /Enquete indisponível/);
});

test('poll notifications show open polls to members and final counts to voters', async () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'member'};
    state.groups=[
      {id:'club',name:'Fotografia',members:['member']},
      {id:'elsewhere',name:'Privado',members:['other']}
    ];
    const timestamp=ms=>({toMillis:()=>ms});
    const poll=(id,question,deadline)=>({id,question,createdAt:timestamp(now()-5000),endsAt:timestamp(deadline)});
    state.pollWatches.set('club',{polls:[
      poll('new','Novo passeio',now()+5000),poll('voted','Resultado do museu',now()-1000),poll('ignored','Sem voto',now()-1000)
    ],ballots:new Map([['voted',true],['ignored',false]])});
    state.pollWatches.set('elsewhere',{polls:[poll('private','Apenas associados',now()+5000)],ballots:new Map()});
    openPoll=async(group,poll)=>{state.selectedGroup=group;state.pollDetail={groupId:group,poll};};
  `, context);
  const html = vm.runInContext('renderNotifications()', context);
  assert.match(html, /Nova enquete em Fotografia · Novo passeio/);
  assert.match(html, /Resultado da enquete em Fotografia · Resultado do museu/);
  assert.doesNotMatch(html, /Sem voto|Apenas associados/);
  const openResult = `onAction({dataset:{action:'open-notification',id:notificationItems().find(item=>item.type==='poll-result').readKey}})`;
  await vm.runInContext(openResult, context);
  assert.equal(vm.runInContext('state.pollDetail.poll.id', context), 'voted');
  assert.match(vm.runInContext('notificationButton()', context), /2 não lidas/);
});

test('a closed poll drafts a group event with the sole winning option for active moderators', async () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'moderator'};
    state.groups=[{id:'club',createdBy:'owner',name:'Clube',hobby:'Fotografia',members:['owner','moderator']}];
    state.modal='poll-detail';
    state.pollDetail={groupId:'club',poll:{id:'poll',question:'Qual passeio?',options:{a:'Passeio no parque',b:'Visita ao museu',c:'',d:''},
      endsAt:{toMillis:()=>0,toDate:()=>new Date(0)}},totals:{a:3,b:1,c:0,d:0}};
  `, context);
  assert.doesNotMatch(vm.runInContext('renderPoll()', context), /event-from-poll/);
  await vm.runInContext("onAction({dataset:{action:'event-from-poll'}})", context);
  assert.equal(vm.runInContext('state.modal', context), 'poll-detail');
  vm.runInContext("state.groupRoles.set('club','active')", context);
  assert.match(vm.runInContext('renderPoll()', context), /event-from-poll/);
  await vm.runInContext("onAction({dataset:{action:'event-from-poll'}})", context);
  assert.equal(vm.runInContext('state.eventGroupId', context), 'club');
  const draft = vm.runInContext('renderModal()', context);
  assert.match(draft, /Evento em Clube/);
  assert.match(draft, /name="title"[^>]+value="Passeio no parque"/);
  assert.match(draft, /name="time" type="time" required/);
  assert.doesNotMatch(draft, /Nova edição/);
  assert.equal(vm.runInContext('state.pollDetail.totals.b=3;pollEventTitle(state.pollDetail)', context), '');
  assert.equal(vm.runInContext('state.pollDetail.totals.a=0;state.pollDetail.totals.b=0;pollEventTitle(state.pollDetail)', context), '');
  assert.doesNotMatch(vm.runInContext('state.pollDetail.poll.endsAt.toMillis=()=>Date.now()+10000;renderPoll()', context), /event-from-poll/);
});

test('event questions display the pinned answer and organize response controls by role', () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'guest'};
    const event={id:'event',createdBy:'organizer'};
    state.eventDiscussion={eventId:'event',pinned:'pinned',questions:[
      {id:'pinned',authorId:'guest',question:'Onde encontrar o grupo?',answer:'Portão <principal>'},
      {id:'open',authorId:'guest',question:'Preciso levar algo?'}
    ]};
  `, context);
  const guest = vm.runInContext('renderEventQuestions(event)', context);
  assert.match(guest, /Resposta fixada[\s\S]*Portão &lt;principal&gt;/);
  assert.match(guest, /event-question-form/);
  assert.doesNotMatch(guest, /answer-event-question|unpin-event-question/);
  const organizer = vm.runInContext("state.user={uid:'organizer'};renderEventQuestions(event)", context);
  assert.match(organizer, /data-action="unpin-event-question"/);
  assert.match(organizer, /data-action="answer-event-question" data-id="open"/);
  assert.doesNotMatch(organizer, /data-action="pin-event-question" data-id="open"/);
  const cancelled = vm.runInContext('event.cancelled=true;renderEventQuestions(event)', context);
  assert.match(cancelled, /Resposta fixada/);
  assert.doesNotMatch(cancelled, /event-question-form|answer-event-question/);
});

test('an event answer notice identifies the event and opens the exact question', async () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'guest'};
    state.events=[{id:'event',title:'Passeio no parque'}];state.eventsLoaded=true;
    state.notifications=[{id:'reply',type:'event-answer',actorId:'organizer',eventId:'event',questionId:'older-question',createdAt:10}];
    openEventDetail=(id,questionId)=>{state.selectedEvent=id;state.eventAnswerId=questionId;};
  `, context);
  assert.match(vm.runInContext('renderNotifications()', context), /Sua pergunta foi respondida · Passeio no parque/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'reply:10'}})", context);
  assert.equal(vm.runInContext('state.selectedEvent', context), 'event');
  assert.equal(vm.runInContext('state.eventAnswerId', context), 'older-question');
  assert.match(vm.runInContext('notificationButton()', context), /1 não lidas/);
});

test('limited events offer the reserved seat only to the head of the waitlist', () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'first'};
    const event={id:'event',title:'Oficina',date:'2099-01-01',capacity:2,attendees:['organizer'],
      waitlist:['first','second'],offerAt:{toMillis:()=>now()-1000}};
    state.events=[event];
  `, context);
  assert.match(vm.runInContext('eventCard(event)', context), /Confirmar vaga/);
  assert.match(vm.runInContext('eventCard(event)', context), /Liberar vaga/);
  assert.match(vm.runInContext('renderNotifications()', context), /Uma vaga está reservada para você · Oficina/);
  const second = vm.runInContext("state.user={uid:'second'};eventCard(event)", context);
  assert.match(second, /Sair da lista de espera/);
  assert.match(second, /posição 2/);
  assert.doesNotMatch(second, /Liberar vaga/);
  assert.doesNotMatch(vm.runInContext('renderNotifications()', context), /Uma vaga/);
  assert.match(vm.runInContext("state.user={uid:'other'};eventCard(event)", context), /Entrar na lista de espera/);
});

test('the waiting-list agenda shows current entries and releasing a seat leaves its queue', async () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.eventFilter='waitlist';
    const event={id:'office',title:'Oficina em espera',date:'2099-01-01',capacity:2,attendees:['host'],
      waitlist:['reader','other'],offerAt:{toMillis:()=>now()-1000}};
    state.events=[event,{...event,id:'cancelled',cancelled:true,title:'Encontro cancelado'},
      {...event,id:'another',title:'Outra fila',waitlist:['other']}];
    changeEventSeat=async(id,intent,uid)=>{state.release={id,intent,uid};event.waitlist.shift();return 'left-queue';};
    showToast=()=>{};
  `, context);
  const agenda = vm.runInContext('renderEvents()', context);
  assert.match(agenda, /Oficina em espera[\s\S]*Sua vaga está reservada até[\s\S]*Liberar vaga/);
  assert.doesNotMatch(agenda, /Encontro cancelado|Outra fila/);
  await vm.runInContext("onAction({dataset:{action:'release-event-seat',id:'office'}})", context);
  assert.equal(vm.runInContext('state.release.intent', context), 'leave-queue');
  assert.match(vm.runInContext('renderEvents()', context), /Você não está em nenhuma lista de espera/);
});

test('organizer panel separates confirmed, reserved, free and waiting seats', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'host'};
    state.members=[{uid:'host',name:'Zélia'},{uid:'confirmed',name:'Ana <Teste>'},{uid:'queued',name:'Pessoa na fila'}];
    const event={id:'office',title:'Oficina',date:'2099-01-01',capacity:4,createdBy:'host',attendees:['host','confirmed'],
      waitlist:['reserved','queued'],offerAt:{toMillis:()=>now()-1000}};
    state.events=[event];state.selectedEvent=event.id;state.modal='event-detail';
    renderModal()
  `, context);
  assert.match(markup, /Vagas ocupadas<\/dt><dd><strong>2 de 4/);
  assert.match(markup, /Vagas livres<\/dt><dd><strong>1/);
  assert.match(markup, /Reservas pendentes<\/dt><dd><strong>1/);
  assert.match(markup, /Pessoas aguardando na fila<\/dt><dd><strong>1/);
  assert.match(markup, /Ana &lt;Teste&gt;[\s\S]*Zélia \(organizador\)/);
  assert.doesNotMatch(markup, /Pessoa na fila/);
  assert.doesNotMatch(vm.runInContext("state.user={uid:'confirmed'};renderModal()", context), /Painel do organizador/);
  assert.doesNotMatch(vm.runInContext("state.user={uid:'host'};event.cancelled=true;renderModal()", context), /Vagas livres|Reservas pendentes/);
});

test('organizer bulletins appear in the event and bell only for the intended roles', async () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'confirmed'};
    const event={id:'event',title:'Oficina de fotografia',createdBy:'host',attendees:['confirmed']};
    state.events=[event];
    state.eventBulletins.set('event',{entries:[{id:'update',text:'Portão <lateral>',createdAt:{toMillis:()=>10}}]});
    openEventDetail=id=>{state.selectedEvent=id;};
  `, context);
  assert.match(vm.runInContext('renderEventBulletins(event)', context), /Portão &lt;lateral&gt;/);
  assert.doesNotMatch(vm.runInContext('renderEventBulletins(event)', context), /event-bulletin-form/);
  assert.match(vm.runInContext('renderNotifications()', context), /Recado do organizador · Oficina de fotografia/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'event-bulletin:event:update:10'}})", context);
  assert.equal(vm.runInContext('state.selectedEvent', context), 'event');
  assert.equal(vm.runInContext("state.user={uid:'outsider'};renderEventBulletins(event)", context), '');
  assert.doesNotMatch(vm.runInContext('renderNotifications()', context), /Recado do organizador/);
  assert.match(vm.runInContext("state.user={uid:'host'};renderEventBulletins(event)", context), /event-bulletin-form/);
  assert.doesNotMatch(vm.runInContext('renderNotifications()', context), /Recado do organizador/);
});

test('organizer check-in distinguishes arrivals and limits edits to the active event day', () => {
  const context = appContext();
  vm.runInContext(`
    state.user={uid:'host'};
    state.members=[{uid:'host',name:'Organizadora'},{uid:'guest',name:'Lia'}];
    const event={id:'office',date:eventCheckinDay(),createdBy:'host',attendees:['host','guest']};
    state.eventCheckins={eventId:'office',present:new Set(['guest'])};
  `, context);
  const panel = vm.runInContext('renderEventOrganizerPanel(event)', context);
  assert.match(panel, /1 pessoa presente/);
  assert.match(panel, /Lia <strong>· Presente/);
  assert.match(panel, /undo-event-checkin" data-id="guest"/);
  assert.match(panel, /record-event-checkin" data-id="host"/);
  assert.doesNotMatch(vm.runInContext("event.date='2001-01-01';renderEventOrganizerPanel(event)", context), /record-event-checkin|undo-event-checkin/);
  assert.equal(vm.runInContext("state.user={uid:'guest'};renderEventOrganizerPanel(event)", context), '');
});

test('personal history includes ended confirmations and private check-ins without a current RSVP', () => {
  const context = appContext();
  const markup=vm.runInContext(`
    state.user={uid:'reader'};state.eventFilter='history';
    const checked={id:'y',title:'Chegada registrada',date:'2000-01-02',attendees:['host']};
    state.events=[checked,{id:'x',title:'Confirmação anterior',date:'2000-01-01',attendees:['reader']},
      {id:'z',title:'Visita sem confirmação',date:'2000-01-03',attendees:['host']},
      {id:'later',title:'Encontro futuro',date:'2099-01-01',attendees:['reader']}];
    state.personalHistory.records.set(historyKey(checked),true);
    renderEvents()
  `,context);
  assert.match(markup,/Chegada registrada[\s\S]*Presença registrada[\s\S]*Avaliar encontro[\s\S]*Confirmação anterior/);
  assert.doesNotMatch(markup,/Visita sem confirmação|Encontro futuro/);
  const feedback=vm.runInContext("state.eventFeedback={id:'y',entries:[]};renderEventFeedback(checked)",context);
  assert.match(feedback,/event-feedback-form/);
  assert.doesNotMatch(feedback,/Resumo privado/);
});

test('an organizer can draft a public recap using only the completed group event title', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'host'};state.profile={name:'Host'};
    state.groups=[{id:'club',name:'Clube',members:['host','guest']}];
    const event={id:'ended',groupId:'club',date:'2000-01-01',createdBy:'host',title:'Oficina <especial>'};
    state.events=[event];state.selectedEvent='ended';state.modal='event-detail';
    state.eventFeedback={id:'ended',entries:[{id:'guest',comment:'Comentário privado'}]};
  `,context);
  assert.match(vm.runInContext('renderEventOrganizerPanel(event)',context),/Publicar relato do encontro/);
  await vm.runInContext("onAction({dataset:{action:'compose-event-recap',id:'ended'}})",context);
  const draft=vm.runInContext('renderModal()',context);
  assert.match(draft,/Relato do encontro/);
  assert.match(draft,/Oficina &lt;especial&gt;/);
  assert.doesNotMatch(draft,/Comentário privado/);
  assert.equal(vm.runInContext('state.composingGroup',context),'club');
  assert.equal(vm.runInContext("state.user={uid:'guest'};canComposeEventRecap(event)",context),false);
  assert.equal(vm.runInContext("state.user={uid:'host'};canComposeEventRecap({...event,date:'2099-01-01'})",context),false);
});

test('recap links connect the matching event and publication in both directions', () => {
  const context=appContext();
  vm.runInContext(`
    const event={id:'event',groupId:'group'};
    const post={id:'recap',groupId:'group',eventRecapId:'event'};
    state.events=[event];state.posts=[post];
  `,context);
  assert.match(vm.runInContext('postCard(post)',context),/data-action="view-event" data-id="event">Ver encontro/);
  assert.match(vm.runInContext('eventRecapButton(event)',context),/data-action="comments" data-id="recap">Ler relato/);
  assert.equal(vm.runInContext("recapEventButton({...post,groupId:'other'})",context),'');
  assert.equal(vm.runInContext('state.posts=[];eventRecapButton(event)',context),'');
});

test('saved events are filtered separately from attendance and queues', () => {
  const context=appContext();
  const saved=vm.runInContext(`
    state.user={uid:'reader'};state.eventFilter='saved';
    state.events=[{id:'saved',title:'Oficina guardada',date:'2099-01-01',location:'Biblioteca',time:'14:30',capacity:4,attendees:['host'],waitlist:[]},
      {id:'confirmed',title:'Feira confirmada',date:'2099-01-01',attendees:['reader']}];
    state.savedEventDates.set('saved',null);
    renderEvents()
  `,context);
  assert.match(saved,/Oficina guardada/);
  assert.match(saved,/Biblioteca/);
  assert.match(saved,/14:30/);
  assert.match(saved,/Remover dos salvos/);
  assert.match(saved,/Confirmar presença/);
  assert.doesNotMatch(saved,/Feira confirmada/);
  assert.match(vm.runInContext("state.savedEventDates.clear();renderEvents()",context),/Você ainda não salvou nenhum evento/);
});

test('bookmark notices report only schedule changes made after saving and open the event', async () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'reader'};
    const ts=value=>({toMillis:()=>value});
    const event={id:'saved',title:'Oficina',createdBy:'host',date:'2099-01-02',time:'15:00',location:'Biblioteca',
      revision:1,scheduleChangedAt:ts(20),previousSchedule:{revision:1,date:'2099-01-01',time:'14:00',location:'Praça'}};
    state.events=[event,{...event,id:'old',title:'Já alterado',scheduleChangedAt:ts(5)},
      {...event,id:'unsaved',title:'Não salvo'}];
    state.savedEventDates=new Map([['saved',ts(10)],['old',ts(10)]]);
    openEventDetail=id=>{state.selectedEvent=id;};
    renderNotifications()
  `,context);
  assert.match(html,/Seu evento salvo mudou · Oficina/);
  assert.match(html,/Data alterada de 01\/01\/2099 para 02\/01\/2099/);
  assert.match(html,/Horário alterado de 14:00 para 15:00/);
  assert.match(html,/Local alterado de Praça para Biblioteca/);
  assert.doesNotMatch(html,/Já alterado|Não salvo/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'saved-event-change:saved:1:20'}})", context);
  assert.equal(vm.runInContext('state.selectedEvent',context),'saved');
  assert.match(vm.runInContext("event.cancelled=true;event.revision=2;event.scheduleChangedAt=ts(30);renderNotifications()",context),/Evento salvo cancelado · Oficina/);
});

test('weekly agenda groups confirmations and flags equal start times across filters', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.eventFilter='mine';state.eventAgendaView='week';
    const date=new Date(2099,0,7,12);
    const week=eventWeek(date,0);
    const first={id:'a',title:'Oficina confirmada',date:localDateKey(week[0]),time:'09:00',location:'Biblioteca',hobby:'Arte',attendees:['reader']};
    state.events=[first,{...first,id:'b',title:'Passeio confirmado',hobby:'Fotografia'},
      {...first,id:'c',title:'Encontro cancelado',cancelled:true,time:'10:00'},
      {...first,id:'d',title:'Na outra semana',date:localDateKey(eventWeek(date,1)[0])},
      {...first,id:'e',title:'Sem confirmação',attendees:['other']}];
    state.eventHobby='Arte';
  `,context);
  const current=vm.runInContext('renderEvents(date)',context);
  assert.match(current,/segunda-feira[\s\S]*Conflito:[\s\S]*Oficina confirmada/);
  assert.match(current,/09:00[\s\S]*Biblioteca/);
  assert.equal((current.match(/Conflito:/g)||[]).length,1);
  assert.doesNotMatch(current,/Passeio confirmado|Na outra semana|Sem confirmação/);
  await vm.runInContext("onAction({dataset:{action:'event-week',value:'next'}})",context);
  assert.match(vm.runInContext('renderEvents(date)',context),/Na outra semana/);
  await vm.runInContext("onAction({dataset:{action:'event-week',value:'current'}})",context);
  assert.equal(vm.runInContext('state.eventWeekOffset',context),0);
});

test('notification settings hide optional categories and retain seat offers and confirmed cancellations', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    const ts=value=>({toMillis:()=>value});
    const event={id:'e',title:'Oficina cancelada',createdBy:'host',date:'2099-01-01',attendees:['reader'],
      cancelled:true,revision:1,scheduleChangedAt:ts(50)};
    state.events=[event,{id:'seat',title:'Passeio com vaga',date:'2099-01-01',waitlist:['reader'],offerAt:ts(now()-1000)}];
    state.savedEventDates.set('e',ts(10));
    state.notifications=[{id:'follow',type:'follow',actorId:'host',createdAt:30}];
  `,context);
  assert.match(vm.runInContext('renderNotifications()',context),/começou a seguir você/);
  const muted=vm.runInContext("state.notificationSettings={polls:false,bulletins:false,savedEvents:false,interactions:false};renderNotifications()",context);
  assert.doesNotMatch(muted,/começou a seguir você|Evento salvo cancelado/);
  assert.match(muted,/Evento confirmado cancelado · Oficina cancelada/);
  assert.match(muted,/Uma vaga está reservada para você · Passeio com vaga/);
  assert.match(vm.runInContext('renderNotificationSettings()',context),/role="switch" aria-checked="false" aria-label="Enquetes"/);
});

test('muting one community only hides its optional group notices', () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'member'};state.mutedCommunitiesLoaded=true;state.mutedCommunityIds.add('quiet');
    const ts=value=>({toMillis:()=>value});
    state.groups=[{id:'quiet',name:'Grupo silenciado',members:['member']},{id:'active',name:'Grupo ativo',members:['member']}];
    const poll={id:'poll',question:'Escolher passeio',createdAt:ts(10),endsAt:ts(now()+10000)};
    state.pollWatches.set('quiet',{polls:[poll],ballots:new Map()});
    state.pollWatches.set('active',{polls:[poll],ballots:new Map()});
    state.events=[
      {id:'urgent',title:'Encontro cancelado',groupId:'quiet',createdBy:'host',attendees:['member'],cancelled:true,revision:1,scheduleChangedAt:ts(20)},
      {id:'memo',title:'Oficina silenciada',groupId:'quiet',createdBy:'host',attendees:['member']},
      {id:'seat',title:'Passeio reservado',groupId:'quiet',date:'2099-01-01',waitlist:['member'],offerAt:ts(now()-1000)}
    ];
    state.eventBulletins.set('memo',{entries:[{id:'memo',createdAt:ts(15)}]});
    renderNotifications()
  `,context);
  assert.match(html,/Nova enquete em Grupo ativo/);
  assert.match(html,/Evento confirmado cancelado · Encontro cancelado/);
  assert.match(html,/Uma vaga está reservada para você/);
  assert.doesNotMatch(html,/Nova enquete em Grupo silenciado|Oficina silenciada/);
  assert.match(vm.runInContext("renderCommunityMute('quiet')",context),/Reativar avisos/);
  assert.match(vm.runInContext("state.mutedCommunityIds.delete('quiet');renderNotifications()",context),/Nova enquete em Grupo silenciado/);
});

test('notification settings list muted communities and can restore an entry directly', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='notification-settings';
    state.mutedCommunitiesLoaded=true;
    state.groups=[{id:'z',name:'Zoologia'},{id:'a',name:'Arte <teste>'},{id:'other',name:'Grupo ativo'}];
    state.mutedCommunityIds=new Set(['z','a','missing']);
    showToast=()=>{};
    firebase={doc:(_db,...segments)=>segments.slice(-4).join('/'),runTransaction:async(_db,callback)=>callback({
      get:async()=>({exists:()=>true}),
      delete:path=>{state.removedPreference=path;state.mutedCommunityIds.delete('missing');}
    })};
  `,context);
  const html=vm.runInContext('renderNotificationSettings()',context);
  assert.match(html,/Comunidades silenciadas[\s\S]*Arte &lt;teste&gt;[\s\S]*Zoologia/);
  assert.doesNotMatch(html,/Grupo ativo/);
  assert.match(html,/Comunidade indisponível/);
  await vm.runInContext("onAction({dataset:{action:'restore-community-notices',id:'missing'}})",context);
  assert.equal(vm.runInContext('state.removedPreference',context),'members/reader/mutedCommunities/missing');
  assert.doesNotMatch(vm.runInContext('renderNotificationSettings()',context),/Comunidade indisponível/);
});

test('unread notifications can be marked individually without opening the content', async () => {
  const context=appContext();
  context.document.querySelector=()=>null;
  vm.runInContext(`
    state.user={uid:'reader'};state.notifications=[
      {id:'first',type:'follow',actorId:'a',createdAt:10},
      {id:'second',type:'follow',actorId:'b',createdAt:20}
    ];
    state.members=[{uid:'a',name:'Ana'},{uid:'b',name:'Bruno'}];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'notifications'}})",context);
  await vm.runInContext("onAction({dataset:{action:'read-notification',id:'first:10'}})",context);
  const unread=vm.runInContext('renderNotifications()',context);
  assert.match(unread,/id="notification-filter-unread"[^>]*aria-pressed="true">Novas/);
  assert.doesNotMatch(unread,/Ana começou/);
  assert.match(unread,/Bruno começou/);
  assert.match(vm.runInContext('notificationButton()',context),/2 não lidas/);
  await vm.runInContext("onAction({dataset:{action:'notification-filter',value:'all'}})",context);
  const all=vm.runInContext('renderNotifications()',context);
  assert.match(all,/Ana começou/);
  assert.equal((all.match(/data-action="read-notification"/g)||[]).length,2);
  await vm.runInContext("onAction({dataset:{action:'read-notifications'}});state.notificationFilter='unread';",context);
  assert.match(vm.runInContext('renderNotifications()',context),/Nenhuma notificação nova/);
});

test('notification read sync merges older browser reads with the account and retries failures', async () => {
  const context=appContext();
  let persisted=JSON.stringify(['local:20']);
  context.localStorage.getItem=()=>persisted;
  context.localStorage.setItem=(_key,value)=>{persisted=value;};
  context.console={...console,error:()=>{}};
  vm.runInContext(`
    state.user={uid:'reader'};
    state.notificationReadSync={uid:'reader',pending:new Set(readPendingNotifications('reader')),flushing:false};
    let online=false;
    firebase={doc:()=>({}),runTransaction:async(_db,callback)=>{
      if(!online)throw Error('offline');
      return callback({get:async()=>({data:()=>({keys:['remote:30']})}),set:(_ref,value)=>{state.synced=value;}});
    }};
  `,context);
  await vm.runInContext('syncNotificationReads()',context);
  assert.deepEqual(JSON.parse(persisted),['local:20']);
  await vm.runInContext('online=true;syncNotificationReads()',context);
  assert.deepEqual(JSON.parse(persisted),[]);
  assert.deepEqual([...vm.runInContext('state.synced.keys',context)],['remote:30','local:20']);
  assert.deepEqual([...vm.runInContext('state.notificationReads',context)],['remote:30','local:20']);
});

test('product feedback sends the selected category to a separate administrative collection', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};state.profile={name:'Leitora'};
    FormData=class { [Symbol.iterator](){return Object.entries({category:'suggestion',message:' Uma dica para o site. '})[Symbol.iterator]();} };
    firebase={collection:(_db,...path)=>path.join('/'),serverTimestamp:()=>123,
      addDoc:async(path,data)=>{state.sentFeedback={path,data};}};
    closeModal=()=>{state.modal=null;};showToast=message=>{state.sentToast=message;};
  `,context);
  assert.match(vm.runInContext('renderProfile()',context),/data-action="send-feedback"/);
  await vm.runInContext("onAction({dataset:{action:'send-feedback'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Relatar um problema[\s\S]*Sugerir uma melhoria/);
  await handlers.submit({target:{id:'product-feedback-form'},preventDefault(){}});
  assert.match(vm.runInContext('state.sentFeedback.path',context),/^artifacts\/[^/]+\/productFeedback$/);
  assert.equal(vm.runInContext('state.sentFeedback.data.message',context),'Uma dica para o site.');
  assert.equal(vm.runInContext('state.sentFeedback.data.category',context),'suggestion');
  assert.match(vm.runInContext('state.sentToast',context),/Feedback enviado/);
});

test('the feedback panel is restricted, filters categories and changes triage status', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reviewer'};state.profile={name:'Revisora'};state.modal='product-feedback-admin';
    state.productFeedbackQueue={entries:[
      {id:'broken',category:'problem',message:'Tela <travada>',status:'new'},
      {id:'idea',category:'suggestion',message:'Proposta de melhoria',status:'new'}
    ],category:'',more:false};
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>123,
      updateDoc:async(path,data)=>{state.triage={path,data};}};
  `,context);
  assert.doesNotMatch(vm.runInContext('renderProfile()',context),/data-action="product-feedback-admin"/);
  assert.doesNotMatch(vm.runInContext('renderProductFeedbackAdmin()',context),/Proposta de melhoria/);
  vm.runInContext('state.feedbackAdmin=true',context);
  await vm.runInContext("onAction({dataset:{action:'product-feedback-category',value:'problem'}})",context);
  const panel=vm.runInContext('renderProductFeedbackAdmin()',context);
  assert.match(panel,/Tela &lt;travada&gt;/);
  assert.doesNotMatch(panel,/Proposta de melhoria/);
  await vm.runInContext("updateProductFeedbackStatus('broken','in-review')",context);
  assert.match(vm.runInContext('state.triage.path',context),/\/productFeedback\/broken$/);
  assert.equal(vm.runInContext('state.triage.data.reviewedBy',context),'reviewer');
  assert.match(vm.runInContext('renderProductFeedbackAdmin()',context),/value="in-review" selected/);
});

test('the attention queue queries pending feedback and resumes only open follow-ups', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reviewer'};state.modal='product-feedback-admin';state.feedbackAdmin=true;
    showToast=()=>{};
    resetProductFeedbackQueue();
    const pending={id:'pending',status:'resolved',resolutionChoice:'needs-help',message:'Mensagem original',resolution:'Resposta anterior'};
    const stale={...pending,id:'stale',message:'Já retomado em outra sessão'};
    firebase={
      collection:()=>null,where:(...args)=>args,limit:value=>value,
      query:(_collection,...filters)=>filters,
      getDocs:async filters=>{
        state.attentionFilters=filters;
        return {docs:[pending,stale].map(item=>({id:item.id,data:()=>item}))};
      },
      doc:(_db,...path)=>path.at(-1),serverTimestamp:()=>123,
      runTransaction:async(_db,callback)=>callback({
        get:async id=>({data:()=>id==='pending'?pending:{...stale,status:'in-review'}}),
        update:(_target,data)=>{(state.attentionWrites??=[]).push(data);}
      })
    };
  `,context);
  await vm.runInContext("onAction({dataset:{action:'product-feedback-category',value:'attention'}})",context);
  assert.equal(vm.runInContext('JSON.stringify(state.attentionFilters)',context),'[["status","==","resolved"],["resolutionChoice","==","needs-help"],40]');
  assert.match(vm.runInContext('renderModal()',context),/Mensagem original[\s\S]*Resposta anterior[\s\S]*Retomar análise/);
  await vm.runInContext("onAction({dataset:{action:'resume-feedback-review',id:'pending'}})",context);
  assert.equal(vm.runInContext('JSON.stringify(state.attentionWrites)',context),'[{"status":"in-review","reviewedAt":123,"reviewedBy":"reviewer"}]');
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Mensagem original/);
  await vm.runInContext("onAction({dataset:{action:'resume-feedback-review',id:'stale'}})",context);
  assert.equal(vm.runInContext('state.attentionWrites.length',context),1);
  assert.match(vm.runInContext('renderModal()',context),/Nenhum feedback precisa de atenção/);
});

test('the supplement queue keeps newer details unread and removes a case after review', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reviewer'};state.feedbackAdmin=true;state.modal='feedback-admin-detail';
    const entry={id:'case',message:'Envio original',hasUnreadSupplements:true,lastSupplementId:'first'};
    state.productFeedbackQueue={category:'supplements',entries:[entry]};
    state.feedbackSupplements={id:'case',modal:state.modal,entries:[{id:'first',message:'Primeiro complemento'}]};
    state.latestSupplement='second';state.readWrites=0;
    showToast=()=>{};
    firebase={doc:()=>null,runTransaction:async(_db,fn)=>fn({
      get:async()=>({data:()=>({hasUnreadSupplements:true,lastSupplementId:state.latestSupplement})}),
      update:()=>state.readWrites++
    })};
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/Marcar complementos como lidos/);
  await vm.runInContext("onAction({dataset:{action:'read-feedback-supplements'}})",context);
  assert.equal(vm.runInContext('state.readWrites',context),0);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Marcar complementos como lidos/);
  vm.runInContext("state.feedbackSupplements.entries=[{id:'second',message:'Outro complemento'}]",context);
  await vm.runInContext("onAction({dataset:{action:'read-feedback-supplements'}})",context);
  assert.equal(vm.runInContext('state.readWrites',context),1);
  await vm.runInContext("onAction({dataset:{action:'back-feedback-admin'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Nenhum complemento novo/);
});

test('the bell shows only the latest product update and marks it read when opened', async () => {
  const context=appContext();
  vm.runInContext("state.user={uid:'reader'};state.notificationFilter='unread'",context);
  const first=vm.runInContext("notificationItems().find(item=>item.type==='product-news').readKey",context);
  assert.match(vm.runInContext('renderNotifications()',context),/Termos de Uso e Política de Privacidade atualizados[\s\S]*Ver novidades/);
  await vm.runInContext(`onAction({dataset:{action:'open-notification',id:${JSON.stringify(first)}}})`,context);
  assert.equal(vm.runInContext('state.modal',context),'product-news');
  assert.equal(vm.runInContext(`state.notificationReads.has(${JSON.stringify(first)})`,context),true);
  assert.doesNotMatch(vm.runInContext('renderNotifications()',context),/Ver novidades/);
  vm.runInContext("productNews.unshift({...productNews[0],id:'mobile-update',title:'Melhorias no celular'})",context);
  const unread=vm.runInContext('renderNotifications()',context);
  assert.match(unread,/Melhorias no celular/);
  assert.doesNotMatch(unread,/Respostas da equipe aos feedbacks/);
});

test('product news shows dated public updates and links to the private feedback list', async () => {
  const context=appContext();
  vm.runInContext("state.user={uid:'reader'};state.profile={name:'Leitora'};state.myProductFeedback=[{id:'private',message:'Mensagem privada'}]",context);
  assert.match(vm.runInContext('renderProfile()',context),/Ajuda e feedback[\s\S]*data-action="product-news">Novidades/);
  await vm.runInContext("onAction({dataset:{action:'product-news'}})",context);
  const news=vm.runInContext('renderModal()',context);
  assert.match(news,/<time[^>]*datetime="2026-11-23">23 de novembro de 2026/);
  assert.match(news,/Respostas da equipe aos feedbacks/);
  assert.match(news,/href="\.\/termos\.html">Ler os Termos de Uso/);
  assert.match(news,/href="\.\/privacidade\.html">Ler a Política de Privacidade/);
  assert.match(news,/data-action="my-product-feedback">Abrir meus feedbacks/);
  assert.doesNotMatch(news,/Mensagem privada/);
  await vm.runInContext("onAction({dataset:{action:'my-product-feedback'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Mensagem privada/);
});

test('my feedback shows each state and the resolution notice opens the exact submission', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.profile={name:'Leitora'};
    state.myProductFeedback=[
      {id:'first',category:'problem',message:'Tela com erro',status:'new'},
      {id:'second',category:'suggestion',message:'Ideia em análise',status:'in-review'},
      {id:'last',category:'problem',message:'A busca agora funciona <bem>',resolution:'Ajustamos a busca <agora>.',status:'resolved',reviewedAt:{toMillis:()=>20}}
    ];
  `,context);
  assert.match(vm.runInContext('renderProfile()',context),/Meus feedbacks/);
  await vm.runInContext("onAction({dataset:{action:'my-product-feedback'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Novo[\s\S]*Em análise[\s\S]*Resolvido/);
  assert.match(vm.runInContext('renderNotifications()',context),/Seu feedback foi resolvido/);
  assert.match(vm.runInContext('renderNotifications()',context),/Ver resposta/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'feedback-resolved:last:20'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/A busca agora funciona &lt;bem&gt;/);
  assert.match(vm.runInContext('renderModal()',context),/Resposta da equipe[\s\S]*Ajustamos a busca &lt;agora&gt;/);
  assert.match(vm.runInContext('renderModal()',context),/Isso resolveu\?[\s\S]*Ainda preciso de ajuda/);
  vm.runInContext("state.myProductFeedback[2].resolutionChoice='needs-help';state.myProductFeedback[2].status='in-review'",context);
  assert.match(vm.runInContext('renderModal()',context),/Resposta do autor: Ainda preciso de ajuda/);
  assert.match(vm.runInContext('renderModal()',context),/Ajustamos a busca/);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Isso resolveu/);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Tela com erro/);
});

test('a resumed feedback notice opens the correct case and is marked read', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.notificationFilter='unread';
    state.myProductFeedback=[
      {id:'first',message:'Primeira análise',status:'in-review',reviewedAt:{toMillis:()=>10}},
      {id:'reopened',message:'Envio retomado',status:'in-review',resolutionChoice:'needs-help',reviewedAt:{toMillis:()=>20}},
      {id:'waiting',message:'Aguardando retorno',status:'resolved',resolutionChoice:'needs-help',reviewedAt:{toMillis:()=>30}}
    ];
  `,context);
  assert.equal(vm.runInContext("notificationItems().filter(item=>item.type==='feedback-resumed').map(item=>item.readKey).join(',')",context),'feedback-resumed:reopened:20');
  assert.match(vm.runInContext('renderNotifications()',context),/A equipe retomou a análise do seu feedback/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'feedback-resumed:reopened:20'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Em análise[\s\S]*Envio retomado/);
  assert.match(vm.runInContext('renderModal()',context),/Complementar feedback/);
  vm.runInContext("state.feedbackSupplements.entries=[{message:'Celular <teste>',createdAt:{toMillis:()=>20}}]",context);
  assert.match(vm.runInContext('renderModal()',context),/Celular &lt;teste&gt;/);
  vm.runInContext("state.myProductFeedback[1].status='resolved'",context);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Complementar feedback/);
  assert.match(vm.runInContext('renderModal()',context),/Celular &lt;teste&gt;/);
  assert.equal(vm.runInContext("state.notificationReads.has('feedback-resumed:reopened:20')",context),true);
  assert.doesNotMatch(vm.runInContext('renderNotifications()',context),/A equipe retomou a análise/);
});

test('event RSVP warns about a confirmed conflict and writes only after explicit confirmation', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'guest'};state.modal='event-detail';state.selectedEvent='new';
    const schedule={date:'2099-01-01',time:'10:30'};
    state.events=[
      {...schedule,id:'new',title:'Evento novo',attendees:[]},
      {...schedule,id:'old',title:'Encontro <confirmado>',time:'09:30',endTime:'11:00',attendees:['guest']},
      {...schedule,id:'cancelled',title:'Cancelado',attendees:['guest'],cancelled:true},
      {...schedule,id:'later',title:'Horário diferente',time:'11:30',attendees:['guest']},
      {...schedule,id:'full',title:'Sem vaga',capacity:1,waitlist:[],attendees:['other']}
    ];
    state.writes=[];
    showToast=()=>{};watchEventBulletins=()=>{};
    firebase={doc:(_db,...path)=>path.at(-1),arrayUnion:uid=>uid,updateDoc:async(path,data)=>state.writes.push({path,data})};
    changeEventSeat=async(id,intent)=>{state.queued={id,intent};return 'queued';};
  `,context);
  const action=(name,id)=>vm.runInContext(`onAction({dataset:{action:${JSON.stringify(name)},id:${JSON.stringify(id)}}})`,context);
  await action('rsvp','new');
  assert.equal(vm.runInContext('state.writes.length',context),0);
  const modal=vm.runInContext('renderModal()',context);
  assert.match(modal,/Conflito de horário[\s\S]*data-id="old">Encontro &lt;confirmado&gt;/);
  assert.doesNotMatch(modal,/Cancelado|Horário diferente/);
  await action('cancel-event-conflict','');
  assert.equal(vm.runInContext('state.modal',context),'event-detail');
  await action('rsvp','new');
  await action('confirm-event-conflict','new');
  assert.equal(vm.runInContext('JSON.stringify(state.writes)',context),'[{"path":"new","data":{"attendees":"guest"}}]');
  await action('rsvp','full');
  assert.equal(vm.runInContext('state.queued.intent',context),'join');
  assert.equal(vm.runInContext('state.modal',context),'event-detail');
});

test('event end times are optional and mark overlaps without including the end boundary', () => {
  const context=appContext();
  const matches=vm.runInContext(`
    state.user={uid:'guest'};
    const start={date:'2099-01-01',attendees:['guest']};
    state.events=[
      {...start,id:'during',time:'15:00'},
      {...start,id:'touching',time:'16:00'},
      {...start,id:'earlier',time:'13:00',endTime:'14:30'},
      {...start,id:'unknown-end',time:'13:30'}
    ];
    conflictingEvents({...start,id:'new',time:'14:00',endTime:'16:00'}).map(item=>item.id).join(',')
  `,context);
  assert.equal(matches,'during,earlier');
  assert.throws(()=>vm.runInContext("validateEventEndTime('14:00','13:00')",context),/depois do início/);
  assert.doesNotThrow(()=>vm.runInContext("validateEventEndTime('14:00','')",context));
});

test('the bell reminds confirmed attendees once per event and opens its details', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'guest'};
    const event={id:'tomorrow',date:tomorrow(),title:'Caminhada confirmada',time:'14:30',attendees:['guest']};
    state.events=[event,{...event,id:'cancelled',cancelled:true},{...event,id:'waiting',attendees:[],waitlist:['guest']},{...event,id:'today',date:today()}];
    state.notificationFilter='unread';
  `,context);
  assert.equal(vm.runInContext("notificationItems().filter(item=>item.type==='event-reminder').map(item=>item.readKey).join(',')",context),'event-reminder:tomorrow');
  assert.match(vm.runInContext('renderNotifications()',context),/Amanhã: Caminhada confirmada · às 14:30/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'event-reminder:tomorrow'}})",context);
  assert.equal(vm.runInContext('state.selectedEvent',context),'tomorrow');
  assert.equal(vm.runInContext("state.notificationReads.has('event-reminder:tomorrow')",context),true);
  assert.doesNotMatch(vm.runInContext("state.events[0].time='15:00';renderNotifications()",context),/Caminhada confirmada/);
  assert.equal(vm.runInContext("state.events[0].attendees=[];notificationItems().some(item=>item.type==='event-reminder')",context),false);
});

test('long reply threads can be collapsed and a notice expands the correct thread before focusing', async () => {
  const context=appContext();
  let focused=false,scrolled=false;
  context.document.getElementById=id=>id==='post-comment-third'?{
    focus:()=>{focused=true;},scrollIntoView:()=>{scrolled=true;}
  }:null;
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='comments';state.selectedPost='post';
    state.posts=[{id:'post',content:'Publicação'}];
    state.comments=[{id:'root',text:'Comentário original'},{id:'short',text:'Outro comentário'},
      {id:'first',parentId:'root',text:'Primeira resposta'},
      {id:'second',parentId:'root',text:'Segunda resposta'},
      {id:'third',parentId:'root',text:'Terceira resposta'},
      {id:'only',parentId:'short',text:'Resposta única'}];
    const docs=state.comments.map(item=>({id:item.id,data:()=>item}));
    firebase={collection:()=>null,onSnapshot:(_ref,callback)=>{callback({docs});return ()=>{};}};
  `,context);
  const markup=()=>vm.runInContext('renderModal()',context);
  assert.match(markup(),/aria-expanded="false">Ver 3 respostas/);
  assert.match(markup(),/Resposta única/);
  assert.doesNotMatch(markup(),/Terceira resposta/);
  const toggle=()=>vm.runInContext("onAction({dataset:{action:'toggle-comment-replies',id:'root'}})",context);
  await toggle();
  assert.match(markup(),/aria-expanded="true">Recolher respostas[\s\S]*Terceira resposta/);
  await toggle();
  assert.doesNotMatch(markup(),/Terceira resposta/);
  vm.runInContext("openComments('post','third')",context);
  assert.match(markup(),/Recolher respostas[\s\S]*Terceira resposta/);
  assert.equal(focused&&scrolled,true);
});

test('comment replies sit under their parent and open from the privacy-aware bell', async () => {
  const handlers={},context=appContext(handlers);
  context.FormData=function(){return [['text',' Uma resposta nova ']];};
  const focused=[];
  const discussion={scrollTop:180};
  context.document.getElementById=id=>id==='post-discussion'?discussion:id==='post-comment-parent'?
    {focus:()=>focused.push(id),scrollIntoView:()=>focused.push('scroll')}:null;
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='comments';state.selectedPost='post';
    state.posts=[{id:'post',userId:'owner',content:'Publicação'}];
    state.comments=[{id:'parent',userId:'author',userName:'Ana',text:'Comentário original'},
      {id:'later',userId:'other',text:'Outro comentário'},
      {id:'child',parentId:'parent',userId:'reader',text:'Resposta anterior'}];
    showToast=()=>{};state.writes=[];
    firebase={doc:(_db,...path)=>path.length?path.join('/'):{id:'new'},collection:()=>null,serverTimestamp:()=>123,
      writeBatch:()=>({set:(path,data)=>state.writes.push({path,data}),commit:async()=>{}})};
  `,context);
  const list=vm.runInContext('renderModal()',context);
  assert.match(list,/Comentário original[\s\S]*Resposta anterior[\s\S]*Outro comentário/);
  assert.doesNotMatch(list,/data-action="reply-to-comment" data-id="child"/);
  await vm.runInContext("onAction({dataset:{action:'reply-to-comment',id:'parent'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Respondendo a Ana/);
  assert.match(vm.runInContext('renderModal()',context),/data-action="view-replied-comment" data-id="parent"/);
  await vm.runInContext("onAction({dataset:{action:'view-replied-comment',id:'parent'}})",context);
  assert.deepEqual(focused,['post-comment-parent','scroll']);
  assert.equal(vm.runInContext('state.commentReplyId',context),'parent');
  await vm.runInContext("onAction({dataset:{action:'post-options',id:'post'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Salvar publicação[\s\S]*Compartilhar publicação/);
  discussion.scrollTop=0;
  await vm.runInContext("onAction({dataset:{action:'return-to-post'}})",context);
  assert.equal(discussion.scrollTop,180);
  await handlers.submit({target:{id:'comment-form',dataset:{draftKey:'comment:reader:post:parent'}},preventDefault(){}});
  assert.equal(vm.runInContext('state.writes[0].data.parentId',context),'parent');
  assert.match(vm.runInContext('state.writes[1].path',context),/\/author\/notifications\/comment-reply-post:new$/);
  vm.runInContext(`
    state.notifications=[{id:'notice',type:'comment-reply',actorId:'author',postId:'post',commentId:'child',createdAt:10}];
    openComments=(...args)=>{state.openedReply=args.join(':');};
  `,context);
  assert.match(vm.runInContext('renderNotifications()',context),/respondeu ao seu comentário/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'notice:10'}})",context);
  assert.equal(vm.runInContext('state.openedReply',context),'post:child');
  vm.runInContext("state.notifications=[{id:'comment',type:'comment',actorId:'author',postId:'post',commentId:'parent',createdAt:11}]",context);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'comment:11'}})",context);
  assert.equal(vm.runInContext('state.openedReply',context),'post:parent');
});

test('the comment author can edit in place without changing the conversation order', async () => {
  const handlers={},context=appContext(handlers);
  context.FormData=function(){return [['text',' Corrigido ']];};
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='comments';state.selectedPost='post';
    state.posts=[{id:'post',content:'Publicação'}];
    state.comments=[{id:'own',userId:'reader',text:'Original <texto>',createdAt:10},
      {id:'other',userId:'someone',text:'Outro comentário',createdAt:20}];
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>123,updateDoc:async(path,data)=>{state.written={path,data};}};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'comment-options',id:'other'}})",context);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/data-action="edit-comment" data-id="other"/);
  await vm.runInContext("onAction({dataset:{action:'comment-options',id:'own'}})",context);
  await vm.runInContext("onAction({dataset:{action:'edit-comment',id:'own'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Original &lt;texto&gt;[\s\S]*Outro comentário/);
  await handlers.submit({target:{id:'edit-comment-form'},preventDefault(){}});
  assert.equal(vm.runInContext('JSON.stringify(state.written.data)',context),'{"text":"Corrigido","editedAt":123}');
  assert.match(vm.runInContext('state.written.path',context),/\/posts\/post\/comments\/own$/);
  assert.equal(vm.runInContext('state.commentEditor',context),null);
  assert.match(vm.runInContext('Object.assign(state.comments[0],state.written.data);renderModal()',context),/Corrigido[\s\S]*Editado[\s\S]*Outro comentário/);
});

test('only the author can open the edit menu and the form updates just the post text', async () => {
  const handlers={},context=appContext(handlers);
  context.FormData=function(){return [['content',' Texto atualizado ']];};
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='comments';state.selectedPost='own';
    state.posts=[{id:'own',userId:'reader',content:'Texto <original>',likes:['one']},
      {id:'other',userId:'someone',content:'Outro post',likes:[]}];
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>123,updateDoc:async(path,data)=>{state.written={path,data};}};
  `,context);
  assert.match(vm.runInContext('postCard(state.posts[1])',context),/post-options/);
  await vm.runInContext("onAction({dataset:{action:'post-options',id:'other'}})",context);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Editar publicação/);
  vm.runInContext("state.modal='comments'",context);
  assert.match(vm.runInContext('renderModal()',context),/Opções da publicação/);
  await vm.runInContext("onAction({dataset:{action:'post-options',id:'own'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Editar publicação/);
  await vm.runInContext("onAction({dataset:{action:'edit-post',id:'own'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Texto &lt;original&gt;/);
  await handlers.submit({target:{id:'edit-post-form'},preventDefault(){}});
  assert.equal(vm.runInContext('JSON.stringify(state.written.data)',context),'{"content":"Texto atualizado","editedAt":123}');
  assert.match(vm.runInContext('state.written.path',context),/\/posts\/own$/);
  assert.equal(vm.runInContext('state.modal',context),'comments');
  assert.match(vm.runInContext('state.posts[0].editedAt=123;postCard(state.posts[0])',context),/Editado[\s\S]*1 curtida</);
});

test('followed posts watch only new comments, avoid duplicates and stop when unfollowed', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.posts=[{id:'post',userId:'owner',content:'Publicação'}];
    state.followedPosts.set('post',100);
    const contents=[{id:'new',userId:'owner',createdAt:120},{id:'mine',userId:'reader',createdAt:110}];
    firebase={collection:()=>null,where:(...args)=>args,orderBy:(...args)=>args,limit:value=>value,
      query:(_ref,...filters)=>filters,onSnapshot:(filters,callback)=>{
        state.filters=filters;callback({docs:contents.map(item=>({id:item.id,data:()=>item}))});
        return ()=>{state.unsubscribed=true;};
      }};
    watchFollowedPosts();
  `,context);
  assert.equal(vm.runInContext('JSON.stringify(state.filters[0])',context),'["createdAt",">",100]');
  assert.match(vm.runInContext('renderNotifications()',context),/comentou em uma publicação que você acompanha/);
  assert.equal(vm.runInContext("notificationItems().filter(item=>item.type==='followed-comment').length",context),1);
  vm.runInContext("openComments=(...args)=>{state.opened=args.join(':');}",context);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'followed-comment:post:new'}})",context);
  assert.equal(vm.runInContext('state.opened',context),'post:new');
  vm.runInContext("state.notifications=[{id:'direct',type:'comment-reply',postId:'post',commentId:'new',actorId:'owner',createdAt:121}];state.notificationFilter='unread';",context);
  assert.doesNotMatch(vm.runInContext('renderNotifications()',context),/respondeu ao seu comentário|comentou em uma publicação/);
  vm.runInContext("state.notifications=[];state.followedPosts.clear();watchFollowedPosts()",context);
  assert.equal(vm.runInContext('state.unsubscribed',context),true);
  assert.equal(vm.runInContext("notificationItems().some(item=>item.type==='followed-comment')",context),false);
});

test('the followed tab in Saved shows new comments and lets the user open or unfollow a post', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';
    state.posts=[{id:'followed',userId:'owner',content:'Texto acompanhado'},
      {id:'saved',userId:'owner',content:'Texto guardado'}];
    state.savedIds=['saved'];state.followedPosts.set('followed',100);state.followedPosts.set('missing',101);
    state.followedPostWatches.set('followed',{entries:[
      {id:'new',userId:'owner'},{id:'own',userId:'reader'},{id:'read',userId:'owner'}
    ]});
    state.notificationReads.add('followed-comment:followed:read');
    openComments=(...args)=>{state.openedFollowed=args.join(':');};
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),deleteDoc:async path=>{state.deletedFollow=path;}};
  `,context);
  assert.match(vm.runInContext('renderSaved()',context),/Texto guardado/);
  await vm.runInContext("onAction({dataset:{action:'saved-view',value:'following'}})",context);
  const followed=vm.runInContext('renderSaved()',context);
  assert.match(followed,/Publicação indisponível[\s\S]*1 comentário novo[\s\S]*Texto acompanhado[\s\S]*Abrir conversa/);
  assert.doesNotMatch(followed,/Texto guardado/);
  await vm.runInContext("onAction({dataset:{action:'open-followed-conversation',id:'followed'}})",context);
  assert.equal(vm.runInContext('state.openedFollowed',context),'followed:new');
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/comentário novo/);
  await vm.runInContext("onAction({dataset:{action:'stop-followed-post',id:'missing'}})",context);
  assert.match(vm.runInContext('state.deletedFollow',context),/\/reader\/followedPosts\/missing$/);
});

test('followed posts can filter updates and mark only that conversation read', async () => {
  const context=appContext();
  context.document.querySelector=()=>null;
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';state.savedView='following';
    state.posts=[{id:'new',content:'Publicação com atividade'},{id:'quiet',content:'Publicação tranquila'},
      {id:'other',content:'Outra publicação ativa'}];
    for(const id of ['new','quiet','other'])state.followedPosts.set(id,100);
    state.followedPostWatches.set('new',{entries:[{id:'one',userId:'owner',createdAt:110},{id:'two',userId:'owner',createdAt:120}]});
    state.followedPostWatches.set('other',{entries:[{id:'three',userId:'owner',createdAt:130}]});
  `,context);
  await vm.runInContext("onAction({dataset:{action:'followed-posts-filter',value:'unread'}})",context);
  assert.match(vm.runInContext('renderSaved()',context),/2 comentários novos/);
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/Publicação tranquila/);
  await vm.runInContext("onAction({dataset:{action:'read-followed-comments',id:'new'}})",context);
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/Publicação com atividade/);
  assert.match(vm.runInContext('renderSaved()',context),/Outra publicação ativa/);
  assert.equal(vm.runInContext("state.notificationReads.has('followed-comment:new:one')&&state.notificationReads.has('followed-comment:new:two')",context),true);
  assert.equal(vm.runInContext("state.notificationReads.has('followed-comment:other:three')",context),false);
  assert.equal(vm.runInContext("state.followedPosts.has('new')",context),true);
});

test('saved search matches text, author and community and combines with unread followed posts', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';
    state.groups=[{id:'group',name:'Fotografia Analógica'}];
    state.posts=[{id:'match',content:'Dicas de exposição',userName:'João',groupId:'group'},
      {id:'quiet',content:'Lentes antigas',userName:'João',groupId:'group'},
      {id:'other',content:'Trilha de montanha',userName:'Ana'}];
    state.savedIds=['match','other'];state.followedPosts.set('match',100);state.followedPosts.set('quiet',100);
    state.followedPostWatches.set('match',{entries:[{id:'reply',userId:'owner',createdAt:101}]});
  `,context);
  const search=value=>handlers.input({target:{id:'saved-search',value}});
  search('  JOAO   fotografia exposicao ');
  assert.match(vm.runInContext('renderSaved()',context),/Dicas de exposição/);
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/Trilha de montanha/);
  await vm.runInContext("onAction({dataset:{action:'saved-view',value:'following'}})",context);
  search('fotografia');
  assert.match(vm.runInContext('renderSaved()',context),/Lentes antigas/);
  await vm.runInContext("onAction({dataset:{action:'followed-posts-filter',value:'unread'}})",context);
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/Lentes antigas/);
  search('lentes');
  assert.match(vm.runInContext('renderSaved()',context),/Nenhuma publicação encontrada/);
  await vm.runInContext("onAction({dataset:{action:'clear-saved-search'}})",context);
  assert.match(vm.runInContext('renderSaved()',context),/Dicas de exposição/);
  assert.equal(vm.runInContext('state.followedPostsFilter',context),'unread');
});

test('saved collections filter the existing library and allow a post in multiple collections', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';
    state.savedCollections=[{id:'photo',name:'Fotografia'},{id:'weekend',name:'Fim de semana'}];
    state.posts=[{id:'p',content:'Câmera analógica'},{id:'older',content:'Salvo antigo'}];
    state.savedIds=['p','older'];state.savedMemberships.set('p',['photo']);
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),arrayUnion:id=>[id],updateDoc:async(path,data)=>{state.update={path,data};}};
  `,context);
  assert.match(vm.runInContext('renderSaved()',context),/Todos os salvos[\s\S]*Salvo antigo/);
  vm.runInContext("state.selectedSavedCollection='photo';state.savedSearch='camera'",context);
  assert.match(vm.runInContext('renderSaved()',context),/Câmera analógica/);
  assert.doesNotMatch(vm.runInContext('renderSaved()',context),/Salvo antigo/);
  await vm.runInContext("onAction({dataset:{action:'saved-post-options',id:'p'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Organizar em coleções[\s\S]*Remover dos salvos/);
  await vm.runInContext("onAction({dataset:{action:'manage-saved-collections',id:'p'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/aria-pressed="true"[^>]*>Fotografia/);
  await vm.runInContext("onAction({dataset:{action:'toggle-saved-collection',id:'weekend'}})",context);
  assert.match(vm.runInContext('state.update.path',context),/\/reader\/saved\/p$/);
  assert.equal(vm.runInContext('state.update.data.collectionIds[0]',context),'weekend');
});

test('exports contain private notes and clean links for all saved posts or just the selected collection', async () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',search:'?utm_source=test'};
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';state.savedSearch='sem correspondência';
    state.savedCollections=[{id:'recipes',name:'Receitas'}];
    state.posts=[{id:'first',userName:'João'},{id:'other',userName:'Ana'}];
    state.savedIds=['first','other','missing'];state.savedMemberships.set('first',['recipes']);
    state.savedNotes.set('first','Pôr menos açúcar');state.savedNotes.set('missing','Minha nota antiga');
    state.downloads=[];downloadFile=(file,name,type)=>state.downloads.push({file,name,type});
  `,context);
  const download=()=>vm.runInContext("onAction({dataset:{action:'export-saved-posts'}})",context);
  await download();
  const all=vm.runInContext('state.downloads[0]',context);
  assert.equal(all.name,'hobbyhub-salvos.txt');
  assert.equal(all.type,'text/plain;charset=utf-8');
  assert.match(all.file,/#post=first\nAutor: João\nNota privada:\nPôr menos açúcar/);
  assert.match(all.file,/#post=missing[\s\S]*Minha nota antiga/);
  assert.doesNotMatch(all.file,/utm_source/);
  vm.runInContext("state.selectedSavedCollection='recipes'",context);
  await download();
  const selected=vm.runInContext('state.downloads[1]',context);
  assert.equal(selected.name,'hobbyhub-colecao.txt');
  assert.match(selected.file,/^Receitas[\s\S]*Pôr menos açúcar/);
  assert.doesNotMatch(selected.file,/#post=other|#post=missing/);
});

test('saved cards keep opening content separate from removal and show saved events independently', async () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.tab='saved';state.eventsLoaded=true;
    state.posts=[{id:'p',content:'Uma foto de sábado'}];state.savedIds=['p'];
    state.events=[{id:'kept',title:'Oficina salva',date:'2099-01-01'},{id:'other',title:'Evento de fora',date:'2099-01-02'}];
    state.savedEventDates.set('kept',1);
    render=()=>{};showToast=()=>{};
    const removed=[];let opened='';
    openComments=id=>{opened=id;};
    firebase={doc:(_db,...parts)=>parts.join('/'),deleteDoc:async path=>removed.push(path),setDoc:async()=>{throw new Error('Não deve salvar novamente');}};
  `);
  assert.match(run('renderSaved()'),/data-action="comments" data-id="p"[\s\S]*Abrir publicação[\s\S]*data-action="saved-post-options" data-id="p"/);
  await run("onAction({dataset:{action:'comments',id:'p'}})");
  assert.equal(run('opened'),'p');
  await run("onAction({dataset:{action:'saved-post-options',id:'p'}})");
  run('state.savedIds=[]');
  await run("onAction({dataset:{action:'save',id:'p'}})");
  assert.match(run('removed[0]'),/\/members\/reader\/saved\/p$/);
  await run("onAction({dataset:{action:'saved-view',value:'events'}})");
  assert.match(run('renderSaved()'),/Oficina salva/);
  assert.doesNotMatch(run('renderSaved()'),/Evento de fora|Uma foto de sábado/);
});

test('a saved note is searchable inside its collections and saves only on the private record', async () => {
  const handlers={},context=appContext(handlers);
  context.window.location={hash:''};
  context.FormData=function(){return [['note',' Testar no domingo ']];};
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';
    const savedPost={id:'p',content:'Receita antiga'};
    state.posts=[savedPost];state.savedIds=['p'];
    state.savedCollections=[{id:'recipes',name:'Receitas'}];state.selectedSavedCollection='recipes';
    state.savedMemberships.set('p',['recipes']);state.savedNotes.set('p','Café <especial>');state.savedSearch='cafe';
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),updateDoc:async(path,data)=>{state.noteWrite={path,data};}};
  `,context);
  assert.match(vm.runInContext('renderSaved()',context),/Receita antiga[\s\S]*Nota privada[\s\S]*Café &lt;especial&gt;/);
  assert.doesNotMatch(vm.runInContext('postCard(savedPost)',context),/especial/);
  await vm.runInContext("onAction({dataset:{action:'edit-saved-note',id:'p'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Café &lt;especial&gt;/);
  await handlers.submit({target:{id:'saved-note-form'},preventDefault(){}});
  assert.match(vm.runInContext('state.noteWrite.path',context),/\/reader\/saved\/p$/);
  assert.equal(vm.runInContext('JSON.stringify(state.noteWrite.data)',context),'{"note":"Testar no domingo"}');
});

test('bulk saved actions add or remove only the selected collection membership', async () => {
  const context=appContext();
  context.window.location={hash:''};
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';
    state.savedCollections=[{id:'photo',name:'Fotografia'},{id:'other',name:'Outra coleção'}];
    state.posts=[{id:'p',content:'Publicação um'},{id:'q',content:'Publicação dois'}];
    state.savedIds=['p','q'];state.savedMemberships.set('p',['other']);state.savedMemberships.set('q',[]);
    showToast=()=>{};state.batches=[];
    firebase={doc:(_db,...path)=>path.at(-1),arrayUnion:id=>({add:id}),arrayRemove:id=>({remove:id}),
      writeBatch:()=>{const writes=[];return {update:(path,data)=>writes.push({path,data}),commit:async()=>{state.batches.push(writes);}}}};
  `,context);
  const action=(name,id='')=>vm.runInContext(`onAction({dataset:{action:${JSON.stringify(name)},id:${JSON.stringify(id)}}})`,context);
  await action('toggle-saved-selection');
  await action('select-saved-post','p');
  await action('select-saved-post','q');
  assert.match(vm.runInContext('renderSaved()',context),/2 selecionadas/);
  await action('choose-bulk-collection');
  assert.match(vm.runInContext('renderModal()',context),/Fotografia/);
  await action('add-selected-to-collection','photo');
  assert.equal(vm.runInContext('JSON.stringify(state.batches[0])',context),'[{"path":"p","data":{"collectionIds":{"add":"photo"}}},{"path":"q","data":{"collectionIds":{"add":"photo"}}}]');
  vm.runInContext("state.selectedSavedCollection='photo';state.savedMemberships.set('p',['photo','other']);state.savedMemberships.set('q',['photo'])",context);
  await action('toggle-saved-selection');
  await action('select-saved-post','p');
  await action('remove-selected-from-collection','photo');
  assert.equal(vm.runInContext('JSON.stringify(state.batches[1])',context),'[{"path":"p","data":{"collectionIds":{"remove":"photo"}}}]');
  assert.equal(vm.runInContext('state.savedIds.length',context),2);
});

test('renaming and deleting a collection preserve the saved posts and other collections', async () => {
  const handlers={},context=appContext(handlers);
  context.window.location={hash:''};
  context.FormData=function(){return [['name',' Fotografia nova ']];};
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';state.selectedSavedCollection='photo';
    state.savedCollections=[{id:'photo',name:'Fotografia'},{id:'weekend',name:'Fim de semana'}];
    state.posts=[{id:'p',content:'Publicação salva'}];state.savedIds=['p'];
    state.savedMemberships.set('p',['photo','weekend']);
    showToast=()=>{};state.collectionWrites=[];
    firebase={doc:(_db,...path)=>path.join('/'),
      updateDoc:async(path,data)=>state.collectionWrites.push({path,data}),
      deleteDoc:async path=>state.collectionWrites.push({path})};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'rename-saved-collection',id:'photo'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/value="Fotografia"/);
  await handlers.submit({target:{id:'rename-saved-collection-form'},preventDefault(){}});
  assert.equal(vm.runInContext('state.collectionWrites[0].data.name',context),'Fotografia nova');
  assert.equal(vm.runInContext('state.selectedSavedCollection',context),'photo');
  await vm.runInContext("onAction({dataset:{action:'delete-saved-collection',id:'photo'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/As publicações continuam em Todos os salvos/);
  assert.equal(vm.runInContext('state.collectionWrites.length',context),1);
  await vm.runInContext("onAction({dataset:{action:'confirm-delete-saved-collection',id:'photo'}})",context);
  assert.match(vm.runInContext('state.collectionWrites[1].path',context),/\/reader\/savedCollections\/photo$/);
  assert.equal(vm.runInContext('state.selectedSavedCollection',context),'');
  assert.match(vm.runInContext("state.selectedSavedCollection='weekend';renderSaved()",context),/Publicação salva/);
});

test('my comment filters combine type and community and find matches on older pages', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.groups=[{id:'photo',name:'Fotografia'},{id:'travel',name:'Viagens'}];
    state.posts=[{id:'p1',groupId:'travel'},{id:'p2',groupId:'photo'}];
    const doc=(id,postId,data)=>({id,ref:{path:postId+'/comments/'+id,parent:{parent:{id:postId,path:[...BASE,'posts',postId].join('/')}}},data:()=>({userId:'reader',...data})});
    const first=Array.from({length:30},(_,index)=>doc('recent'+index,'p1',{text:'Comentário recente'}));
    const second=[doc('old','p2',{parentId:'parent',text:'Resposta antiga na fotografia'})];
    state.pages=0;
    firebase={collectionGroup:()=>null,where:()=>0,orderBy:()=>0,limit:()=>0,startAfter:()=>0,query:()=>0,
      getDocs:async()=>({docs:state.pages++===0?first:second})};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'my-comment-activity'}})",context);
  assert.equal(vm.runInContext('state.pages',context),1);
  await vm.runInContext("filterMyComments('replies','photo')",context);
  assert.equal(vm.runInContext('state.pages',context),2);
  assert.match(vm.runInContext('renderModal()',context),/value="photo" selected>Fotografia[\s\S]*Resposta antiga na fotografia/);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Comentário recente/);
  await vm.runInContext("filterMyComments('comments','photo')",context);
  assert.match(vm.runInContext('renderModal()',context),/Nenhum comentário com esses filtros/);
});

test('my comments queries only the signed-in author and opens the exact reply', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.profile={name:'Leitora'};state.posts=[{id:'post',userName:'Outra pessoa'}];
    const parent={id:'post',path:[...BASE,'posts','post'].join('/')};
    const item={id:'item',ref:{parent:{parent},path:parent.path+'/comments/item'},
      data:()=>({userId:'reader',text:'Minha resposta <teste>',parentId:'root',createdAt:20})};
    firebase={collectionGroup:()=>null,where:(...args)=>args,orderBy:(...args)=>args,limit:size=>size,
      query:(_ref,...parts)=>{state.activityQuery=parts;return parts;},getDocs:async()=>({docs:[item]})};
    openComments=(...args)=>{state.openedActivity=args.join(':');};
  `,context);
  assert.match(vm.runInContext('renderProfile()',context),/Meus comentários/);
  await vm.runInContext("onAction({dataset:{action:'my-comment-activity'}})",context);
  assert.equal(vm.runInContext('JSON.stringify(state.activityQuery)',context),'[["userId","==","reader"],["createdAt","desc"],30]');
  assert.match(vm.runInContext('renderModal()',context),/Minha resposta &lt;teste&gt;[\s\S]*Outra pessoa/);
  await vm.runInContext("onAction({dataset:{action:'open-my-comment',id:state.myCommentActivity.entries[0].key}})",context);
  assert.equal(vm.runInContext('state.openedActivity',context),'post:item');
});

test('a copied comment link waits for login and opens the exact reply', async () => {
  const context=appContext();
  const copied=[];
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',search:'?utm_source=test',hash:'#comment=post:reply'};
  context.navigator.clipboard={writeText:async url=>copied.push(url)};
  vm.runInContext(`
    state.posts=[{id:'post'}];state.comments=[{id:'reply'}];
    showToast=()=>{};
    openComments=(...args)=>{state.linkedComment=args.join(':');};
    openLinkedContent();
  `,context);
  assert.equal(vm.runInContext('state.linkedComment',context),undefined);
  vm.runInContext("state.user={uid:'reader'};openLinkedContent()",context);
  assert.equal(vm.runInContext('state.linkedComment',context),'post:reply');
  vm.runInContext("state.modal='comments';state.selectedPost='post'",context);
  await vm.runInContext("onAction({dataset:{action:'copy-comment-link',id:'reply'}})",context);
  assert.deepEqual(copied,['https://example.test/HobbyHub/#comment=post:reply']);
});

test('saved comment search matches its text, author and community without accents', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.tab='saved';state.savedView='comments';
    state.groups=[{id:'coffee',name:'Café artesanal'}];
    state.posts=[{id:'post',groupId:'coffee'},{id:'other'}];
    state.savedComments.set('post:a',{postId:'post',commentId:'a'});
    state.savedComments.set('other:b',{postId:'other',commentId:'b'});
    state.savedCommentWatches.set('post:a',{comment:{text:'Moagem média',userName:'João'}});
    state.savedCommentWatches.set('other:b',{comment:{text:'Outra dica',userName:'Ana'}});
  `,context);
  handlers.input({target:{id:'saved-search',value:'CAFE joao media'}});
  const render=()=>vm.runInContext('renderSaved()',context);
  assert.match(render(),/Moagem média[\s\S]*Abrir comentário/);
  assert.doesNotMatch(render(),/Outra dica/);
  handlers.input({target:{id:'saved-search',value:'sem correspondência'}});
  assert.match(render(),/Nenhum comentário encontrado/);
  await vm.runInContext("onAction({dataset:{action:'clear-saved-search'}})",context);
  assert.match(render(),/Outra dica/);
});

test('saved comments can be kept privately and opened at their original position', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='saved';state.selectedPost='post';state.modal='comments';
    state.posts=[{id:'post',content:'Publicação'}];state.comments=[{id:'reply',parentId:'parent',userId:'another',userName:'Ana',text:'Dica de café'}];
    showToast=()=>{};
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>99,
      setDoc:async(path,data)=>{state.savedWrite={path,data};},deleteDoc:async path=>{state.removed=path;}};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'comment-options',id:'reply'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Salvar comentário/);
  await vm.runInContext("onAction({dataset:{action:'toggle-saved-comment',id:'reply'}})",context);
  assert.match(vm.runInContext('state.savedWrite.path',context),/\/reader\/savedComments\/post:reply$/);
  vm.runInContext("state.savedView='comments';state.savedComments.set('post:reply',state.savedWrite.data);state.savedCommentWatches.set('post:reply',{comment:state.comments[0]});openComments=(...args)=>{state.opened=args.join(':');}",context);
  assert.match(vm.runInContext('renderSaved()',context),/Ana[\s\S]*Dica de café[\s\S]*Abrir comentário/);
  await vm.runInContext("onAction({dataset:{action:'open-saved-comment',id:'post:reply'}})",context);
  assert.equal(vm.runInContext('state.opened',context),'post:reply');
  await vm.runInContext("onAction({dataset:{action:'remove-saved-comment',id:'post:reply'}})",context);
  assert.match(vm.runInContext('state.removed',context),/savedComments\/post:reply$/);
});

test('post drafts are scoped by account and destination and require a choice on reopening', async () => {
  const context=appContext(),stored=new Map();
  context.window.location={hash:''};
  context.localStorage={
    getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)
  };
  await vm.runInContext("state.user={uid:'reader'};state.profile={name:'Leitora'};onAction({dataset:{action:'compose'}})",context);
  const feed=vm.runInContext('postDraftKey()',context);
  vm.runInContext(`savePostDraft({dataset:{draftKey:postDraftKey()},elements:{content:{value:'Texto <privado>'},hobby:{value:'Arte'},format:{value:'highlight'}}});closeModal();`,context);
  await vm.runInContext("onAction({dataset:{action:'compose'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Continuar escrevendo[\s\S]*Descartar rascunho/);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Texto privado|id="post-form"/);
  await vm.runInContext("onAction({dataset:{action:'continue-post-draft'}})",context);
  assert.equal(vm.runInContext('state.drafts.get(postDraftKey()).content',context),'Texto <privado>');
  assert.equal(vm.runInContext('state.drafts.get(postDraftKey()).format',context),'highlight');
  assert.equal(vm.runInContext("state.composingGroup='group';readPostDraft(postDraftKey())",context),null);
  assert.equal(vm.runInContext("state.user={uid:'other'};state.composingGroup=null;readPostDraft(postDraftKey())",context),null);
  await vm.runInContext("state.user={uid:'reader'};onAction({dataset:{action:'compose'}})",context);
  await vm.runInContext("onAction({dataset:{action:'discard-post-draft'}})",context);
  assert.equal(stored.has(feed),false);
  assert.match(vm.runInContext('renderModal()',context),/id="post-form"/);
});

test('media preview loads on request, clears on edits and reports unavailable media', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    const preview={innerHTML:'',replaceChildren(){this.innerHTML='';}};
    const status={textContent:''};
    const form={elements:{photoUrl:{value:''},videoUrl:{value:''},photoDescription:{value:'Lua "cheia" <brilhante>'},videoDescription:{value:'Como observar a Lua'}},
      querySelector:selector=>selector==='[data-media-preview]'?preview:status};
    const button={dataset:{action:'preview-shared-media'},form};
  `,context);
  const action=()=>vm.runInContext('onAction(button)',context);
  await action();
  assert.match(vm.runInContext('status.textContent',context),/Adicione o link/);
  vm.runInContext("form.elements.photoUrl.value='http://example.test/photo.jpg'",context);
  await action();
  assert.match(vm.runInContext('status.textContent',context),/HTTPS/);
  vm.runInContext(`
    form.elements.photoUrl.value='https://example.test/photo.jpg';
    form.elements.videoUrl.value='https://example.test/video.mp4';
  `,context);
  await action();
  const html=vm.runInContext('preview.innerHTML',context);
  assert.match(html,/<img[^>]*loading="eager"/);
  assert.match(html,/<video[^>]*preload="metadata"/);
  assert.match(html,/alt="Lua &quot;cheia&quot; &lt;brilhante&gt;"/);
  assert.match(html,/Resumo do vídeo: Como observar a Lua/);
  handlers.input({target:{name:'photoDescription',matches:()=>false,form:vm.runInContext('form',context)}});
  assert.equal(vm.runInContext('preview.innerHTML',context),'');
  assert.equal(vm.runInContext('status.textContent',context),'');
  const notice={hidden:true};
  let removed=false;
  handlers.error({target:{matches:()=>true,tagName:'IMG',nextElementSibling:notice,remove(){removed=true;}}});
  assert.equal(notice.hidden,false);
  assert.match(notice.textContent,/A foto não carregou/);
  assert.equal(removed,true);
});

test('video captions require a video and load a bounded WebVTT file without credentials', async () => {
  const context=appContext();
  const render=fields=>vm.runInContext(`renderSharedMedia(${JSON.stringify(fields)},'na publicação',true)`,context);
  const videoUrl='https://example.test/video.mp4',captionsUrl='https://example.test/legendas.vtt';
  assert.match(render({videoUrl,captionsUrl}),/data-action="load-video-captions"[^>]*>Testar legendas/);
  assert.doesNotMatch(render({videoUrl,captionsUrl:'http://example.test/legendas.vtt'}),/load-video-captions/);
  assert.equal(vm.runInContext(`readSharedMediaFields(name=>({captionsUrl:${JSON.stringify(captionsUrl)}}[name]||'')).captionsUrl`,context),'');
  const vtt='WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nUma demonstração\n';
  let body=vtt;
  context.TextDecoder=TextDecoder;
  context.AbortSignal=AbortSignal;
  context.fetch=async (url,options)=>{
    assert.equal(url,captionsUrl);
    assert.equal(options.mode,'cors');
    assert.equal(options.credentials,'omit');
    return new Response(body);
  };
  const load=()=>vm.runInContext(`readVideoCaptions(${JSON.stringify(captionsUrl)})`,context);
  assert.equal(await load(),vtt);
  body='<html>Arquivo indisponível</html>';
  await assert.rejects(load(),/Arquivo de legendas inválido/);
  body='WEBVTT\n'+ 'x'.repeat(256*1024);
  await assert.rejects(load(),/muito grande/);
});

test('following a weekly question uses the saved following record and survives rotation', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='all-weekly-questions';
    const group={id:'art',name:'Arte',members:['reader'],weeklyQuestionPostId:'p'};
    state.groups=[group];state.posts=[{id:'p',groupId:'art',content:'Pergunta de arte',likes:[]}];
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>123,setDoc:async (path,data)=>writes.push([path,data])};
    render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/Acompanhar conversa/);
  await vm.runInContext("onAction({dataset:{action:'toggle-followed-weekly-question',id:'p'}})",context);
  assert.match(vm.runInContext('writes[0][0]',context),/members\/reader\/followedPosts\/p$/);
  vm.runInContext("state.followedPosts.set('p',123)",context);
  assert.match(vm.runInContext('renderModal()',context),/Parar de acompanhar/);
  vm.runInContext("group.weeklyQuestionPostId='';state.savedView='following'",context);
  assert.match(vm.runInContext('renderSaved()',context),/Pergunta de arte/);
});

test('weekly unanswered filter updates after the member replies and reopens the list', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.groups=['art','books'].map(id=>({id,name:id,members:['reader'],weeklyQuestionPostId:id+'-post'}));
    state.posts=state.groups.map(group=>({id:group.weeklyQuestionPostId,groupId:group.id}));
    const answered=new Set(['books-post']);
    firebase={collection:(_db,...path)=>path,query:path=>path.at(-2),where:()=>{},limit:()=>{},
      getDocsFromServer:async id=>({empty:!answered.has(id)})};
    render=()=>{};
  `,context);
  const action=(name,value)=>vm.runInContext(`onAction({dataset:${JSON.stringify({action:name,value})}})`,context);
  const list=()=>vm.runInContext('renderModal()',context);
  await action('open-all-weekly-questions');
  await action('set-weekly-answer-filter','answered');
  assert.match(list(),/data-id="books-post"/);
  assert.doesNotMatch(list(),/data-id="art-post"/);
  await action('set-weekly-answer-filter','unanswered');
  assert.match(list(),/data-id="art-post"/);
  assert.doesNotMatch(list(),/data-id="books-post"/);
  vm.runInContext("answered.add('art-post');state.modal='comments'",context);
  await action('open-all-weekly-questions');
  assert.match(list(),/Nenhuma pergunta por responder/);
  await action('set-weekly-answer-filter','answered');
  assert.match(list(),/data-id="art-post"/);
  assert.match(list(),/data-id="books-post"/);
  await action('set-weekly-answer-filter','all');
  assert.match(list(),/data-id="art-post"/);
});

test('home weekly questions prioritize pinned groups and link to the same conversations', async () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'reader'};
    state.groups=['normal','favorite','second','fourth','outside'].map(id=>({id,name:id,weeklyQuestionPostId:id+'-post',members:id==='outside'?[]:['reader']}));
    state.posts=state.groups.map((group,i)=>({id:group.weeklyQuestionPostId,groupId:group.id,content:'Pergunta '+group.id,createdAt:i+1}));
    state.pinnedGroupIds.add('favorite');
    renderGroupNews(true);
  `,context);
  const questions=html.match(/aria-label="Perguntas da semana"[\s\S]*?<\/section>/)?.[0]||'';
  assert.match(questions,/data-id="favorite-post"[\s\S]*data-id="fourth-post"[\s\S]*data-id="second-post"/);
  assert.doesNotMatch(questions,/normal-post|outside-post/);
  assert.match(questions,/data-action="open-all-weekly-questions"/);
  vm.runInContext('render=()=>{}',context);
  await vm.runInContext("onAction({dataset:{action:'open-all-weekly-questions'}})",context);
  const all=vm.runInContext('renderModal()',context);
  assert.match(all,/data-id="favorite-post"[\s\S]*data-id="fourth-post"[\s\S]*data-id="second-post"[\s\S]*data-id="normal-post"/);
  assert.doesNotMatch(all,/outside-post/);
});

test('weekly question notices show only the current question for joined unmuted groups', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    const group={id:'art',name:'Arte',members:['reader'],weeklyQuestionPostId:'old',weeklyQuestionChangedAt:{toMillis:()=>20}};
    state.groups=[group,{id:'other',name:'Outro',members:[],weeklyQuestionPostId:'outside'}];
    state.posts=[{id:'old',groupId:'art',createdAt:10},{id:'new',groupId:'art',createdAt:11},{id:'outside',groupId:'other',createdAt:12}];
    openComments=id=>{state.selectedPost=id;};
  `,context);
  const notices=()=>vm.runInContext("notificationItems().filter(item=>item.type==='weekly-question')",context);
  assert.equal(notices().length,1);
  assert.match(vm.runInContext('renderNotifications()',context),/Nova pergunta da semana em Arte/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'weekly-question:art:old:20'}})",context);
  assert.equal(vm.runInContext('state.selectedPost',context),'old');
  vm.runInContext("group.weeklyQuestionPostId='new';group.weeklyQuestionChangedAt={toMillis:()=>30}",context);
  assert.equal(notices()[0].readKey,'weekly-question:art:new:30');
  vm.runInContext("state.mutedCommunityIds.add('art')",context);
  assert.equal(notices().length,0);
});

test('sharing a weekly question opens the same publication after sign-in', async () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  const shared=[],copied=[];
  const url='https://example.test/HobbyHub/#post=question';
  context.navigator.share=async data=>shared.push(data);
  context.navigator.clipboard={writeText:async value=>copied.push(value)};
  context.window.location=new URL('https://example.test/HobbyHub/?utm_source=test');
  run(`
    state.user={uid:'reader'};state.selectedGroup='art';state.modal='group-detail';
    state.groups=[{id:'art',name:'Arte',members:['reader'],weeklyQuestionPostId:'question'}];
    state.posts=[{id:'question',groupId:'art',userId:'host',content:'Qual foto marcou a sua semana?'}];
    openComments=id=>{state.linkedPost=id;};showToast=()=>{};
  `);
  assert.match(run('renderModal()'),/data-action="share-weekly-question" data-id="question"[^>]*>[\s\S]*Compartilhar pergunta/);
  const share=()=>run("onAction({dataset:{action:'share-weekly-question',id:'question'}})");
  await share();
  assert.equal(shared[0].url,url);
  assert.equal(shared[0].text,undefined);
  context.navigator.share=async()=>{throw new Error('Compartilhamento indisponível');};
  await share();
  assert.deepEqual(copied,[url]);
  run("state.groups[0].weeklyQuestionPostId='new'");
  await share();
  assert.deepEqual(copied,[url]);
  context.window.location=new URL(url);
  run("state.user=null;state.modal=null;openLinkedContent()");
  assert.equal(run('state.linkedPost'),undefined);
  run("state.user={uid:'reader'};openLinkedContent()");
  assert.equal(run('state.linkedPost'),'question');
  run("state.linkedPost=null;state.modal='notifications';openLinkedContent({type:'hashchange'})");
  assert.equal(run('state.linkedPost'),'question');
});

test('a group can replace its weekly question without removing earlier conversations', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};state.selectedGroup='art';state.modal='group-detail';
    const group={id:'art',name:'Arte',hobby:'Arte',createdBy:'owner',members:['owner'],weeklyQuestionPostId:'earlier'};
    state.groups=[group];state.posts=[
      {id:'new',groupId:'art',content:'Qual projeto você está fazendo?',likes:[]},
      {id:'earlier',groupId:'art',content:'Qual técnica você prefere?',likes:[]}
    ];
    const archived=[];
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=>null,runTransaction:async (_db,work)=>work({
      get:async()=>({data:()=>group}),set:(path,entry)=>archived.push([path,entry]),update:(_,change)=>Object.assign(group,change)
    })};
    render=()=>{};showToast=()=>{};
  `,context);
  const render=()=>vm.runInContext('renderModal()',context);
  assert.match(render(),/aria-label="Pergunta da semana"[\s\S]*data-action="comments" data-id="earlier"/);
  await vm.runInContext("onAction({dataset:{action:'set-weekly-question',id:'new'}})",context);
  const html=render();
  assert.match(html,/aria-label="Pergunta da semana"[\s\S]*data-action="comments" data-id="new"/);
  assert.match(html,/Conversas do grupo[\s\S]*Qual técnica você prefere/);
  assert.match(vm.runInContext('archived[0][0]',context),/weeklyQuestionHistory\/earlier$/);
  vm.runInContext("state.weeklyQuestionHistory={groupId:'art',entries:[{postId:'earlier',highlightedAt:{toMillis:()=>1609502400000}},{postId:'new'}]}",context);
  const history=vm.runInContext('renderWeeklyQuestionHistory()',context);
  assert.match(history,/Qual técnica você prefere[\s\S]*Destacada em[\s\S]*data-id="earlier"/);
  assert.doesNotMatch(history,/Qual projeto você está fazendo/);
  vm.runInContext("state.user={uid:'member'};group.members.push('member')",context);
  assert.doesNotMatch(render(),/set-weekly-question|clear-weekly-question/);
});

test('group welcome notices combine reactions and link to the original presentation', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.blockedIds=['hidden'];
    const post={id:'intro',groupId:'art',groupIntroduction:true,userId:'reader',createdAt:10,welcomesChangedAt:{toMillis:()=>20},
      welcomedBy:['first','second','hidden']};
    state.posts=[post,{...post,id:'other',userId:'other'}];
    openComments=id=>{state.selectedPost=id;};
  `,context);
  const summary=()=>vm.runInContext("notificationItems().filter(item=>item.type==='group-welcome')",context);
  assert.equal(summary().length,1);
  assert.equal(summary()[0].count,2);
  assert.match(vm.runInContext('renderNotifications()',context),/2 pessoas deram boas-vindas à sua apresentação/);
  await vm.runInContext("onAction({dataset:{action:'open-notification',id:'group-welcome:intro:20'}})",context);
  assert.equal(vm.runInContext('state.selectedPost',context),'intro');
  assert.equal(vm.runInContext("state.notificationReads.has('group-welcome:intro:20')",context),true);
  vm.runInContext("post.welcomesChangedAt={toMillis:()=>30};post.welcomedBy.push('third')",context);
  assert.equal(summary()[0].readKey,'group-welcome:intro:30');
  vm.runInContext("state.notificationSettings.interactions=false",context);
  assert.equal(summary().length,0);
});

test('group welcome toggles only for another member’s introduction', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    const post={id:'intro',groupId:'art',groupIntroduction:true,userId:'author'};
    state.posts=[post];const group={id:'art',members:['reader','author']};state.groups=[group];
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),arrayUnion:id=>['add',id],arrayRemove:id=>['remove',id],serverTimestamp:()=>null,
      updateDoc:async(path,change)=>writes.push([path,change.welcomedBy])};
    render=()=>{};
  `,context);
  const controls=()=>vm.runInContext('groupWelcomeControls(post)',context);
  const toggle=()=>vm.runInContext("onAction({dataset:{action:'toggle-group-welcome',id:'intro'}})",context);
  assert.match(controls(),/aria-pressed="false"[^>]*>Dar boas-vindas/);
  await toggle();
  vm.runInContext("post.welcomedBy=['reader']",context);
  assert.match(controls(),/aria-pressed="true"[^>]*>Desfazer boas-vindas/);
  assert.match(controls(),/1 pessoa deu boas-vindas/);
  await toggle();
  vm.runInContext("state.user={uid:'author'}",context);
  assert.doesNotMatch(controls(),/toggle-group-welcome/);
  await toggle();
  assert.equal(vm.runInContext("JSON.stringify(writes.map(write=>write[1]))",context),'[["add","reader"],["remove","reader"]]');
  handlers.toggle({target:{dataset:{groupIntroductions:'art'},isConnected:true,open:true}});
  assert.equal(vm.runInContext('state.openGroupIntroductions',context),'art');
});

test('group introduction posts appear in both presentations and the conversation list', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.selectedGroup='art';state.modal='group-detail';
    state.groups=[{id:'art',name:'Arte',hobby:'Arte',members:['reader']}];
    state.posts=[
      {id:'intro',groupId:'art',content:'Gosto de aquarela',groupIntroduction:true,likes:[]},
      {id:'normal',groupId:'art',content:'Próxima oficina',likes:[]},
      {id:'outside',groupId:'other',content:'Apresentação externa',groupIntroduction:true,likes:[]}
    ];
  `,context);
  const html=vm.runInContext('renderModal()',context);
  const section=html.match(/<details[\s\S]*?<\/details>/)?.[0]||'';
  assert.match(section,/Apresentações \(1\)[\s\S]*Gosto de aquarela[\s\S]*data-id="intro"/);
  assert.doesNotMatch(section,/Próxima oficina|Apresentação externa/);
  assert.match(html,/Conversas do grupo[\s\S]*Apresentação[\s\S]*Gosto de aquarela/);
});

test('private chat puts conversation tools and per-message actions behind accessible controls', async () => {
  const handlers={};
  const context=appContext(handlers);
  const options={hidden:false};
  let expanded;
  context.document.getElementById=id=>id==='mobile-chat-options'?options:
    id==='chat-options-toggle'?{setAttribute:(_name,value)=>{expanded=value;}}:null;
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='direct';state.chatTarget={uid:'peer',name:'Pessoa'};
    state.directMessages=[{id:'one',senderId:'peer',text:'Uma mensagem'},{id:'two',senderId:'reader',text:'Outra mensagem'}];
    state.directSavedIds=new Set();render=()=>{};
  `,context);
  const panel=()=>vm.runInContext('renderMessages()',context);
  assert.match(panel(),/id="mobile-chat-options"[\s\S]*Buscar na conversa[\s\S]*Mensagens salvas/);
  assert.match(panel(),/id="mobile-chat-options"[^>]*\bhidden\b/);
  await vm.runInContext("onAction({dataset:{action:'toggle-mobile-chat-options'}})",context);
  assert.match(panel(),/id="chat-options-toggle"[^>]*aria-expanded="true"/);
  assert.match(panel(),/class="chat-options is-open"/);
  await handlers.click({target:{closest:()=>null,matches:()=>false}});
  assert.equal(options.hidden,true);
  assert.equal(expanded,'false');
  assert.match(panel(),/id="mobile-chat-options"[^>]*\bhidden\b/);
  assert.match(panel(),/data-action="toggle-direct-message-menu" data-id="one"[^>]*aria-expanded="false"/);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-message-menu',id:'one'}})",context);
  assert.match(panel(),/data-id="one" aria-label="Opções da mensagem" aria-expanded="true"[\s\S]*direct-message-actions is-open[\s\S]*Copiar/);
  await vm.runInContext("onAction({dataset:{action:'toggle-direct-message-menu',id:'two'}})",context);
  assert.match(panel(),/data-id="one" aria-label="Opções da mensagem" aria-expanded="false"/);
  assert.match(panel(),/data-id="two" aria-label="Opções da mensagem" aria-expanded="true"/);
  assert.match(panel(),/aria-label="Enviar mensagem"/);
});

test('community chat menus copy from the active channel and only offer reports for other people', async () => {
  const context=appContext();
  const copied=[];
  context.navigator.clipboard={writeText:async text=>copied.push(text)};
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='global';state.mobileChatOpen=true;
    state.messages=[
      {id:'shared',scope:'global',senderId:'peer',text:'Mensagem global'},
      {id:'own',scope:'global',senderId:'reader',text:'Minha mensagem'},
      {id:'shared',senderId:'reader',text:'Mensagem local',location:'Local'}
    ];
    state.profile={location:'Local'};render=()=>{};showToast=()=>{};
  `,context);
  const panel=()=>vm.runInContext('renderMessages()',context);
  const act=action=>vm.runInContext(`onAction({dataset:{action:'${action}',id:'shared'}})`,context);
  assert.match(panel(),/data-id="shared" aria-label="Opções da mensagem" aria-expanded="false"/);
  assert.match(panel(),/data-type="communityMessage" data-id="shared"/);
  assert.doesNotMatch(panel(),/data-type="communityMessage" data-id="own"|data-action="reply-direct-message"/);
  await act('toggle-direct-message-menu');
  assert.match(panel(),/data-id="shared" aria-label="Opções da mensagem" aria-expanded="true"/);
  await act('copy-direct-message');
  vm.runInContext("state.chatMode='community'",context);
  assert.match(panel(),/data-id="shared" aria-label="Opções da mensagem" aria-expanded="false"/);
  assert.doesNotMatch(panel(),/data-type="communityMessage"/);
  assert.match(panel(),/aria-label="Enviar mensagem"/);
  await act('copy-direct-message');
  assert.deepEqual(copied,['Mensagem global','Mensagem local']);
});

test('community chat resumes at new messages and remembers reading separately by account and city', async () => {
  const context=appContext(),positions=new Map();
  context.localStorage={getItem:key=>positions.get(key)||null,setItem:(key,value)=>positions.set(key,value)};
  context.document.visibilityState='visible';
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='global';
    state.profile={location:'São Paulo'};
    state.messages=[
      {id:'a',scope:'global',senderId:'peer',createdAt:10,text:'Já lida'},
      {id:'b',scope:'global',senderId:'reader',createdAt:10,text:'Minha própria mensagem'},
      {id:'c',scope:'global',senderId:'peer',createdAt:10,text:'Mensagem nova'},
      {id:'local',senderId:'peer',createdAt:12,text:'Mensagem local',location:'São Paulo'}
    ];
  `,context);
  const run=code=>vm.runInContext(code,context);
  const globalKey=run('communityReadingKey()');
  const marker={getBoundingClientRect:()=>({top:130})};
  const row={dataset:{communityMessage:'a',communityTime:'10'},getBoundingClientRect:()=>({bottom:45})};
  const later={dataset:{communityMessage:'c',communityTime:'10'},getBoundingClientRect:()=>({bottom:180})};
  const log={dataset:{communityReading:globalKey},clientHeight:100,scrollHeight:200,scrollTop:0,
    getBoundingClientRect:()=>({top:10,bottom:110}),querySelector:()=>marker,
    querySelectorAll:()=>[row,later],addEventListener:()=>{}};
  context.log=log;
  run('rememberCommunityReading(log)');
  assert.deepEqual(JSON.parse(positions.get(globalKey)),{id:'a',time:10});
  assert.match(run('renderMessages()'),/Novas mensagens<\/div><div id="community-message-c"/);
  run('restoreChatScroll(null,log,0,false)');
  assert.equal(log.scrollTop,120);
  context.document.getElementById=id=>id==='chat-log'?log:null;
  later.getBoundingClientRect=()=>({bottom:100});
  await run("onAction({dataset:{action:'latest-community-messages'}})");
  assert.equal(log.scrollTop,200);
  assert.deepEqual(JSON.parse(positions.get(globalKey)),{id:'c',time:10});
  context.document.getElementById=()=>null;
  assert.doesNotMatch(run('renderMessages()'),/id="community-new-messages"/);
  run("state.chatMode='community'");
  const localKey=run('communityReadingKey()');
  assert.notEqual(localKey,globalKey);
  assert.match(run('renderMessages()'),/Mensagem local/);
  assert.doesNotMatch(run('renderMessages()'),/id="community-new-messages"/);
  run("state.profile.location='Recife'");
  assert.notEqual(run('communityReadingKey()'),localKey);
  run("state.chatMode='global';state.user={uid:'other'}");
  assert.notEqual(run('communityReadingKey()'),globalKey);
});

test('community unread indicators follow each channel and clear after the last new message is read', () => {
  const context=appContext(),positions=new Map();
  context.localStorage={getItem:key=>positions.get(key)||null,setItem:(key,value)=>positions.set(key,value)};
  context.document.visibilityState='visible';
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.chatMode='direct';state.profile={location:'Recife'};
    state.messages=[
      {id:'g1',scope:'global',senderId:'peer',createdAt:20,text:'Notícia global'},
      {id:'g2',scope:'global',senderId:'reader',createdAt:30,text:'Minha resposta'},
      {id:'l1',senderId:'peer',createdAt:20,text:'Notícia local',location:'Recife'},
      {id:'elsewhere',senderId:'peer',createdAt:40,text:'Outra cidade',location:'Olinda'}
    ];
  `);
  const globalKey=run("communityReadingKey('global')");
  const localKey=run("communityReadingKey('community')");
  const panel=()=>run('renderMessages()');
  const hidden=mode=>new RegExp('id="community-unread-'+mode+'"[^>]* hidden');
  assert.match(panel(),hidden('global'));
  positions.set(globalKey,JSON.stringify({id:'old',time:10}));
  positions.set(localKey,JSON.stringify({id:'l1',time:20}));
  assert.doesNotMatch(panel(),hidden('global'));
  assert.match(panel(),hidden('community'));
  positions.set(localKey,JSON.stringify({id:'old',time:10}));
  assert.doesNotMatch(panel(),hidden('community'));

  const indicators={'community-unread-global':{hidden:false},'community-unread-community':{hidden:false}};
  context.document.getElementById=id=>indicators[id]||null;
  const row={dataset:{communityMessage:'g1',communityTime:'20'},getBoundingClientRect:()=>({bottom:45})};
  context.log={dataset:{communityReading:globalKey},clientHeight:100,
    getBoundingClientRect:()=>({top:0,bottom:100}),querySelectorAll:()=>[row]};
  run("state.chatMode='global';rememberCommunityReading(log)");
  assert.equal(indicators['community-unread-global'].hidden,true);
  assert.equal(indicators['community-unread-community'].hidden,false);
  assert.match(panel(),hidden('global'));
  assert.doesNotMatch(panel(),hidden('community'));
});

test('community replies send a reference and jump to older originals in their own channel', async () => {
  const handlers={},context=appContext(handlers),writes=[],focused=[];
  context.FormData=function(){return [['message','Minha resposta']];};
  context.writes=writes;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.chatMode='community';state.profile={location:'Recife'};
    state.messages=[
      {id:'original',senderId:'peer',senderName:'Ana',location:'Recife',text:'Mensagem de <Ana>',createdAt:1},
      ...Array.from({length:151},(_,i)=>({id:'past-'+i,senderId:'peer',location:'Recife',text:'Conversa',createdAt:i+2})),
      {id:'outside',scope:'global',senderId:'peer',text:'Outro canal',createdAt:200},
      {id:'answer',senderId:'peer',location:'Recife',text:'Uma resposta',replyTo:'original',createdAt:201},
      {id:'wrong',senderId:'peer',location:'Recife',text:'Outra resposta',replyTo:'outside',createdAt:202}
    ];
    db={};firebase={collection:()=> 'messages',addDoc:async(_target,payload)=>writes.push(payload)};
    render=()=>{};showToast=()=>{};
  `);
  const form={id:'message-form',dataset:{draftKey:'message-form:reader:community'},elements:{message:{value:'Minha resposta'}}};
  const panel=()=>run('renderMessages()');
  context.document.getElementById=id=>{
    if(id==='message-form')return form;
    if(id==='community-message-original'&&panel().includes('id="community-message-original"')){
      return {focus:()=>focused.push('original'),scrollIntoView:()=>focused.push('scroll')};
    }
    return null;
  };
  const action=(action,id)=>{context.actionData={action,id};return run('onAction({dataset:actionData})');};
  assert.match(panel(),/data-action="reply-community-message" data-id="answer"/);
  assert.match(panel(),/data-action="jump-community-message" data-id="original"><strong>Ana<\/strong><br>Mensagem de &lt;Ana&gt;/);
  assert.doesNotMatch(panel(),/id="community-message-original"/);
  assert.match(panel(),/Mensagem original indisponível/);
  assert.doesNotMatch(panel(),/data-action="jump-community-message" data-id="outside"/);
  await action('jump-community-message','original');
  assert.deepEqual(focused,['original','scroll']);
  assert.match(panel(),/id="community-message-original"/);
  await action('reply-community-message','original');
  assert.match(panel(),/Respondendo a[\s\S]*data-action="cancel-community-reply"/);
  await handlers.submit({target:form,preventDefault(){}});
  assert.equal(writes[0].replyTo,'original');
  assert.equal(writes[0].scope,'local');
  assert.equal(run('state.communityReply'),null);
  await action('reply-community-message','outside');
  assert.equal(run('state.communityReply'),null);
  await action('latest-community-messages');
  assert.doesNotMatch(panel(),/id="community-message-original"/);
});

test('community search finds words and participant names in the open channel and opens a result', async () => {
  const handlers={},context=appContext(handlers),focused=[];
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='global';state.profile={location:'Recife'};
    state.members=[{uid:'other',name:'João'}];
    state.messages=[
      {id:'original',senderId:'peer',senderName:'Érica',scope:'global',text:'Sugestão de café',createdAt:1},
      ...Array.from({length:151},(_,i)=>({id:'past-'+i,senderId:'other',scope:'global',text:'Conversa',createdAt:i+2})),
      {id:'local',senderId:'peer',location:'Recife',text:'Café local',createdAt:200},
      {id:'remote',senderId:'peer',location:'Olinda',text:'Café de outra cidade',createdAt:201}
    ];
    render=()=>{};
  `);
  const panel=()=>run('renderMessages()');
  const action=(action,id)=>{context.actionData={action,id};return run('onAction({dataset:actionData})');};
  const enter=value=>handlers.input({target:{id:'community-search',value}});
  context.document.getElementById=id=>{
    if(id==='community-search'||id==='toggle-community-search')return {focus:()=>focused.push(id)};
    if(id==='community-message-original'&&panel().includes('id="community-message-original"')){
      return {focus:()=>focused.push(id),scrollIntoView:()=>focused.push('scroll')};
    }
    return null;
  };
  assert.match(panel(),/id="toggle-community-search"[^>]*aria-expanded="false"/);
  await action('toggle-community-search');
  assert.deepEqual(focused,['community-search']);
  assert.match(panel(),/id="community-search"[^>]*placeholder="Palavra ou nome"/);
  assert.doesNotMatch(panel(),/data-community-reading=/);
  enter(' CAFE ');
  assert.match(panel(),/1 mensagem encontrada/);
  assert.match(panel(),/data-action="jump-community-message" data-id="original"/);
  assert.doesNotMatch(panel(),/Café local|Café de outra cidade/);
  enter('joao');
  assert.match(panel(),/151 mensagens encontradas/);
  assert.equal((panel().match(/data-action="jump-community-message"/g)||[]).length,20);
  await action('more-community-matches');
  assert.equal((panel().match(/data-action="jump-community-message"/g)||[]).length,40);
  enter('erica');
  await action('jump-community-message','original');
  assert.deepEqual(focused.slice(-2),['community-message-original','scroll']);
  assert.doesNotMatch(panel(),/id="community-search"/);
  assert.match(panel(),/id="community-message-original"/);

  run("showCommunityChat('community')");
  await action('toggle-community-search');
  enter('café');
  assert.match(panel(),/Café local/);
  assert.doesNotMatch(panel(),/Sugestão de café|Café de outra cidade/);
  handlers.keydown({key:'Escape',preventDefault(){}});
  assert.equal(focused.at(-1),'toggle-community-search');
  assert.doesNotMatch(panel(),/id="community-search"/);
});

test('saved community messages are private to the account and filtered by channel and reopen the original', async () => {
  const context=appContext(),storage=new Map();
  context.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.chatMode='global';state.profile={location:'Recife'};
    state.messages=[
      {id:'global-note',scope:'global',senderId:'peer',text:'Recomendação global'},
      {id:'local-note',location:'Recife',senderId:'peer',text:'Recomendação local'}
    ];
    db={};
    const markers=new Map();
    firebase={doc:(_db,...path)=>path,setDoc:async(path,data)=>{
      markers.set(path.at(-1),data.saved);
      state.communitySavedCloud={uid:path.at(-3),markers};
    }};
    render=()=>{};showToast=()=>{};
  `);
  const action=(action,id)=>{context.actionData={action,id};return run('onAction({dataset:actionData})');};
  const panel=()=>run('renderMessages()');
  await action('toggle-community-saved-message','global-note');
  assert.match(panel(),/data-id="global-note" aria-pressed="true">Remover dos salvos/);
  await action('toggle-community-saved');
  assert.match(panel(),/id="community-saved-title"/);
  assert.match(panel(),/data-action="jump-community-message" data-id="global-note"/);
  assert.doesNotMatch(panel(),/data-community-reading=|Recomendação local/);
  await action('jump-community-message','global-note');
  assert.match(panel(),/id="community-message-global-note"/);
  await action('toggle-community-saved-message','global-note');
  await action('toggle-community-saved');
  assert.match(panel(),/ainda não tem mensagens salvas/);
  await action('toggle-community-saved-message','global-note');
  run("showCommunityChat('community')");
  await action('toggle-community-saved');
  assert.doesNotMatch(panel(),/Recomendação global/);
  await action('toggle-community-saved-message','local-note');
  assert.match(panel(),/Recomendação local/);
  run("state.profile.location='Olinda';state.messages.push({id:'other-note',location:'Olinda',text:'Outra cidade'})");
  assert.doesNotMatch(panel(),/Recomendação local/);
  run("state.chatMode='global';state.user={uid:'other'}");
  assert.equal(run('readCommunitySaved().size'),0);
});

test('legacy community saves migrate once across cities and never revive a cloud removal', async () => {
  const context=appContext(),storage=new Map(),markers=new Map([['removed',false]]);
  context.localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i],
    getItem:key=>storage.get(key)||null,removeItem:key=>storage.delete(key)};
  context.markers=markers;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};db={};
    firebase={doc:(_db,...path)=>path,runTransaction:async(_db,callback)=>callback({
      get:async path=>({exists:()=>markers.has(path.at(-1))}),
      set:(path,data)=>markers.set(path.at(-1),data.saved)
    })};
  `);
  const key=(uid,channel)=>'hobbyhub-community-saved:'+JSON.stringify([uid,channel]);
  storage.set(key('reader','global'),JSON.stringify(['removed','global-note']));
  storage.set(key('reader',['local','recife']),JSON.stringify(['local-note']));
  storage.set(key('other','global'),JSON.stringify(['foreign']));
  await run("migrateCommunitySaved('reader')");
  assert.deepEqual([...markers],[['removed',false],['global-note',true],['local-note',true]]);
  assert.deepEqual([...storage.keys()],[key('other','global')]);
  run("firebase.runTransaction=async()=>{throw new Error('offline')}");
  context.console={warn(){}};
  storage.set(key('reader','global'),JSON.stringify(['retry']));
  await run("migrateCommunitySaved('reader')");
  assert.equal(storage.has(key('reader','global')),true);
});

test('community reading merges the most recent local and remote positions per account and city', async () => {
  const context=appContext(),storage=new Map(),cloud=new Map(),writes=[];
  context.localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i],
    getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
  context.cloud=cloud;context.writes=writes;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.chatMode='global';state.profile={location:'Recife'};
    state.communityReadSync={uid:'reader',ready:true,positions:new Map()};db={};
    firebase={doc:(_db,...path)=>path,runTransaction:async(_db,callback)=>callback({
      get:async path=>({exists:()=>cloud.has(path.at(-1)),data:()=>cloud.get(path.at(-1))}),
      set:(path,position)=>{cloud.set(path.at(-1),position);writes.push(path.at(-1));}
    })};
  `);
  const global=run('communityReadingKey()');
  const local=run("communityReadingKey('community')");
  const globalDoc=run("communityReadingDocument(communityReadingKey(),'reader')");
  const localDoc=run("communityReadingDocument(communityReadingKey('community'),'reader')");
  assert.notEqual(globalDoc,localDoc);
  storage.set(global,JSON.stringify({id:'a',time:20}));
  storage.set(local,JSON.stringify({id:'later-local',time:30}));
  storage.set('hobbyhub-community-read:["other","global"]',JSON.stringify({id:'foreign',time:50}));
  cloud.set(globalDoc,{id:'b',time:20});
  cloud.set(localDoc,{id:'old-local',time:10});
  run('state.communityReadSync.positions=new Map(cloud)');
  assert.equal(run('readCommunityPosition(communityReadingKey()).id'),'b');
  assert.equal(run("readCommunityPosition(communityReadingKey('community')).id"),'later-local');
  await run('flushCommunityReading(state.communityReadSync)');
  assert.deepEqual(writes,[localDoc]);
  assert.equal(cloud.get(globalDoc).id,'b');
  assert.equal(cloud.get(localDoc).id,'later-local');
  run("state.user={uid:'other'}");
  assert.equal(run('readCommunityPosition(communityReadingKey()).id'),'foreign');
});

test('community attention lists replies and exact mentions and opens the right channel', async () => {
  const context=appContext(),focused=[];
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='global';state.profile={name:'José Silva',location:'Recife'};
    state.members=[{uid:'reader',name:'José Silva'},{uid:'peer',name:'Ana Costa'}];
    state.messages=[
      {id:'mine',senderId:'reader',scope:'global',text:'Olá',createdAt:1},
      {id:'reply',senderId:'peer',scope:'global',text:'Sim!',replyTo:'mine',createdAt:2},
      {id:'mention',senderId:'peer',location:'Recife',text:'Oi @JOSÉ-SILVA!',createdAt:3},
      {id:'short',senderId:'peer',scope:'global',text:'Oi @jose',createdAt:4},
      {id:'email',senderId:'peer',scope:'global',text:'email@jose',createdAt:5},
      {id:'prefix',senderId:'peer',scope:'global',text:'Oi @josefina',createdAt:6},
      {id:'remote',senderId:'peer',location:'Olinda',text:'Oi @jose',createdAt:7},
      {id:'cross',senderId:'peer',location:'Recife',text:'Resposta fora do canal',replyTo:'mine',createdAt:8},
      {id:'self',senderId:'reader',scope:'global',text:'Oi @jose',createdAt:9}
    ];
    render=()=>{};
  `);
  const input={value:'Olá',maxLength:1500,focus:()=>focused.push('input')};
  context.document.getElementById=id=>id==='community-message-mention'?{focus:()=>focused.push('mention'),scrollIntoView:()=>focused.push('scroll')}:id==='message-text'?input:null;
  const action=(action,id,value)=>{context.actionData={action,id,value};return run('onAction({dataset:actionData})');};
  assert.match(run('renderMessages()'),/data-action="open-community-attention">Menções e respostas/);
  await action('open-community-attention');
  const modal=run('renderModal()');
  assert.match(modal,/@jose-silva/);
  assert.match(modal,/Comunidade local · Menção/);
  assert.match(modal,/Comunidade global · Resposta/);
  assert.doesNotMatch(modal,/data-id="(?:email|prefix|remote|cross|self)"/);
  await action('open-community-attention-message','mention','community');
  assert.equal(run('state.chatMode'),'community');
  assert.equal(run('state.modal'),null);
  assert.deepEqual(focused,['mention','scroll']);
  await action('mention-community-author','mention');
  assert.equal(input.value,'Olá @ana-costa ');
  run("state.members.push({uid:'other',name:'José Silva'})");
  assert.equal(run("communityMentionHandles('reader').join(',')"),'jose-silva--reader');
  assert.doesNotMatch(run('renderCommunityAttention()'),/data-id="mention"/);
});

test('the community attention shortcut counts each unread message once and keeps the history after reading', () => {
  const context=appContext(),storage=new Map();
  const badge={dataset:{count:'2'},innerHTML:''};
  context.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
  context.document.visibilityState='visible';
  context.document.getElementById=id=>id==='community-attention-count'?badge:null;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.tab='messages';state.chatMode='global';state.profile={name:'José Silva',location:'Recife'};
    state.messages=[
      {id:'my-message',senderId:'reader',scope:'global',text:'Olá',createdAt:1},
      {id:'both',senderId:'peer',scope:'global',text:'Oi @jose-silva',replyTo:'my-message',createdAt:2},
      {id:'regular',senderId:'peer',scope:'global',text:'Boa tarde',createdAt:3},
      {id:'local',senderId:'peer',location:'Recife',text:'Oi @jose',createdAt:4},
      {id:'remote',senderId:'peer',location:'Olinda',text:'Oi @jose',createdAt:5}
    ];
  `);
  const panel=()=>run('renderMessages()');
  const mark=(id,time)=>{
    const key=run('communityReadingKey()');
    const row={dataset:{communityMessage:id,communityTime:String(time)},getBoundingClientRect:()=>({bottom:40})};
    context.log={dataset:{communityReading:key},clientHeight:80,querySelectorAll:()=>[row],getBoundingClientRect:()=>({top:0,bottom:80})};
    run('rememberCommunityReading(log)');
  };
  assert.match(panel(),/id="community-attention-count"[^>]*data-count="2"/);
  mark('both',2);
  assert.equal(badge.dataset.count,'1');
  assert.match(badge.innerHTML,/1 menção ou resposta nova/);
  run("state.chatMode='community'");
  mark('local',4);
  assert.equal(badge.dataset.count,'0');
  assert.equal(badge.innerHTML,'');
  assert.match(panel(),/id="community-attention-count"[^>]*data-count="0"/);
  const history=run('renderCommunityAttention()');
  assert.match(history,/data-id="both"/);
  assert.match(history,/data-id="local"/);
  assert.doesNotMatch(history,/ · Nova/);
});

test('draft dates are recorded only after changes and newer edits appear first', () => {
  const context=appContext(),items=new Map();
  let time=1700000000000;
  context.Date=class extends Date{static now(){return time;}};
  context.localStorage={get length(){return items.size;},key:index=>[...items.keys()][index],
    getItem:key=>items.get(key)||null,setItem:(key,value)=>items.set(key,value)};
  items.set('hobbyhub-post-draft:reader:feed',JSON.stringify({content:'Rascunho antigo',hobby:'Arte',format:'text'}));
  vm.runInContext(`
    state.user={uid:'reader'};state.modal='compose';state.groups=[{id:'art',name:'Arte',members:['reader']}];
    const form={dataset:{draftKey:postDraftKey()},elements:{content:{value:'Rascunho antigo'},hobby:{value:'Arte'},format:{value:'text'}}};
    savePostDraft(form);
  `,context);
  assert.doesNotMatch(vm.runInContext('renderMyPostDrafts()',context),/Última edição/);
  vm.runInContext("form.elements.content.value='Rascunho editado';savePostDraft(form)",context);
  time+=60000;
  vm.runInContext('savePostDraft(form)',context);
  assert.equal(vm.runInContext('readPostDraft(postDraftKey()).updatedAt',context),1700000000000);
  vm.runInContext("state.composingGroup='art';form.dataset.draftKey=postDraftKey();form.elements.content.value='Rascunho mais recente';savePostDraft(form)",context);
  const html=vm.runInContext('renderMyPostDrafts()',context);
  assert.match(html,/Rascunho mais recente[\s\S]*Última edição[\s\S]*Rascunho editado/);
});

test('my drafts lists only this account’s drafts and resumes or discards the selected item', async () => {
  const context=appContext(),items=new Map();
  context.localStorage={get length(){return items.size;},key:index=>[...items.keys()][index],
    getItem:key=>items.get(key)||null,removeItem:key=>items.delete(key)};
  for(const [scope,content] of [['feed','Texto do feed'],['intro:art','Minha apresentação'],['group:missing','Grupo antigo']]){
    items.set('hobbyhub-post-draft:reader:'+scope,JSON.stringify({content,hobby:'Arte',format:'text'}));
  }
  items.set('hobbyhub-post-draft:other:feed',JSON.stringify({content:'Texto de outra conta'}));
  vm.runInContext("state.user={uid:'reader'};state.tab='saved';state.savedView='drafts';state.groups=[{id:'art',name:'Arte',members:['reader']}];render=()=>{}",context);
  const list=()=>vm.runInContext('renderSaved()',context);
  const action=(action,id)=>vm.runInContext(`onAction({dataset:${JSON.stringify({action,id})}})`,context);
  assert.match(list(),/Arte[\s\S]*Minha apresentação[\s\S]*Texto do feed[\s\S]*Grupo antigo/);
  assert.doesNotMatch(list(),/Texto de outra conta|resume-local-post-draft" data-id="hobbyhub-post-draft:reader:group:missing"/);
  await action('resume-local-post-draft','hobbyhub-post-draft:reader:intro:art');
  assert.equal(vm.runInContext('state.drafts.get(postDraftKey()).content',context),'Minha apresentação');
  assert.equal(vm.runInContext('state.composingIntroduction',context),true);
  await action('discard-local-post-draft','hobbyhub-post-draft:reader:feed');
  assert.match(vm.runInContext('renderModal()',context),/Descartar rascunho/);
  await action('confirm-discard-local-post-draft');
  assert.equal(items.has('hobbyhub-post-draft:reader:feed'),false);
  assert.equal(items.has('hobbyhub-post-draft:reader:intro:art'),true);
});

test('introduction drafts survive leaving the editor and are isolated by account, group, and post type', async () => {
  const context=appContext(),stored=new Map();
  context.localStorage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
  vm.runInContext(`
    state.user={uid:'reader'};state.composingGroup='art';state.composingIntroduction=true;state.modal='compose';
    state.groups=[{id:'art',name:'Arte',members:['reader'],hobby:'Arte'}];
    const key=postDraftKey();
    savePostDraft({dataset:{draftKey:key},elements:{content:{value:'Minha primeira apresentação'},hobby:{value:'Arte'},format:{value:'text'}}});
    state.modal='group-detail';state.selectedGroup='art';render=()=>{};
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/Continuar apresentação/);
  assert.equal(vm.runInContext("readPostDraft(introductionDraftKey('other'))",context),null);
  assert.equal(vm.runInContext("state.composingIntroduction=false;readPostDraft(postDraftKey())",context),null);
  assert.equal(vm.runInContext("state.user={uid:'other'};readPostDraft(introductionDraftKey('art'))",context),null);
  await vm.runInContext("state.user={uid:'reader'};onAction({dataset:{action:'introduce-group',id:'art'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Continuar apresentação[\s\S]*Descartar rascunho/);
  await vm.runInContext("onAction({dataset:{action:'continue-post-draft'}})",context);
  assert.equal(vm.runInContext('state.drafts.get(key).content',context),'Minha primeira apresentação');
  await vm.runInContext("openPostComposer();onAction({dataset:{action:'discard-post-draft'}})",context);
  assert.equal(stored.size,0);
});

test('new group members can choose the introduction or skip straight to conversations', async () => {
  const context=appContext();
  const focused=[];
  context.document.getElementById=id=>({focus:()=>focused.push(id)});
  vm.runInContext(`
    state.user={uid:'reader'};
    const group={id:'art',name:'Arte',hobby:'Arte',members:['reader']};
    state.groups=[group];state.selectedGroup='art';state.groupFirstStepsId='art';state.modal='group-detail';
    render=()=>{};
  `,context);
  const invoke=action=>vm.runInContext(`onAction({dataset:{action:'${action}',id:'art'}})`,context);
  assert.match(vm.runInContext('renderModal()',context),/Apresentar-me[\s\S]*Ver as conversas/);
  await invoke('introduce-group');
  assert.match(vm.runInContext('renderModal()',context),/O que você gosta de fazer\?[\s\S]*O que gostaria de aprender com o grupo\?/);
  assert.match(vm.runInContext('renderModal()',context),/aria-describedby="group-introduction-prompts"/);
  vm.runInContext("state.modal='group-detail'",context);
  await invoke('browse-group-conversations');
  assert.deepEqual(focused,['group-conversations']);
  assert.equal(vm.runInContext('state.groupFirstStepsId',context),null);
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/Primeiros passos no grupo/);
  await invoke('browse-group-activities');
  assert.deepEqual(focused,['group-conversations','group-activities']);
});

test('first visit explains an empty hobby filter and restores the unfiltered suggestions', async () => {
  const context=appContext();
  let focused=false;
  context.document.getElementById=id=>id==='welcome-hobby'?{focus(){focused=true;}}:null;
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.profile={hobbies:[]};state.modal='first-visit';
    state.groups=[{id:'joined',name:'Arte em grupo',hobby:'Arte',members:['reader']},
      {id:'other',name:'Grupo de Corrida',hobby:'Corrida',members:[]}];
    state.welcomeHobby='Arte';render=()=>{};
  `);
  assert.match(run('renderFirstVisit()'),/Limpar filtro de hobby/);
  assert.doesNotMatch(run('renderFirstVisit()'),/Grupo de Corrida/);
  await run("onAction({dataset:{action:'clear-welcome-hobby'}})");
  assert.equal(run('state.welcomeHobby'),'');
  assert.match(run('renderFirstVisit()'),/Grupo de Corrida/);
  assert.equal(focused,true);
  run('state.groups=[]');
  assert.match(run('renderFirstVisit()'),/explorar todas as comunidades ou ir ao feed/);
});

test('first visit saves the chosen hobby and carries the selection into discovery', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.profile={hobbies:['Leitura']};
    state.modal='first-visit';state.welcomeHobby='Arte';
    state.groups=[{id:'art',name:'Ateliê',hobby:'Arte',members:[]}];
    state.savedDiscoveryGroupsLoaded=true;
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),runTransaction:async (_db,work)=>work({
      get:async()=>({data:()=>state.profile}),update:(path,change)=>writes.push([path,change])
    })};render=()=>{};showToast=()=>{};
  `,context);
  const invoke=(action,id)=>vm.runInContext(`onAction({dataset:${JSON.stringify({action,id})}})`,context);
  await invoke('save-welcome-hobby');
  assert.equal(vm.runInContext('JSON.stringify(writes[0][1])',context),'{"hobbies":["Leitura","Arte"]}');
  vm.runInContext("state.profile.hobbies.push('Arte')",context);
  await invoke('save-welcome-hobby');
  assert.equal(vm.runInContext('writes.length',context),1);
  await invoke('view-welcome-group','art');
  assert.match(vm.runInContext('renderModal()',context),/Guardar grupo[\s\S]*Voltar às boas-vindas/);
  await invoke('back-first-visit');
  assert.equal(vm.runInContext('state.welcomeHobby',context),'Arte');
  await invoke('welcome-discover-groups');
  assert.equal(vm.runInContext("state.tab+' '+state.groupView+' '+state.groupHobby",context),'groups discover Arte');
});

test('saved group discovery keeps the bookmark before and after joining', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='groups';state.groupView='discover';
    state.savedDiscoveryGroupsLoaded=true;
    const group={id:'art',name:'Arte',hobby:'Arte',members:['owner']};
    state.groups=[group,{id:'other',name:'Outro grupo',members:[]}];
    state.selectedGroup='art';state.modal='group-preview';
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),setDoc:async path=>writes.push(['save',path]),
      deleteDoc:async path=>writes.push(['delete',path])};render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderModal()',context),/Guardar grupo/);
  const toggle=()=>vm.runInContext("onAction({dataset:{action:'toggle-saved-discovery-group',id:'art'}})",context);
  await toggle();
  assert.match(vm.runInContext("writes[0].join(' ')",context),/save .*members\/reader\/savedDiscoveryGroups\/art$/);
  vm.runInContext("state.savedDiscoveryGroupIds.add('art');group.members.push('reader')",context);
  await vm.runInContext("onAction({dataset:{action:'toggle-saved-discovery-filter'}})",context);
  const list=vm.runInContext('renderGroups()',context);
  assert.match(list,/data-id="art"/);
  assert.doesNotMatch(list,/data-id="other"/);
  assert.match(vm.runInContext('renderModal()',context),/Remover dos grupos guardados/);
  await toggle();
  assert.equal(vm.runInContext('writes[1][0]',context),'delete');
});

test('group preview shows the latest post and the earliest upcoming event before joining', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    const group={id:'art',name:'Arte',description:'Oficinas de pintura',hobby:'Arte',members:['owner']};
    state.groups=[group];state.selectedGroup='art';state.modal='group-preview';
    state.posts=[
      {id:'old',groupId:'art',createdAt:1,content:'Post anterior'},
      {id:'new',groupId:'art',createdAt:2,content:'Oficina de aquarela'}
    ];
    state.events=[
      {id:'later',groupId:'art',title:'Evento posterior',date:'2099-06-02',time:'09:00'},
      {id:'cancelled',groupId:'art',title:'Cancelado',cancelled:true,date:'2099-05-01',time:'09:00'},
      {id:'next',groupId:'art',title:'Prática de desenho',date:'2099-06-01',time:'09:00'}
    ];
  `,context);
  const html=vm.runInContext('renderModal()',context);
  assert.match(html,/Oficinas de pintura[\s\S]*data-action="join-group"[\s\S]*Oficina de aquarela/);
  assert.match(html,/data-action="view-event" data-id="next">Prática de desenho/);
  assert.doesNotMatch(html,/Post anterior|Cancelado|Evento posterior|Conversas do grupo/);
  vm.runInContext("group.members.push('reader')",context);
  assert.match(vm.runInContext('renderModal()',context),/Conversas do grupo/);
});

test('an empty community offers the action for the current membership', async () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};
    const group={id:'art',name:'Arte',hobby:'Arte',members:['owner']};
    state.groups=[group];state.selectedGroup='art';state.modal='group-preview';
    render=()=>{};
  `);
  assert.match(run('renderModal()'),/group-conversation-empty[\s\S]*data-action="join-group" data-id="art"[^>]*>Participar da comunidade/);
  assert.doesNotMatch(run('renderModal()'),/data-action="group-post"/);
  run("group.members.push('reader');state.modal='group-detail'");
  assert.match(run('renderModal()'),/group-conversation-empty[\s\S]*data-action="group-post" data-id="art"[^>]*>Criar publicação/);
  await run("onAction({dataset:{action:'group-post',id:'art'}})");
  assert.equal(run('state.composingGroup'),'art');
  assert.equal(run('state.modal'),'compose');
  run("state.modal='group-detail';group.pinnedPostId='pinned';state.posts=[{id:'pinned',groupId:'art',content:'Bem-vindos'}]");
  assert.doesNotMatch(run('renderModal()'),/group-conversation-empty/);
});

test('community discovery orders by the latest available post after applying filters', () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.tab='groups';state.groupView='discover';state.user={uid:'reader'};
    state.groupMyInterests=true;state.profile={hobbies:['Arte']};
    state.groupCity=cityKey('Curitiba');
    const group=(id,hobby='Arte',location='Curitiba')=>({id,name:id,hobby,location,members:[]});
    state.groups=[group('old'),group('empty'),group('new'),group('far','Arte','Recife'),group('unrelated','Leitura')];
    const post=(groupId,date,userId='author')=>({groupId,createdAt:Date.parse(date),userId});
    state.posts=[post('old','2020-01-01T12:00:00Z'),post('new','2021-02-02T12:00:00Z'),
      post('old','2022-03-03T12:00:00Z','blocked'),post('far','2023-04-04T12:00:00Z')];
    state.blockedIds=['blocked'];render=()=>{};
  `,context);
  handlers.change({target:{id:'group-discovery-order',value:'active'}});
  const html=vm.runInContext('renderGroups()',context);
  assert.match(html,/data-id="new"[\s\S]*data-id="old"[\s\S]*data-id="empty"/);
  assert.match(html,/Última publicação: <time datetime="2021-02-02">/);
  assert.match(html,/Sem publicações disponíveis/);
  assert.doesNotMatch(html,/data-id="(?:far|unrelated)"/);
});

test('discovering communities by profile interests also respects the city', async () => {
  const context=appContext();
  vm.runInContext(`
    state.tab='groups';state.groupView='discover';state.user={uid:'reader'};
    state.profile={hobbies:['Fotografia analógica']};
    state.groups=[
      {id:'local',name:'Fotógrafos da cidade',hobby:'Fotografia analogica',location:'Curitiba',members:[]},
      {id:'far',name:'Fotógrafos de fora',hobby:'Fotografia analógica',location:'Recife',members:[]},
      {id:'other',name:'Leitoras da cidade',hobby:'Leitura',location:'Curitiba',members:[]}
    ];
    state.groupCity=cityKey('Curitiba');render=()=>{};
  `,context);
  const toggle=()=>vm.runInContext("onAction({dataset:{action:'toggle-group-my-interests'}})",context);
  await toggle();
  const list=()=>vm.runInContext('renderGroups()',context);
  assert.match(list(),/data-action="toggle-group-my-interests" aria-pressed="true"/);
  assert.match(list(),/data-id="local"/);
  assert.doesNotMatch(list(),/data-id="(?:far|other)"/);
  vm.runInContext("state.profile.hobbies=[]",context);
  assert.match(list(),/Adicione seus interesses[\s\S]*Editar perfil/);
  await toggle();
  assert.match(list(),/data-id="other"/);
});

test('pinned groups appear first in both views and only joined groups can be pinned', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.pinnedGroupsLoaded=true;
    state.groups=[
      {id:'art',name:'Arte',members:['reader']},
      {id:'books',name:'Livros',members:['reader']},
      {id:'other',name:'Outro',members:['visitor']}
    ];
    state.pinnedGroupIds.add('books');
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),
      setDoc:async(path,data)=>writes.push([path,data]),
      deleteDoc:async path=>writes.push([path])};
    render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderGroups()',context),/data-action="view-group" data-id="books"[\s\S]*data-action="view-group" data-id="art"/);
  assert.match(vm.runInContext('renderGroupNews()',context),/<option value="books" >Livros<\/option>[\s\S]*<option value="art" >Arte<\/option>/);
  assert.match(vm.runInContext("groupCard(state.groups[1])",context),/Desafixar grupo/);
  assert.doesNotMatch(vm.runInContext("groupCard(state.groups[2])",context),/toggle-pinned-group/);
  for(const id of ['books','art','other']){
    await vm.runInContext(`onAction({dataset:{action:'toggle-pinned-group',id:'${id}'}})`,context);
  }
  const writes=JSON.parse(vm.runInContext('JSON.stringify(writes)',context));
  assert.equal(writes.length,2);
  assert.match(writes[0][0],/members\/reader\/pinnedGroups\/books$/);
  assert.equal(writes[0].length,1);
  assert.match(writes[1][0],/members\/reader\/pinnedGroups\/art$/);
  assert.deepEqual(writes[1][1],{});
});

test('group news counts unseen posts and only advances the selected group marker', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.groupNewsReadsLoaded=true;
    state.groupNewsReads.set('art',10);
    state.blockedIds=['blocked'];
    state.groups=[{id:'art',name:'Arte',members:['reader']},{id:'books',name:'Livros',members:['reader']}];
    state.posts=[
      {createdAt:10,groupId:'art',userId:'author'},{createdAt:21,groupId:'art',userId:'author'},
      {createdAt:22,groupId:'art',userId:'author'},{createdAt:30,groupId:'art',userId:'reader'},
      {createdAt:40,groupId:'art',userId:'blocked'},{createdAt:35,groupId:'books',userId:'author'}
    ];
    const writes=[];
    let remote=50;
    firebase={doc:(_db,...path)=>path.join('/'),runTransaction:async (_db,work)=>work({
      get:async()=>({data:()=>({seenThrough:remote})}),set:(path,data)=>writes.push({path,data})
    })};
    render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderGroups()',context),/2 novas publicações/);
  assert.match(vm.runInContext('renderGroupNews()',context),/Arte \(2 novas\)/);
  const mark=()=>vm.runInContext("onAction({dataset:{action:'mark-group-news',id:'art'}})",context);
  await mark();
  assert.equal(vm.runInContext('writes.length',context),0);
  vm.runInContext('remote=10',context);
  await mark();
  assert.match(vm.runInContext('writes[0].path',context),/members\/reader\/groupNewsReads\/art$/);
  assert.equal(vm.runInContext('writes[0].data.seenThrough',context),22);
  vm.runInContext("state.groupNewsReads.set('art',22);state.groupNewsGroup='art'",context);
  const html=vm.runInContext('renderGroupNews()',context);
  assert.doesNotMatch(html,/data-action="mark-group-news"/);
  assert.match(html,/Livros \(1 nova\)/);
});

test('bulk reading status marks only selected unread saved posts', async () => {
  const context=appContext();
  vm.runInContext(`
    state.tab='saved';state.user={uid:'reader'};state.savedReadingOnly=true;
    state.savedIds=['first','second','already','other'];state.readSavedPosts.add('already');
    state.savedSelection=new Set(['first','second','already','removed']);
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),writeBatch:()=>({
      update:(path,change)=>writes.push([path.split('/').at(-1),change]),commit:async()=>{}
    })};
    render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderSaved()',context),/Marcar selecionadas como lidas \(2\)/);
  await vm.runInContext("onAction({dataset:{action:'mark-selected-saved-read'}})",context);
  assert.equal(vm.runInContext('JSON.stringify(writes)',context),'[["first",{"read":true}],["second",{"read":true}]]');
  assert.equal(vm.runInContext('state.savedSelection',context),null);
});

test('saved reading status updates only the saved record and filters unread posts', async () => {
  const context=appContext();
  vm.runInContext(`
    state.tab='saved';state.user={uid:'reader'};
    state.savedIds=['first','second'];
    state.savedCollections=[{id:'kit',name:'Kit'}];state.selectedSavedCollection='kit';
    state.savedMemberships.set('first',['kit']);state.savedMemberships.set('second',['kit']);
    state.posts=[{id:'first',content:'Pintura a óleo',likes:[]},{id:'second',content:'Outra pintura',likes:[]}];
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),updateDoc:async(path,change)=>writes.push([path,change])};
    render=()=>{};showToast=()=>{};
  `,context);
  const invoke=(action,id)=>vm.runInContext(`onAction({dataset:${JSON.stringify({action,id})}})`,context);
  await invoke('toggle-saved-reading-status','first');
  const writes=JSON.parse(vm.runInContext('JSON.stringify(writes)',context));
  assert.match(writes[0][0],/members\/reader\/saved\/first$/);
  assert.deepEqual(writes[0][1],{read:true});
  vm.runInContext("state.readSavedPosts.add('first')",context);
  const list=()=>vm.runInContext('renderSaved()',context);
  assert.match(list(),/>Lida</);
  await invoke('saved-post-options','first');
  assert.match(vm.runInContext('renderModal()',context),/Marcar para ler/);
  await invoke('return-to-post');
  await invoke('toggle-saved-reading-filter');
  assert.doesNotMatch(list(),/Pintura a óleo/);
  assert.match(list(),/Outra pintura/);
  await invoke('toggle-saved-reading-filter');
  assert.match(list(),/Pintura a óleo/);
  await invoke('toggle-saved-reading-status','first');
  assert.equal(vm.runInContext('writes[1][1].read',context),false);
});

test('saved posts sort by save date in either direction and leave undated posts last', () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.tab='saved';state.user={uid:'reader'};state.savedGroup='art';state.savedSearch='dica';
    state.groups=[{id:'art',name:'Arte'}];
    state.savedIds=['a','b','c','other'];
    state.savedPostDates=new Map([['a',20],['b',10],['other',30]]);
    state.posts=['b','c','a','other'].map((id,index)=>({id,groupId:id==='other'?'other':'art',
      content:'Dica '+id,userId:'author',likes:[],createdAt:100-index}));
    render=()=>{};
  `,context);
  assert.match(vm.runInContext('renderSaved()',context),/Dica a[\s\S]*Dica b[\s\S]*Dica c/);
  handlers.change({target:{id:'saved-post-order',value:'oldest'}});
  const oldest=vm.runInContext('renderSaved()',context);
  assert.match(oldest,/Dica b[\s\S]*Dica a[\s\S]*Dica c/);
  assert.doesNotMatch(oldest,/Dica other/);
});

test('saved group filter composes with the collection and text search', () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.tab='saved';state.user={uid:'reader'};
    state.groups=[{id:'art',name:'Arte'},{id:'books',name:'Leitura'},{id:'unused',name:'Sem salvos'}];
    state.savedIds=['first','second','third','global'];
    state.savedCollections=[{id:'collection',name:'Favoritos'}];
    state.savedMemberships.set('first',['collection']);state.savedMemberships.set('second',['collection']);
    state.selectedSavedCollection='collection';state.savedSelection=new Set(['second']);
    const post=(id,groupId,content)=>({id,groupId,content,likes:[],userId:'author'});
    state.posts=[post('first','art','Dica de pintura'),post('second','books','Dica de leitura'),
      post('third','art','Fora da coleção'),post('global',null,'Publicação global')];
    render=()=>{};
  `,context);
  const list=()=>vm.runInContext('renderSaved()',context);
  handlers.change({target:{id:'saved-group-filter',value:'art'}});
  assert.equal(vm.runInContext('state.savedSelection',context),null);
  assert.match(list(),/<option value="art" selected>Arte<\/option>/);
  assert.doesNotMatch(list(),/Sem salvos|Dica de leitura|Fora da coleção|Publicação global/);
  assert.match(list(),/Dica de pintura/);
  vm.runInContext("state.savedSearch='leitura'",context);
  assert.match(list(),/Nenhuma publicação encontrada com esta busca/);
  handlers.change({target:{id:'saved-group-filter',value:''}});
  assert.match(list(),/Dica de leitura/);
});

test('a saved group news post stays in saved posts when marked as seen', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.groupNewsReadsLoaded=true;
    state.groups=[{id:'art',name:'Arte',members:['reader']}];
    state.posts=[{id:'work',groupId:'art',content:'Trabalho novo',createdAt:15,userId:'author',likes:[]}];
    state.groupNewsUnseenOnly=true;
  `,context);
  assert.match(vm.runInContext('renderGroupNews()',context),/data-action="save" data-id="work"[^>]*>Salvar para ler depois/);
  vm.runInContext("state.savedIds=['work']",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/data-action="save" data-id="work"[^>]*>Remover dos salvos/);
  vm.runInContext("state.groupNewsReads.set('art',15)",context);
  assert.doesNotMatch(vm.runInContext('renderGroupNews()',context),/data-id="work"/);
  assert.match(vm.runInContext('renderSaved()',context),/Trabalho novo/);
});

test('searching group news matches text, author or group and composes with the existing filters', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};state.groupNewsReadsLoaded=true;state.tab='groups';state.groupView='news';
    state.groups=[{id:'art',name:'Fotografia analógica',members:['reader']},{id:'books',name:'Leitura',members:['reader']}];
    state.pinnedGroupIds.add('art');
    state.groupNewsReads.set('art',10);
    state.posts=[
      {id:'text',groupId:'art',content:'Uma trilha à noite',userId:'one',userName:'Joana',createdAt:11},
      {id:'author',groupId:'art',content:'Olhe o céu',userId:'two',userName:'Trília Lopes',createdAt:12},
      {id:'other',groupId:'books',content:'Outra trilha',userId:'three',createdAt:13},
      {id:'seen',groupId:'art',content:'Uma trilha antiga',userId:'three',createdAt:10}
    ];
    render=()=>{};
  `,context);
  const search=value=>handlers.input({target:{id:'group-news-search',value,matches:()=>false}});
  const render=()=>vm.runInContext('renderGroupNews()',context);
  search('TRILHA  A noite');
  assert.match(render(),/data-id="text"/);
  assert.doesNotMatch(render(),/data-id="(?:other|seen|author)"/);
  search('trilia lopes');
  assert.match(render(),/data-id="author"/);
  search('fotografia analogica');
  assert.match(render(),/data-id="text"/);
  assert.doesNotMatch(render(),/data-id="other"/);
  vm.runInContext("state.groupNewsGroup='favorites/all';state.groupNewsUnseenOnly=true",context);
  search('trilha');
  assert.match(render(),/data-id="text"/);
  assert.doesNotMatch(render(),/data-id="(?:other|seen)"|data-action="mark-group-news-list"/);
  assert.match(render(),/Limpe a busca/);
  assert.match(vm.runInContext('renderGroupNews(true)',context),/data-id="other"/);
  search('sem resultados');
  assert.match(render(),/Nenhuma publicação corresponde à busca/);
  assert.match(render(),/data-action="clear-group-news-filters">Limpar filtros/);
  await vm.runInContext("onAction({dataset:{action:'clear-group-news-filters'}})",context);
  assert.deepEqual(Array.from(vm.runInContext('[state.groupNewsSearch,state.groupNewsGroup,state.groupNewsUnseenOnly,state.groupNewsLimit]',context)),['','',false,20]);
  assert.match(render(),/data-id="other"/);
  assert.match(render(),/data-action="mark-group-news-list"/);
});

test('marking the news list captures only the current scope and preserves newer posts', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.groupNewsReadsLoaded=true;state.tab='groups';state.groupView='news';
    state.groups=['art','books','photo'].map(id=>({id,name:id,members:['reader']}));
    state.pinnedGroupIds=new Set(['art','books']);state.groupNewsGroup='favorites/all';
    state.posts=[
      {id:'a',groupId:'art',createdAt:15,userId:'author'},{id:'b',groupId:'books',createdAt:16,userId:'author'},
      {id:'p',groupId:'photo',createdAt:17,userId:'author'}
    ];
    const writes=[];
    firebase={doc:(_db,...path)=>path.at(-1),runTransaction:async (_db,work)=>{
      state.posts.push({id:'new',groupId:'art',createdAt:30,userId:'author'});
      await work({get:async()=>({data:()=>undefined}),set:(id,data)=>writes.push([id,data.seenThrough])});
    }};
    render=()=>{};showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('renderGroupNews()',context),/Marcar lista como vista \(2\)/);
  await vm.runInContext("onAction({dataset:{action:'mark-group-news-list'}})",context);
  assert.equal(vm.runInContext('JSON.stringify(writes)',context),'[["art",15],["books",16]]');
  vm.runInContext("state.groupNewsReads=new Map(writes);state.groupNewsUnseenOnly=true",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/Marcar lista como vista \(1\)/);
  assert.equal(vm.runInContext("groupUnreadNews().get('photo').count",context),1);
});

test('group navigation badge counts unread posts from joined groups and opens the unseen list', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.groupNewsReadsLoaded=true;
    state.groups=[{id:'one',members:['reader']},{id:'two',members:['reader']},{id:'left',members:[]}];
    state.groupNewsReads.set('one',10);
    state.posts=[
      {groupId:'one',createdAt:15,userId:'author'},{groupId:'two',createdAt:16,userId:'author'},
      {groupId:'left',createdAt:17,userId:'author'},{groupId:'one',createdAt:10,userId:'author'},
      {groupId:'one',createdAt:18,userId:'reader'}
    ];
    state.groupNewsGroup='favorites/all';
    render=()=>{};
  `,context);
  assert.equal(vm.runInContext('groupNewsNavCount()',context),2);
  for(const render of ['renderSidebar','renderBottomNav']){
    const html=vm.runInContext(`${render}(groupNewsNavCount())`,context);
    assert.match(html,/data-action="tab" data-tab="groups"/);
    assert.match(html,/data-action="open-unseen-group-news" aria-label="Abrir 2 publicações não vistas dos meus grupos">2/);
    assert.doesNotMatch(vm.runInContext(`${render}(0)`,context),/open-unseen-group-news/);
  }
  assert.match(vm.runInContext('renderBottomNav(120)',context),/>99\+<\/button>/);
  await vm.runInContext("onAction({dataset:{action:'open-unseen-group-news'}})",context);
  assert.equal(vm.runInContext("state.tab+' '+state.groupView",context),'groups news');
  assert.equal(vm.runInContext('state.groupNewsUnseenOnly',context),true);
  assert.equal(vm.runInContext('state.groupNewsGroup',context),'');
});

test('unseen group news combines with favorites and individual groups using the read marker', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    state.groupNewsReadsLoaded=true;state.pinnedGroupsLoaded=true;
    state.groupNewsReads.set('art',15);
    state.pinnedGroupIds.add('art');
    state.groups=[{id:'art',name:'Arte',members:['reader']},{id:'books',name:'Livros',members:['reader']}];
    state.posts=[
      {id:'seen',content:'Vista',groupId:'art',createdAt:15,userId:'author'},
      {id:'new-art',content:'Arte nova',groupId:'art',createdAt:21,userId:'author'},
      {id:'new-books',content:'Livro novo',groupId:'books',createdAt:22,userId:'author'},
      {id:'mine',content:'Minha',groupId:'art',createdAt:23,userId:'reader'}
    ];
    state.groupNewsLimit=40;
    render=()=>{};
  `,context);
  const action=name=>vm.runInContext(`onAction({dataset:{action:'${name}'}})`,context);
  const list=()=>vm.runInContext('renderGroupNews()',context);
  await action('toggle-group-news-unseen');
  assert.equal(vm.runInContext('state.groupNewsLimit',context),20);
  assert.match(list(),/data-action="toggle-group-news-unseen" aria-pressed="true"/);
  assert.match(list(),/data-id="new-books"[\s\S]*data-id="new-art"/);
  assert.doesNotMatch(list(),/data-id="(?:seen|mine)"/);
  handlers.change({target:{id:'group-news-group',value:'favorites/all'}});
  assert.match(list(),/data-id="new-art"/);
  assert.doesNotMatch(list(),/data-id="new-books"/);
  handlers.change({target:{id:'group-news-group',value:'books'}});
  assert.match(list(),/data-id="new-books"/);
  assert.doesNotMatch(list(),/data-id="new-art"/);
  vm.runInContext("state.groupNewsReads.set('books',22)",context);
  assert.match(list(),/Nenhuma publicação não vista neste grupo/);
  assert.match(vm.runInContext('renderGroupNews(true)',context),/data-id="mine"/);
  await action('open-group-news');
  assert.match(list(),/data-action="toggle-group-news-unseen" aria-pressed="false"/);
  assert.match(list(),/data-id="seen"/);
});

test('group news can show just favorites without filtering the home preview', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    state.pinnedGroupsLoaded=true;
    state.groups=[
      {id:'art',name:'Arte',members:['reader']},
      {id:'books',name:'Leitura',members:['reader']},
      {id:'photo',name:'Fotografia',members:['reader']},
      {id:'left',name:'Outro grupo',members:[]}
    ];
    state.pinnedGroupIds=new Set(['books','photo','left']);
    state.posts=[
      {id:'recent',groupId:'photo',content:'Recent',createdAt:2},
      {id:'other',groupId:'art',content:'Other',createdAt:4},
      {id:'older',groupId:'books',content:'Older',createdAt:1},
      {id:'former',groupId:'left',content:'Former',createdAt:8}
    ];
    state.groupNewsLimit=40;
    render=()=>{};
  `,context);
  handlers.change({target:{id:'group-news-group',value:'favorites/all'}});
  const favorites=vm.runInContext('renderGroupNews()',context);
  assert.match(favorites,/<option value="favorites\/all" selected>Só favoritos<\/option>/);
  assert.match(favorites,/data-id="recent"[\s\S]*data-id="older"/);
  assert.doesNotMatch(favorites,/data-id="(?:other|former)"/);
  assert.equal(vm.runInContext('state.groupNewsLimit',context),20);
  assert.match(vm.runInContext('renderGroupNews(true)',context),/data-id="other"/);
  vm.runInContext("state.posts=state.posts.filter(post=>post.groupId==='art')",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/Ainda não há publicações nos seus grupos favoritos/);
  vm.runInContext("state.pinnedGroupIds=new Set(['left'])",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/fixe um grupo em Minhas comunidades/);
});

test('group news lists the newest posts from joined groups and opens the full list', async () => {
  const handlers={},context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    state.profile={name:'Leitora',hobbies:[]};
    state.groups=[
      {id:'photo',name:'Fotografia <local>',members:['reader']},
      {id:'books',name:'Leitura',members:['reader']},
      {id:'other',name:'Outro grupo',members:['visitor']}
    ];
    state.blockedIds=['blocked'];
    const entry=(id,groupId,createdAt,userId='author')=>({id,groupId,createdAt,userId,content:id});
    state.posts=[
      entry('old','photo',1),entry('next','photo',20),entry('third','books',15),entry('global',null,100),
      {...entry('media','books',30),content:'',photoUrl:'https://example.test/photo.jpg'},
      entry('unjoined','other',99),entry('blocked-post','photo',98,'blocked')
    ];
    render=()=>{};
  `,context);
  const home=vm.runInContext('renderGroupNews(true)',context);
  assert.match(home,/data-id="media"[\s\S]*data-id="next"[\s\S]*data-id="third"/);
  assert.match(home,/Fotografia &lt;local&gt;/);
  assert.match(home,/>Foto<\/p>/);
  assert.doesNotMatch(home,/data-id="(?:old|unjoined|global|blocked-post)"/);
  assert.match(home,/data-action="open-group-news">Ver todas/);
  await vm.runInContext("onAction({dataset:{action:'open-group-news'}})",context);
  assert.equal(vm.runInContext("state.tab+' '+state.groupView",context),'groups news');
  const full=vm.runInContext('renderGroups()',context);
  assert.match(full,/data-value="news" aria-pressed="true"/);
  assert.match(full,/data-action="comments" data-id="old"/);
  assert.match(full,/Por grupo<select class="select" id="group-news-group"/);
  assert.doesNotMatch(full,/<option value="other"/);
  handlers.change({target:{id:'group-news-group',value:'books'}});
  const filtered=vm.runInContext('renderGroupNews()',context);
  assert.match(filtered,/<option value="books" selected>Leitura<\/option>/);
  assert.match(filtered,/data-id="media"[\s\S]*data-id="third"/);
  assert.doesNotMatch(filtered,/data-id="(?:next|old)"/);
  assert.match(vm.runInContext('renderGroupNews(true)',context),/data-id="next"/);
  vm.runInContext("state.posts=state.posts.filter(post=>post.groupId!=='books')",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/Ainda não há publicações para mostrar neste grupo/);
  await vm.runInContext("onAction({dataset:{action:'open-group-news'}})",context);
  assert.equal(vm.runInContext('state.groupNewsGroup',context),'');
  vm.runInContext("state.posts=Array.from({length:21},(_,i)=>entry('post-'+i,'photo',i))",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/more-group-news/);
  await vm.runInContext("onAction({dataset:{action:'more-group-news'}})",context);
  assert.match(vm.runInContext('renderGroupNews()',context),/data-id="post-0"/);
  assert.doesNotMatch(vm.runInContext('renderGroupNews()',context),/more-group-news/);
  vm.runInContext("state.groups=[]",context);
  assert.equal(vm.runInContext('renderGroupNews(true)',context),'');
});

test('video transcript reads the caption track without playing, and timestamps seek the player', async () => {
  const context=appContext();
  vm.runInContext(`
    const cues=[
      {startTime:5.25,getCueAsHTML:()=>({textContent:'Primeiro trecho <exemplo>'})},
      {startTime:3661,getCueAsHTML:()=>({textContent:'Último trecho'})}
    ];
    const track={mode:'disabled',cues};
    const video={paused:true,currentTime:0,querySelector:()=>({track}),focus(){this.focused=true;}};
    const transcript={hidden:true};
    const status={textContent:''};
    const panel={querySelector:selector=>({'[data-video-transcript]':transcript,'[data-transcript-status]':status,video}[selector])};
    const toggle={parentElement:panel,dataset:{},setAttribute(_name,value){this.expanded=value;}};
    const marker={closest:()=>panel,dataset:{time:'5.25'}};
  `,context);
  await vm.runInContext('toggleVideoTranscript(toggle)',context);
  const html=vm.runInContext('transcript.innerHTML',context);
  assert.match(html,/data-time="5.25" aria-label="Ir para 00:05 no vídeo"/);
  assert.match(html,/Primeiro trecho &lt;exemplo&gt;/);
  assert.match(html,/1:01:01/);
  assert.equal(vm.runInContext('toggle.expanded',context),'true');
  assert.equal(vm.runInContext('track.mode',context),'hidden');
  vm.runInContext('seekVideoTranscript(marker)',context);
  assert.equal(vm.runInContext('video.currentTime',context),5.25);
  assert.equal(vm.runInContext('video.paused && video.focused',context),true);
  await vm.runInContext('toggleVideoTranscript(toggle)',context);
  assert.equal(vm.runInContext('transcript.hidden',context),true);
  assert.equal(vm.runInContext('toggle.expanded',context),'false');
  vm.runInContext('video.error=true',context);
  await vm.runInContext('toggleVideoTranscript(toggle)',context);
  assert.doesNotMatch(vm.runInContext('transcript.innerHTML',context),/seek-video-transcript/);
});

test('shared media renders direct HTTPS images and videos and survives a media-only draft', () => {
  const context=appContext(),stored=new Map();
  context.localStorage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)};
  const html=vm.runInContext(`
    state.user={uid:'reader'};state.modal='compose';
    const media={photoUrl:'https://example.test/photo.jpg',videoUrl:'https://example.test/video.mp4'};
    savePostDraft({dataset:{draftKey:postDraftKey()},elements:{
      content:{value:''},hobby:{value:'Arte'},format:{value:''},photoUrl:{value:media.photoUrl},videoUrl:{value:media.videoUrl},
      photoDescription:{value:'Lua crescente'},videoDescription:{value:'Como localizar a Lua'},
      captionsUrl:{value:'https://example.test/legendas.vtt'}
    }});
    renderProfileMedia(media)+renderSharedMedia(readPostDraft(postDraftKey()),'na publicação');
  `,context);
  assert.equal((html.match(/<img src="https:\/\/example\.test\/photo\.jpg"/g)||[]).length,2);
  assert.equal((html.match(/<video src="https:\/\/example\.test\/video\.mp4" controls playsinline/g)||[]).length,2);
  assert.match(html,/alt="Lua crescente"/);
  assert.match(html,/Resumo do vídeo: Como localizar a Lua/);
  assert.match(html,/data-url="https:\/\/example\.test\/legendas\.vtt"/);
  assert.equal(vm.runInContext("renderSharedMedia({photoUrl:'https://user:pass@example.test/photo.jpg',videoUrl:'javascript:alert(1)'},'na publicação')",context),'');
});

test('event reminder preferences retain the default and can independently enable each day', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'guest'};state.notificationSettingsLoaded=true;state.modal='notification-settings';
    state.events=[
      {id:'same-day',title:'Encontro hoje',date:today(),time:'14:00',attendees:['guest']},
      {id:'next-day',title:'Encontro amanhã',date:tomorrow(),time:'15:00',attendees:['guest']},
      {id:'cancelled',title:'Cancelado',date:today(),attendees:['guest'],cancelled:true,createdBy:'host',scheduleChangedAt:{toMillis:()=>50}}
    ];
    firebase={doc:(_db,...path)=>path.join('/'),setDoc:async(ref,patch,options)=>{state.preferenceWrite={ref,patch,options};}};
    showToast=()=>{};
  `,context);
  const notices=()=>vm.runInContext("notificationItems().filter(item=>item.type==='event-reminder').map(item=>item.readKey).sort().join(',')",context);
  assert.equal(notices(),'event-reminder:next-day');
  assert.match(vm.runInContext('renderNotificationSettings()',context),/aria-pressed="true" data-action="set-event-reminders" data-value="eve"/);
  await vm.runInContext("onAction({dataset:{action:'set-event-reminders',value:'both'}})",context);
  assert.equal(vm.runInContext('state.preferenceWrite.ref.endsWith("/guest/notificationSettings/main")&&state.preferenceWrite.options.merge',context),true);
  assert.equal(vm.runInContext('state.preferenceWrite.patch.eventReminders',context),'both');
  vm.runInContext("state.notificationSettings.eventReminders='both'",context);
  assert.equal(notices(),'event-reminder-today:same-day,event-reminder:next-day');
  assert.match(vm.runInContext('renderNotifications()',context),/Hoje: Encontro hoje · às 14:00/);
  vm.runInContext("state.notificationSettings.eventReminders='day'",context);
  assert.equal(notices(),'event-reminder-today:same-day');
  vm.runInContext("state.notificationSettings.eventReminders='off'",context);
  assert.equal(notices(),'');
  assert.match(vm.runInContext('renderNotifications()',context),/Evento confirmado cancelado/);
  assert.match(vm.runInContext('renderTodayEvents()',context),/Encontro hoje/);
});

test('today on the home page orders confirmed events and shows their relevant shortcuts', () => {
  const context=appContext();
  const html=vm.runInContext(`
    state.user={uid:'guest'};
    const todayEvent={date:'2099-01-01',attendees:['guest']};
    state.events=[
      {...todayEvent,id:'remote',title:'Estudo online',time:'16:00',format:'online',revision:1},
      {...todayEvent,id:'park',title:'Encontro na praça',time:'13:00',location:'Praça Central'},
      {...todayEvent,id:'early',title:'Caminhada cedo',time:'07:00'},
      {...todayEvent,id:'cancelled',title:'Encontro cancelado',time:'12:00',cancelled:true},
      {...todayEvent,id:'waiting',title:'Sem confirmação',time:'12:00',attendees:[]},
      {...todayEvent,id:'tomorrow',title:'Outro dia',date:'2099-01-02'}
    ];
    state.homeEventRooms.set('remote',{revision:1,url:'https://meet.example.test/today'});
    renderTodayEvents(new Date(2099,0,1,9))
  `,context);
  assert.match(html,/Caminhada cedo[\s\S]*Encontro na praça<\/strong><span class="pill">Próximo encontro[\s\S]*Como chegar[\s\S]*Estudo online[\s\S]*https:\/\/meet\.example\.test\/today[^>]*>Entrar no encontro/);
  assert.doesNotMatch(html,/Encontro cancelado|Sem confirmação|Outro dia/);
  assert.doesNotMatch(vm.runInContext("state.events[0].revision=2;renderTodayEvents(new Date(2099,0,1,9))",context),/meet\.example/);
});

test('the feed reminds confirmed attendees about active events tomorrow using the current details', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'guest'};
    state.events=[
      {id:'e',title:'Caminhada confirmada',date:'2099-01-01',time:'14:30',location:'Biblioteca nova',attendees:['guest']},
      {id:'other',title:'Sem confirmação',date:'2099-01-01',attendees:['another']},
      {id:'cancelled',title:'Inativo',date:'2099-01-01',attendees:['guest'],cancelled:true},
      {id:'later',title:'Mais tarde',date:'2099-01-02',attendees:['guest']}
    ];
    renderEventReminders(tomorrow(new Date(2098,11,31,23)))
  `, context);
  assert.match(markup, /Caminhada confirmada/);
  assert.match(markup, /14:30 · Biblioteca nova/);
  assert.match(markup, /data-action="view-event" data-id="e"/);
  assert.doesNotMatch(markup, /Sem confirmação|Inativo|Mais tarde/);
  assert.equal(vm.runInContext(`state.events[0].cancelled=true;renderEventReminders('2099-01-01')`, context), '');
});

test('the organizer can repeat a finished event with a new date and fresh confirmations', async () => {
  const handlers = {};
  const context = appContext(handlers);
  context.writes = [];
  context.opened = [];
  const organizer = vm.runInContext(`
    state.user={uid:'owner'};
    state.groups=[{id:'group',name:'Fotografia',hobby:'Fotografia',members:['owner']}];
    state.events=[{id:'old',groupId:'group',createdBy:'owner',title:'Caminhada',date:'2000-01-01',time:'10:00',
      hobby:'Fotografia',location:'Praça pública',description:'Encontro do grupo',attendees:['owner','guest'],revision:1}];
    state.selectedEvent='old';state.modal='event-detail';renderModal()
  `, context);
  assert.match(organizer, /data-action="repeat-event"/);
  assert.match(vm.runInContext('eventCard(state.events[0], true)', context), /data-action="repeat-event"[^>]*>Criar nova edição/);
  assert.doesNotMatch(vm.runInContext('eventCard(state.events[0], true, true)', context), /data-action="repeat-event"/);
  assert.doesNotMatch(vm.runInContext("eventCard({...state.events[0],cancelled:true}, true)", context), /data-action="repeat-event"/);
  assert.doesNotMatch(vm.runInContext(`state.user={uid:'guest'};renderModal()`, context), /data-action="repeat-event"/);
  assert.doesNotMatch(vm.runInContext('eventCard(state.events[0], true)', context), /data-action="repeat-event"/);
  await vm.runInContext(`state.user={uid:'owner'};onAction({dataset:{action:'repeat-event',id:'old'}})`, context);
  const form = vm.runInContext('renderModal()', context);
  assert.match(form, /value="Caminhada"/);
  assert.match(form, /value="Praça pública"/);
  assert.match(form, /Encontro do grupo/);
  assert.doesNotMatch(form, /2000-01-01|10:00/);
  context.FormData = function () { return Object.entries({
    title:'Caminhada',date:'2099-05-09',time:'14:30',hobby:'Fotografia',location:'Praça pública',description:'Encontro do grupo'
  }); };
  vm.runInContext(`
    closeModal=()=>{};setTab=()=>{};showToast=()=>{};openEventDetail=id=>opened.push(id);
    firebase={collection:()=> 'events',addDoc:(_path,value)=>{writes.push(value);return {id:'new'};}};
  `, context);
  await handlers.submit({target:{id:'event-form'},preventDefault(){}});
  const newEvent = context.writes[0];
  assert.equal(newEvent.groupId, 'group');
  assert.equal(newEvent.date, '2099-05-09');
  assert.deepEqual([...newEvent.attendees], ['owner']);
  assert.equal('revision' in newEvent, false);
  assert.deepEqual(context.opened, ['new']);
  assert.equal(vm.runInContext('state.events[0].attendees.length', context), 2);
});

test('only the organizer sees the feedback summary and confirmed guests can answer after the event date', () => {
  const context = appContext();
  const organizer = vm.runInContext(`
    state.user={uid:'owner'};
    const ended={id:'e',createdBy:'owner',date:'2000-01-01',attendees:['guest']};
    state.eventFeedback={id:'e',entries:[{id:'guest',attended:true,comment:'<b>Repetir</b>'}]};
    renderEventFeedback(ended)
  `, context);
  assert.match(organizer, /Resumo privado/);
  assert.match(organizer, /1 declarou que compareceu/);
  assert.match(organizer, /&lt;b&gt;Repetir&lt;\/b&gt;/);
  const guest = vm.runInContext(`state.user={uid:'guest'};renderEventFeedback(ended)`, context);
  assert.match(guest, /Você compareceu/);
  assert.doesNotMatch(guest, /Resumo privado/);
  assert.equal(vm.runInContext(`state.user={uid:'stranger'};renderEventFeedback(ended)`, context), '');
  assert.equal(vm.runInContext(`state.user={uid:'guest'};renderEventFeedback({...ended,date:'2099-01-01'})`, context), '');
  assert.equal(vm.runInContext(`renderEventFeedback({...ended,cancelled:true})`, context), '');
});

test('the completed event puts recorded arrivals and private feedback in the same organizer panel', () => {
  const context = appContext();
  const organizer = vm.runInContext(`
    state.user={uid:'owner'};
    state.selectedEvent='ended';state.modal='event-detail';
    state.events=[{id:'ended',title:'Oficina',createdBy:'owner',date:'2000-01-01',attendees:['owner','guest']}];
    state.eventCheckins={eventId:'ended',present:new Set(['guest'])};
    state.eventFeedback={id:'ended',entries:[{id:'guest',attended:false,comment:'Levar mais material'}]};
    renderModal()
  `, context);
  assert.match(organizer, /Resumo pós-evento[\s\S]*Confirmações registradas<\/dt><dd><strong>2[\s\S]*Check-ins registrados<\/dt><dd><strong>1/);
  assert.match(organizer, /Resumo privado[\s\S]*1 declarou que não compareceu[\s\S]*Levar mais material/);
  assert.equal((organizer.match(/Resumo privado/g)||[]).length, 1);
  const guest = vm.runInContext("state.user={uid:'guest'};renderModal()", context);
  assert.match(guest, /Você compareceu/);
  assert.doesNotMatch(guest, /Resumo pós-evento|Check-ins registrados|Resumo privado/);
});

test('event invitations wait for login and display participation before the calendar action', () => {
  const context = appContext();
  context.window.location = {hash:'#event=e',pathname:'/HobbyHub/',origin:'https://example.test'};
  vm.runInContext(`state.eventsLoaded=true;openLinkedContent()`, context);
  assert.equal(vm.runInContext('state.modal', context), null);
  const guest = vm.runInContext(`
    state.user={uid:'guest'};state.groups=[{id:'g',name:'Fotografia',members:[]}];
    state.events=[{id:'e',groupId:'g',title:'Caminhada',date:'2099-01-01',time:'10:30',attendees:[]}];
    openLinkedContent();renderModal()
  `, context);
  assert.match(guest, /Caminhada/);
  assert.match(guest, /Participar da comunidade/);
  assert.doesNotMatch(guest, /data-action="event-calendar"/);
  const joined = vm.runInContext(`state.groups[0].members.push('guest');state.events[0].attendees.push('guest');renderModal()`, context);
  assert.match(joined, /Adicionar ao calendário/);
  assert.equal((joined.match(/data-action="event-calendar"/g)||[]).length,1);
  assert.match(vm.runInContext('eventCard(state.events[0])',context),/Adicionar ao calendário/);
});

test('event cards separate viewing confirmed attendance from cancelling it in details', () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};
    state.groups=[{id:'photo',name:'Fotografia',members:['reader']}];
    const encounter={id:'walk',title:'Caminhada',groupId:'photo',date:'2099-01-01',
      time:'16:00',format:'in-person',location:'Parque Municipal',capacity:5,attendees:['reader'],waitlist:[]};
  `);
  assert.match(run('eventCard(encounter)'), /Presencial[\s\S]*16:00[\s\S]*Fotografia[\s\S]*data-action="view-event"[^>]*>Ver minha presença/);
  assert.doesNotMatch(run('eventCard(encounter)'), /data-action="rsvp"/);
  assert.match(run('eventCard(encounter,false,true)'), /Data e horário[\s\S]*Local[\s\S]*Disponibilidade[\s\S]*data-action="rsvp"[^>]*>Cancelar presença/);
  assert.match(run("eventCard({...encounter,format:'online',attendees:[],capacity:0},false,true)"), /Online[\s\S]*Entrar na lista de espera/);
});

test('event cards and details link only to an in-person destination', () => {
  const context=appContext();
  const location='Praça São José, 12 & 14';
  context.event={id:'e',title:'Caminhada',date:'2099-01-01',location,attendees:[]};
  const card=vm.runInContext('eventCard(event)',context);
  assert.match(card,/target="_blank" rel="noopener noreferrer">Como chegar/);
  const href=card.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&');
  const directions=new URL(href);
  assert.equal(directions.origin,'https://www.google.com');
  assert.equal(directions.pathname,'/maps/dir/');
  assert.equal(directions.searchParams.get('api'),'1');
  assert.equal(directions.searchParams.get('destination'),location);
  assert.match(vm.runInContext("state.events=[event];state.selectedEvent='e';state.modal='event-detail';renderModal()",context),/Como chegar/);
  for(const location of ['', 'Evento on-line', 'Local a combinar', 'Endereço a confirmar', 'Google Meet', 'https://meet.example.test/sala']){
    context.event={...context.event,location};
    assert.doesNotMatch(vm.runInContext('eventCard(event)',context),/Como chegar/);
  }
  assert.equal(vm.runInContext("eventDirectionsLink({location:'Praça da Sé',cancelled:true})",context),'');
});

test('event format filters include legacy labels and room links require confirmation', () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'guest'};state.eventFilter='all';state.eventFormat='online';
    const online={id:'e',title:'Encontro virtual',format:'online',location:'Online',attendees:['guest']};
    state.events=[online,{id:'p',title:'Encontro no parque',format:'in-person',location:'Parque'},
      {id:'legacy',title:'Reunião antiga',location:'Google Meet'}];
    state.eventRoom={id:'e',url:'https://meet.example.test/room'};
  `,context);
  const agenda=vm.runInContext('renderEvents()',context);
  assert.match(agenda,/Encontro virtual[\s\S]*Reunião antiga/);
  assert.doesNotMatch(agenda,/Encontro no parque|https:\/\/meet\.example/);
  assert.match(vm.runInContext('renderEventRoom(online)',context),/href="https:\/\/meet\.example\.test\/room"[^>]*>Entrar no encontro/);
  assert.equal(vm.runInContext("online.attendees=[];renderEventRoom(online)",context),'');
  assert.equal(vm.runInContext("validEventRoomUrl('javascript:alert(1)')",context),false);
});

test('online event time zones preserve the same instant across local dates, conflicts and calendar exports', () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',hostname:'example.test'};
  vm.runInContext(`
    state.user={uid:'guest'};
    const event={id:'brasilia',format:'online',title:'Conversa',date:'2026-11-25',time:'19:00',endTime:'20:00',timeZone:'America/Sao_Paulo'};
    const manaus={...event,id:'manaus',timeZone:'America/Manaus',time:'18:30',endTime:'19:00',attendees:['guest']};
    state.events=[event,manaus];
  `,context);
  assert.equal(vm.runInContext('new Date(eventTimeInstant(event)).toISOString()',context),'2026-11-25T22:00:00.000Z');
  assert.equal(vm.runInContext('conflictingEvents(event).map(item=>item.id).join()',context),'manaus');
  const file=vm.runInContext('calendarFile(event)',context);
  assert.match(file,/DTSTART:20261125T220000Z\r\nDTEND:20261125T230000Z/);
  const expected=new Date('2026-11-26T02:30:00Z');
  context.expected=expected;
  assert.equal(vm.runInContext(`viewerEventSchedule({...event,time:'23:30',endTime:''}).date`,context),vm.runInContext('localDateKey(expected)',context));
  assert.equal(vm.runInContext(`viewerEventSchedule({...event,time:'23:30',endTime:''}).time`,context),expected.toTimeString().slice(0,5));
});

test('dismissing and restoring an invitation only changes its personal inbox marker', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='events';state.eventFilter='invites';
    state.events=[{id:'walk',title:'Caminhada',date:'2099-05-07',time:'10:30'}];
    state.receivedEventInvites={limit:25,entries:[{id:'message',peer:'peer',thread:{id:'peer_reader'},invitation:{id:'walk'}}]};
    showToast=()=>{};
    firebase={doc:(_db,...parts)=>parts.join('/'),
      setDoc:async(path,data)=>{state.dismissWrite={path,data};state.dismissedEventInviteIds.add('peer_reader:message');},
      deleteDoc:async path=>{state.restoredPath=path;state.dismissedEventInviteIds.clear();}};
  `,context);
  assert.match(vm.runInContext('renderEvents()',context),/Dispensar convite/);
  await vm.runInContext("onAction({dataset:{action:'dismiss-event-invite',id:'message',value:'peer'}})",context);
  assert.match(vm.runInContext('state.dismissWrite.path',context),/members\/reader\/dismissedEventInvites\/peer_reader:message$/);
  assert.doesNotMatch(vm.runInContext('renderEvents()',context),/Caminhada/);
  await vm.runInContext("onAction({dataset:{action:'filter-dismissed-event-invites',value:'dismissed'}})",context);
  const dismissed=vm.runInContext('renderEvents()',context);
  assert.match(dismissed,/Caminhada[\s\S]*Restaurar convite/);
  assert.doesNotMatch(dismissed,/data-action="rsvp"/);
  await vm.runInContext("onAction({dataset:{action:'restore-event-invite',id:'message',value:'peer'}})",context);
  assert.equal(vm.runInContext('state.restoredPath===state.dismissWrite.path',context),true);
  assert.match(vm.runInContext('renderEvents()',context),/Nenhum convite dispensado/);
});

test('the event inbox lists only received invitations and puts upcoming unanswered events first', async () => {
  const handlers={};
  const context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};state.tab='events';state.eventFilter='invites';
    state.threads=[{id:'peer_reader',participants:['reader','peer'],names:{peer:'Lia'}}];
    state.events=[
      {id:'done',title:'Confirmado',date:'2099-05-01',time:'12:00',attendees:['reader']},
      {id:'later',title:'Mais tarde',date:'2099-05-09',time:'12:00',attendees:[]},
      {id:'early',title:'Mais cedo',date:'2099-05-03',time:'12:00',attendees:[]},
      {id:'sent',title:'Meu convite',date:'2099-05-01',time:'12:00'}
    ];
    firebase={collection:(_db,...parts)=>parts.join('/'),orderBy:value=>value,startAt:value=>value,endBefore:value=>value,
      query:(path,...constraints)=>({path,constraints}),
      getDocs:async query=>{
        if(!query.path.endsWith('/peer_reader/messages')||query.constraints[1]!==eventChatPrefix||query.constraints[2]!=='Convite para evento:!')throw Error('Consulta incorreta');
        return {docs:state.events.map((event,index)=>({id:event.id+'-msg',
          data:()=>({senderId:event.id==='sent'?'reader':'peer',text:eventChatMessage(event),createdAt:100-index})}))};
      }};
  `,context);
  await vm.runInContext('loadEventInvitations()',context);
  const html=vm.runInContext('renderEvents()',context);
  assert.match(html,/Mais cedo[\s\S]*Mais tarde[\s\S]*Confirmado/);
  assert.match(html,/Enviado por Lia/);
  assert.match(html,/data-action="open-event-invitation-chat" data-id="early-msg" data-value="peer"/);
  assert.match(html,/data-action="rsvp" data-value="invitation" data-id="early"/);
  assert.doesNotMatch(html,/Meu convite/);
  handlers.input({target:{id:'received-event-invite-search',value:'MAIS CEDO'}});
  assert.match(vm.runInContext('renderEvents()',context),/Mais cedo/);
  assert.doesNotMatch(vm.runInContext('renderEvents()',context),/Mais tarde/);
  handlers.input({target:{id:'received-event-invite-search',value:'lia'}});
  await vm.runInContext("onAction({dataset:{action:'filter-event-invite-status',value:'confirmed'}})",context);
  assert.match(vm.runInContext('renderEvents()',context),/Presença confirmada/);
  assert.doesNotMatch(vm.runInContext('renderEvents()',context),/Mais cedo|Mais tarde/);
  vm.runInContext("state.events.find(event=>event.id==='later').waitlist=['reader']",context);
  await vm.runInContext("onAction({dataset:{action:'filter-event-invite-status',value:'waitlist'}})",context);
  assert.match(vm.runInContext('renderEvents()',context),/Mais tarde[\s\S]*Na lista de espera/);
  await vm.runInContext("onAction({dataset:{action:'event-filter',value:'sent-invites'}})",context);
  const sent=vm.runInContext('renderEvents()',context);
  assert.match(sent,/Enviado para Lia[\s\S]*Meu convite/);
  assert.match(sent,/data-action="open-event-invitation-chat" data-id="sent-msg" data-value="peer"/);
  assert.doesNotMatch(sent,/Mais cedo|Mais tarde|data-action="rsvp"/);
  handlers.input({target:{id:'sent-event-invite-search',value:'outra pessoa'}});
  assert.match(vm.runInContext('renderEvents()',context),/Nenhum convite encontrado/);
  handlers.input({target:{id:'sent-event-invite-search',value:'LIA'}});
  assert.match(vm.runInContext('renderEvents()',context),/Meu convite/);
});

test('shared events list private invitations in recent order with current statuses and source shortcuts', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};state.chatMode='direct';state.chatTarget={uid:'peer',name:'Lia'};
    state.events=[
      {id:'walk',title:'Caminhada',date:'2099-05-07',time:'10:30',attendees:['reader']},
      {id:'photo',title:'Fotografia',date:'2099-05-08',time:'09:00',waitlist:['reader']},
      {id:'music',title:'Música',date:'2099-05-09',time:'19:00',cancelled:true}
    ];
    state.directMessages=[
      {id:'older',text:eventChatMessage(state.events[0]),createdAt:1,senderId:'reader'},
      {id:'waiting',text:eventChatMessage(state.events[1]),createdAt:2,senderId:'peer'},
      {id:'cancelled',text:eventChatMessage(state.events[2]),createdAt:3,senderId:'peer'},
      {id:'removed',text:eventChatMessage(state.events[0]),createdAt:4,senderId:'reader',deletedAt:{}},
      {id:'plain',text:'Um comentário comum',createdAt:5,senderId:'peer'}
    ];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'toggle-shared-direct-events'}})",context);
  const panel=vm.runInContext('renderMessages()',context);
  assert.match(panel,/Música[\s\S]*Cancelado[\s\S]*Fotografia[\s\S]*Na lista de espera[\s\S]*Caminhada[\s\S]*Presença confirmada/);
  assert.match(panel,/data-action="view-event" data-id="walk"/);
  assert.match(panel,/data-action="jump-direct-message" data-id="older"/);
  assert.doesNotMatch(panel,/Um comentário comum|data-id="removed"/);
  await vm.runInContext("onAction({dataset:{action:'jump-direct-message',id:'older'}})",context);
  assert.equal(vm.runInContext('state.directEventLimit',context),0);
  assert.equal(vm.runInContext('state.directHistoryAnchor',context),'older');
});

test('received event invitations offer confirmation or a waitlist without removing existing participation', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'reader'};
    state.events=[{id:'walk',title:'Caminhada',date:'2099-05-07',time:'10:30',attendees:[]}];
    const invite=eventChatMessage(state.events[0]);
    const card=()=>renderDirectMessageText(invite,true);
    firebase={doc:()=>({}),arrayUnion:uid=>uid,updateDoc:async()=>{state.events[0].attendees=['reader'];}};
    showToast=()=>{};
  `,context);
  assert.match(vm.runInContext('card()',context),/data-action="rsvp"[^>]*>Confirmar presença/);
  await vm.runInContext("onAction({dataset:{action:'rsvp',id:'walk',value:'invitation'}})",context);
  assert.match(vm.runInContext('card()',context),/Presença confirmada/);
  assert.doesNotMatch(vm.runInContext('card()',context),/data-action="rsvp"/);
  await vm.runInContext("onAction({dataset:{action:'rsvp',id:'walk',value:'invitation'}})",context);
  assert.match(vm.runInContext('card()',context),/Presença confirmada/);
  const full=vm.runInContext("Object.assign(state.events[0],{capacity:1,attendees:['other'],waitlist:[]});card()",context);
  assert.match(full,/Entrar na lista de espera/);
  assert.match(vm.runInContext("state.events[0].waitlist=['reader'];card()",context),/Na lista de espera/);
  assert.doesNotMatch(vm.runInContext("state.events[0].cancelled=true;card()",context),/data-action="rsvp"/);
});

test('event chat invitations show the event and use only eligible private conversations', async () => {
  const context=appContext();
  vm.runInContext(`
    state.user={uid:'owner'};
    state.events=[{id:'walk',title:'Caminhada <local>',date:'2099-05-07',time:'10:30',roomUrl:'https://private.example/join'}];
    state.selectedEvent='walk';state.modal='event-detail';
    state.members=[{uid:'peer',name:'Ana'},{uid:'restricted',name:'Contato bloqueado'}];
    state.threads=[
      {id:'owner_peer',participants:['owner','peer']},
      {id:'owner_restricted',participants:['owner','restricted']}
    ];
    state.blockedIds=['restricted'];
  `,context);
  await vm.runInContext("onAction({dataset:{action:'share-event-in-chat'}})",context);
  const modal=vm.runInContext('renderModal()',context);
  assert.match(modal,/event-chat-share-form/);
  assert.match(modal,/data-id="peer" aria-pressed="false"[^>]*>Ana/);
  assert.doesNotMatch(modal,/Contato bloqueado/);
  const card=vm.runInContext('renderDirectMessageText(eventChatMessage(state.events[0]))',context);
  assert.match(card,/Caminhada &lt;local&gt;/);
  assert.match(card,/10:30/);
  assert.match(card,/data-action="view-event" data-id="walk"/);
  assert.doesNotMatch(card,/private\.example/);
  const foreign=vm.runInContext('renderDirectMessageText("Convite para evento: Caminhada\\nhttps://foreign.example/#event=walk")',context);
  assert.doesNotMatch(foreign,/<a |<button/);
});

test('multiple event invitations retry only failed recipients with the same message identifier', async () => {
  const handlers={};
  const context=appContext(handlers);
  vm.runInContext(`
    state.user={uid:'owner'};
    state.events=[{id:'walk',title:'Caminhada'}];
    state.selectedEvent='walk';state.modal='event-detail';
    state.threads=[
      {id:'ana_owner',participants:['owner','ana'],names:{ana:'Ana'}},
      {id:'joao_owner',participants:['owner','joao'],names:{joao:'João'}}
    ];
    const writes=[];
    let allowed=false,sequence=0;
    firebase={collection:(_db,...path)=>path.join('/'),doc:path=>path+'/'+(++sequence),
      query:path=>path,orderBy:()=>null,startAt:()=>null,endBefore:()=>null,getDocsFromServer:async()=>({docs:[]}),
      setDoc:async target=>{writes.push(target);if(target.includes('joao_owner')&&!allowed)throw Error('denied');},
      getDoc:async()=>({data:()=>undefined})};
  `,context);
  await vm.runInContext("onAction({dataset:{action:'share-event-in-chat'}})",context);
  await vm.runInContext("onAction({dataset:{action:'select-event-chat-recipient',id:'ana'}})",context);
  handlers.input({target:{id:'event-chat-share-search',value:'JOAO'}});
  assert.doesNotMatch(vm.runInContext('renderModal()',context),/data-id="ana"/);
  assert.match(vm.runInContext('renderModal()',context),/1 selecionada/);
  await vm.runInContext("onAction({dataset:{action:'select-event-chat-recipient',id:'joao'}})",context);
  await vm.runInContext('sendEventChatInvites()',context);
  const partial=vm.runInContext('renderModal()',context);
  assert.match(partial,/Enviados para Ana/);
  assert.match(partial,/Envio pendente para João/);
  await vm.runInContext("allowed=true;onAction({dataset:{action:'retry-event-chat-share'}})",context);
  assert.equal(vm.runInContext('writes.length',context),3);
  assert.equal(vm.runInContext('writes[1]===writes[2]',context),true);
  assert.match(vm.runInContext('renderModal()',context),/Enviados para Ana, João/);
  const previous=vm.runInContext('renderModal()',context);
  assert.match(previous,/Já convidado/);
  assert.doesNotMatch(previous,/data-action="select-event-chat-recipient"/);
  await vm.runInContext("onAction({dataset:{action:'prepare-event-invite-resend',id:'ana'}})",context);
  assert.match(vm.runInContext('renderModal()',context),/Reenviar o convite para Ana\?/);
  assert.equal(vm.runInContext('writes.length',context),3);
  await vm.runInContext("onAction({dataset:{action:'confirm-event-invite-resend',id:'ana'}})",context);
  assert.equal(vm.runInContext('writes.length',context),4);
  assert.equal(vm.runInContext('writes[0]!==writes[3]',context),true);
});

test('Google Calendar prefills the confirmed event and keeps the private room URL in HobbyHub', () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',hostname:'example.test'};
  vm.runInContext(`
    state.user={uid:'reader'};
    const event={id:'e',title:'Foto & vídeo',format:'online',date:'2099-05-07',time:'23:30',
      timeZone:'America/Sao_Paulo',roomUrl:'https://private.example/join',attendees:['reader']};
  `,context);
  const html=vm.runInContext('googleCalendarButton(event)',context);
  const url=new URL(html.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'));
  assert.equal(url.origin,'https://calendar.google.com');
  assert.equal(url.searchParams.get('action'),'TEMPLATE');
  assert.equal(url.searchParams.get('text'),'Foto & vídeo');
  assert.equal(url.searchParams.get('dates'),'20990508T023000Z/20990508T033000Z');
  assert.equal(url.searchParams.get('location'),'Online');
  assert.equal(url.searchParams.get('details'),'https://example.test/HobbyHub/#event=e');
  assert.doesNotMatch(html,/private\.example/);
  assert.equal(vm.runInContext('googleCalendarButton({...event,attendees:[]})',context),'');
  assert.equal(vm.runInContext('googleCalendarButton({...event,cancelled:true})',context),'');
});

test('calendar data includes the clean event link and escapes user text', () => {
  const context = appContext();
  context.window.location = {pathname:'/HobbyHub/',origin:'https://example.test',hostname:'example.test',search:'?utm_source=test'};
  const event = {id:'e',title:'Foto, vídeo; encontro',description:'Linha 1\n'+ 'ç'.repeat(80),location:'Praça',date:'2099-05-07',time:'10:30',endTime:'11:30',revision:2};
  context.event = event;
  const file = vm.runInContext(`calendarFile(event,new Date('2026-11-21T10:00:00Z'))`, context);
  assert.match(file, /DTSTART:20990507T103000/);
  assert.match(file, /DTEND:20990507T113000/);
  assert.doesNotMatch(vm.runInContext("calendarFile({...event,endTime:''})",context),/DTEND/);
  assert.match(file, /DTSTAMP:20261121T100000Z/);
  assert.match(file, /UID:e@example.test\r\n/);
  assert.match(file, /SEQUENCE:2\r\n/);
  assert.match(file, /SUMMARY:Foto\\, vídeo\\; encontro/);
  assert.match(file, /LOCATION:Praça/);
  assert.match(file, /URL:https:\/\/example.test\/HobbyHub\/#event=e/);
  assert.doesNotMatch(file, /utm_source/);
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
});

test('sharing from an event card uses the native share menu or copies the same clean link', async () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',search:'?utm_source=test'};
  const shared=[],copied=[];
  context.navigator.share=async data=>shared.push(data);
  context.navigator.clipboard={writeText:async url=>copied.push(url)};
  vm.runInContext(`
    showToast=()=>{};
    state.events=[
      {id:'walk',title:'Caminhada',date:'2099-01-02',time:'10:30'},
      {id:'cancelled',date:'2099-01-02',cancelled:true}
    ];
  `,context);
  const share=()=>vm.runInContext("onAction({dataset:{action:'share-event',id:'walk'}})",context);
  assert.match(vm.runInContext('eventCard(state.events[0])',context),/data-action="share-event"[^>]*>Compartilhar evento/);
  assert.doesNotMatch(vm.runInContext('eventCard(state.events[1])',context),/data-action="share-event"/);
  await share();
  const url='https://example.test/HobbyHub/#event=walk';
  assert.equal(shared[0].url,url);
  assert.equal(shared[0].text,'Caminhada · 02/01/2099 às 10:30');
  context.navigator.share=async()=>{throw Object.assign(new Error(),{name:'AbortError'});};
  await share();
  assert.equal(copied.length,0);
  context.navigator.share=async()=>{throw new Error('Unavailable');};
  await share();
  delete context.navigator.share;
  await share();
  assert.deepEqual(copied,[url,url]);
});

test('the calendar action downloads the confirmed event from its card', async () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',hostname:'example.test'};
  vm.runInContext(`
    state.user={uid:'guest'};
    state.events=[
      {id:'e',title:'Caminhada',location:'Parque',date:'2099-01-01',time:'10:30',attendees:['guest']},
      {id:'other',date:'2099-01-01',time:'10:30',attendees:['other']},
      {id:'invalid',date:'2099-01-01',attendees:['guest']},
      {id:'cancelled',date:'2099-01-01',time:'10:30',cancelled:true,attendees:['guest']}
    ];
    state.downloads=[];downloadCalendar=(file,name)=>state.downloads.push({file,name});
  `,context);
  for(const id of ['other','invalid','cancelled','e']){
    await vm.runInContext(`onAction({dataset:{action:'event-calendar',id:${JSON.stringify(id)}}})`,context);
  }
  assert.equal(vm.runInContext('state.downloads.length',context),1);
  assert.equal(vm.runInContext('state.downloads[0].name',context),'evento-hobbyhub.ics');
  assert.match(vm.runInContext('state.downloads[0].file',context),/DTSTART:20990101T103000[\s\S]*SUMMARY:Caminhada[\s\S]*LOCATION:Parque[\s\S]*URL:https:\/\/example.test\/HobbyHub\/#event=e/);
});

test('weekly calendar exports confirmed, scheduled events in one file', () => {
  const context=appContext();
  context.window.location={pathname:'/HobbyHub/',origin:'https://example.test',hostname:'example.test'};
  const file=vm.runInContext(`
    state.user={uid:'reader'};
    const days=eventWeek(new Date(2099,0,7,12),0);
    const event={id:'first',title:'Oficina',location:'Biblioteca',date:localDateKey(days[0]),time:'14:00',attendees:['reader']};
    state.events=[event,{...event,id:'second',date:localDateKey(days[6]),time:'09:00'},
      {...event,id:'cancelled',cancelled:true},{...event,id:'saved',attendees:['other']},
      {...event,id:'bad',time:'25:00'},{...event,id:'later',date:'2099-03-01'}];
    calendarEventsFile(exportableWeekEvents(days),new Date('2026-11-23T10:00:00Z'))
  `,context);
  assert.equal((file.match(/BEGIN:VCALENDAR/g)||[]).length,1);
  assert.equal((file.match(/BEGIN:VEVENT/g)||[]).length,2);
  assert.match(file,/UID:first@example.test[\s\S]*UID:second@example.test/);
  assert.match(file,/LOCATION:Biblioteca/);
  assert.match(file,/URL:https:\/\/example.test\/HobbyHub\/#event=first/);
  assert.doesNotMatch(file,/UID:(cancelled|saved|bad|later)@/);
});

test('event notices show schedule changes and only reach confirmed members with unseen revisions', () => {
  const context = appContext();
  const initial = vm.runInContext(`
    state.user={uid:'guest'};state.eventReadsLoaded=true;
    state.events=[
      {id:'e',title:'Caminhada',date:'2099-01-01',time:'14:30',location:'Praça',revision:1,attendees:['guest'],
       previousSchedule:{date:'2099-01-01',time:'10:00',location:'Praça',revision:1}},
      {id:'other',title:'Sem confirmação',date:'2099-01-01',revision:2,attendees:['another']}
    ];
    renderEventNotices()
  `, context);
  assert.match(initial, /Horário alterado de 10:00 para 14:30/);
  assert.doesNotMatch(initial, /Sem confirmação/);
  assert.equal(vm.runInContext(`state.eventReads.set('e',1);renderEventNotices()`, context), '');
  assert.match(vm.runInContext(`state.events[0].revision=2;state.events[0].cancelled=true;renderEventNotices()`, context), /Evento cancelado/);
});

test('an event notice stays unread until the server confirms the receipt', async () => {
  const context = appContext();
  let confirmWrite;
  context.pendingWrite = new Promise(resolve => { confirmWrite = resolve; });
  vm.runInContext(`
    state.user={uid:'guest'};
    state.events=[{id:'e',revision:1,attendees:['guest']}];
    firebase={doc:()=> 'receipt',setDoc:()=>pendingWrite};
  `, context);
  const opening = vm.runInContext(`onAction({dataset:{action:'view-event-notice',id:'e'}})`, context);
  assert.equal(vm.runInContext("state.eventReads.has('e')", context), false);
  confirmWrite();
  await opening;
  assert.equal(vm.runInContext("state.eventReads.get('e')", context), 1);
});

test('organizer controls are private and cancelled event links remain readable', () => {
  const context = appContext();
  const setup = `
    state.user={uid:'owner'};state.modal='event-detail';state.selectedEvent='e';
    state.events=[{id:'e',createdBy:'owner',title:'Caminhada',date:'2099-01-01',time:'10:30',attendees:['owner','guest'],revision:1}];
    renderModal()
  `;
  const organizer = vm.runInContext(setup, context);
  assert.match(organizer, /data-action="edit-event"/);
  assert.match(organizer, /Baixar calendário atualizado/);
  const guest = vm.runInContext(`state.user={uid:'guest'};renderModal()`, context);
  assert.doesNotMatch(guest, /data-action="(?:edit|cancel)-event"/);
  const cancelled = vm.runInContext(`state.events[0].cancelled=true;renderModal()`, context);
  assert.match(cancelled, /Evento cancelado/);
  assert.match(cancelled, /disabled>Cancelado/);
  assert.match(cancelled, /Copiar link do evento/);
  assert.doesNotMatch(cancelled, /data-action="event-calendar"/);
});

test('community events appear in their group with member-only confirmation', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'member'};
    state.selectedGroup='g';state.modal='group-detail';
    state.groups=[{id:'g',name:'Fotografia',members:['member']}];
    state.events=[
      {id:'e',groupId:'g',title:'Caminhada do grupo',date:'2099-01-01'},
      {id:'other',groupId:'x',title:'Evento de outro grupo',date:'2099-01-01'}
    ];
    renderModal()
  `, context);
  assert.match(markup, /Caminhada do grupo/);
  assert.match(markup, /Confirmar presença/);
  assert.match(markup, /data-action="group-event"/);
  assert.doesNotMatch(markup, /Evento de outro grupo/);
  const visitor = vm.runInContext(`state.user={uid:'visitor'};renderModal()`, context);
  assert.match(visitor, /disabled>Só para membros/);
  assert.doesNotMatch(visitor, /data-action="group-event"/);
});

test('an invited visitor sees Participar before the first-contribution actions', () => {
  const context = appContext();
  context.window.location = {hash:'#group=g'};
  const before = vm.runInContext(`
    state.user={uid:'guest'};state.groupsLoaded=true;state.welcomePending=true;
    state.groups=[{id:'g',name:'Fotografia',createdBy:'owner',members:['owner'],pinnedPostId:'p'}];
    state.posts=[{id:'p',groupId:'g',content:'Conte seu hobby favorito'}];
    openLinkedContent();renderModal()
  `, context);
  assert.match(before, /Participe desta comunidade/);
  assert.doesNotMatch(before, /data-action="introduce-group"/);
  assert.equal(vm.runInContext('state.welcomePending', context), false);
  const after = vm.runInContext(`state.groups[0].members.push('guest');renderModal()`, context);
  assert.match(after, /Responder à publicação fixada/);
  assert.match(after, /data-action="introduce-group"/);
});

test('a new member without an invitation sees matching groups and can skip to the feed', () => {
  const context = appContext();
  context.window.location = {hash:''};
  const first = vm.runInContext(`
    state.user={uid:'new'};state.profile={location:'Santos, SP',hobbies:['Leitura']};
    state.groups=[
      {id:'outside',name:'Clube de outra cidade',location:'Campinas',hobby:'Games'},
      {id:'matching',name:'Leitura em Santos',location:'Santos',hobby:'Leitura'},
      {id:'already',name:'Grupo já seguido',location:'Santos',hobby:'Leitura',members:['new']}
    ];
    state.groupsLoaded=true;state.welcomePending=true;
    openLinkedContent();renderModal()
  `, context);
  assert.match(first, /Boas-vindas ao HobbyHub/);
  assert.match(first, /Pular e ir ao feed/);
  assert.ok(first.indexOf('Leitura em Santos') < first.indexOf('Clube de outra cidade'));
  assert.doesNotMatch(first, /Grupo já seguido/);
  assert.equal(vm.runInContext("state.modal=null;openLinkedContent();state.modal", context), null);
});

test('a community invitation waits for sign-in and opens the intended group without query parameters', () => {
  const context = appContext();
  context.window.location = { pathname:'/HobbyHub/',origin:'https://example.test',hash:'#group=g_123',search:'?utm_source=chatgpt.com' };
  vm.runInContext(`state.groups=[{id:'g_123'}];state.groupsLoaded=true;openLinkedContent()`, context);
  assert.equal(vm.runInContext('state.modal', context), null);
  vm.runInContext(`state.user={uid:'member'};state.groupsLoaded=false;openLinkedContent()`, context);
  assert.equal(vm.runInContext('state.modal', context), null);
  vm.runInContext(`state.groupsLoaded=true;openLinkedContent()`, context);
  assert.equal(vm.runInContext('state.selectedGroup', context), 'g_123');
  assert.equal(vm.runInContext('state.modal', context), 'group-detail');
  assert.equal(vm.runInContext(`contentLink('group','g_123')`, context), 'https://example.test/HobbyHub/#group=g_123');
});

test('a pinned group post appears once and only the creator sees pin controls', () => {
  const context = appContext();
  const owner = vm.runInContext(`
    state.user={uid:'owner',emailVerified:true};
    state.selectedGroup='g';
    state.modal='group-detail';
    state.groups=[{id:'g',name:'Fotógrafos',createdBy:'owner',members:['owner'],pinnedPostId:'pinned'}];
    state.posts=[{id:'new',groupId:'g',content:'Mais recente'},{id:'pinned',groupId:'g',content:'Boas-vindas ao grupo'}];
    renderModal()
  `, context);
  assert.equal([...owner.matchAll(/Boas-vindas ao grupo/g)].length, 1);
  assert.ok(owner.indexOf('Boas-vindas ao grupo') < owner.indexOf('Mais recente'));
  assert.match(owner,/data-action="group-post"[\s\S]*data-action="open-hobbyhub-now"[\s\S]*id="group-conversations"[\s\S]*Mais recente[\s\S]*id="group-activities"[\s\S]*Ver enquetes[\s\S]*Próximos eventos[\s\S]*Apresentações/);
  assert.match(owner, /data-action="unpin-group-post"/);
  const member = vm.runInContext(`state.user={uid:'visitor'};renderModal()`, context);
  assert.match(member, /Publicação fixada/);
  assert.doesNotMatch(member,/data-action="(?:group-post|open-hobbyhub-now|group-polls)"/);
  assert.doesNotMatch(member, /data-action="(?:un)?pin-group-post"/);
});

test('unread navigation counts conversations and highlights each one in the list', () => {
  const context = appContext();
  const list = vm.runInContext(`
    state.user={uid:'a'};
    state.threads=[{id:'a_b',participants:['a','b']},{id:'a_c',participants:['a','c']}];
    state.latestInboundAt.set('a_b',200);state.latestInboundAt.set('a_c',300);
    state.privateReadAt.set('a_c',300);
    renderMessages()
  `, context);
  assert.match(list, /chat-unread"[^>]+data-id="b"/);
  assert.doesNotMatch(list, /chat-unread"[^>]+data-id="c"/);
  const badges = vm.runInContext('renderSidebar() + renderBottomNav()', context);
  assert.equal([...badges.matchAll(/1 conversa não lida/g)].length, 2);
  assert.equal(vm.runInContext("state.privateReadAt.set('a_b',200);unreadBadge('messages')", context), '');
});

test('mobile navigation links directly to Events and marks it as the current page', () => {
  const context=appContext();
  const mobile=vm.runInContext("state.tab='events';renderBottomNav()",context);
  assert.match(mobile,/data-action="tab" data-tab="events" aria-current="page"[^>]*>[\s\S]*?<span>Eventos<\/span>/);
  assert.equal((mobile.match(/aria-current="page"/g)||[]).length,1);
  assert.equal((mobile.match(/<button/g)||[]).length,7);
  assert.deepEqual([...mobile.matchAll(/data-tab="([^"]+)"/g)].map(match=>match[1]),
    ['home','explore','events','groups','messages','profile']);
});

test('read markers advance to received messages only when the private chat is visible', async () => {
  const context = appContext();
  context.writes = [];
  vm.runInContext(`
    state.user={uid:'a'};state.chatTarget={uid:'b'};
    state.tab='messages';state.chatMode='direct';
    state.directMessages=[{senderId:'b',createdAt:200},{senderId:'a',createdAt:400}];
    document.visibilityState='hidden';render=()=>{};db={};
    firebase={doc:()=> 'marker',runTransaction:async(_db,operation)=>operation({
      get:async()=>({data:()=>({lastReadAt:100})}),set:(_path,marker)=>writes.push(marker.lastReadAt)
    })};
  `, context);
  await vm.runInContext('markOpenConversationRead()', context);
  assert.deepEqual(context.writes, []);
  await vm.runInContext("document.visibilityState='visible';markOpenConversationRead()", context);
  assert.deepEqual(context.writes, [200]);
  assert.equal(vm.runInContext("state.privateReadAt.get('a_b')", context), 200);
});

test('reports only the selected private message', async () => {
  const handlers = {};
  const context = appContext(handlers);
  context.FormData = function () { return [['reason', 'Outro'], ['details', 'Contexto opcional']]; };
  context.writes = [];
  vm.runInContext(`
    state.user={uid:'a'};
    state.chatTarget={uid:'b'};
    state.directMessages=[
      {id:'selected',senderId:'b',text:'Mensagem selecionada'},
      {id:'other',senderId:'b',text:'Mensagem que deve permanecer privada'}
    ];
    render=()=>{};
    closeModal=()=>{};
    showToast=()=>{};
    firebase={collection:()=> 'reports', addDoc:(_path,report)=>{writes.push(report);}};
    openReport('privateMessage','selected');
  `, context);
  await handlers.submit({target:{id:'report-form'},preventDefault(){}});
  assert.equal(context.writes.length, 1);
  const report = context.writes[0];
  assert.equal(report.targetId, 'selected');
  assert.equal(report.targetText, 'Mensagem selecionada');
  assert.equal(report.parentId, 'a_b');
  assert.doesNotMatch(JSON.stringify(report), /Mensagem que deve permanecer privada/);
});

test('blocked private conversations keep the history and hide the composer', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'a'};
    state.chatMode='direct';
    state.chatTarget={uid:'b',name:'Pessoa'};
    state.directMessages=[{text:'Mensagem anterior'}];
    state.blockedIds=['b'];
    renderMessages()
  `, context);
  assert.match(markup, /Mensagem anterior/);
  assert.match(markup, /data-action="unblock-member"/);
  assert.doesNotMatch(markup, /id="message-form"/);
});

test('Explorar combines hobby and city filters', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    state.user={uid:'a'};
    state.profile={hobbies:['Fotografia'],location:'Nova Friburgo, RJ'};
    state.members=[
      {uid:'b',name:'Persona compatível',hobbies:['Fotografia'],location:'Nova Friburgo - RJ'},
      {uid:'c',name:'Pessoa de outra cidade',hobbies:['Fotografia'],location:'Petrópolis'},
      {uid:'d',name:'Pessoa de outro hobby',hobbies:['Leitura'],location:'Nova Friburgo'}
    ];
    state.exploreCity='nova friburgo';state.exploreHobby='fotografia';
    state.homeBlocksLoaded=true; // fixture represents the loaded block-list snapshot
    renderExplore()
  `, context);
  assert.match(markup, /Persona compatível/);
  assert.match(markup, /Também gosta de Fotografia/);
  assert.doesNotMatch(markup, /Pessoa de outra cidade|Pessoa de outro hobby/);
});

test('community discovery keeps its filters and the shared search when switching categories', async () => {
  const handlers = {};
  const context = appContext(handlers);
  const run = code => vm.runInContext(code, context);
  run(`
    state.user={uid:'a'};state.tab='explore';
    state.groups=[
      {id:'photo',name:'Câmera aberta',hobby:'Fotografia',members:[]},
      {id:'reading',name:'Clube dos livros',hobby:'Leitura',members:[]},
      {id:'joined',name:'Trilhas em grupo',hobby:'Natureza',members:['a']}
    ];
  `);
  await run("onAction({dataset:{action:'explore-view',value:'communities'}})");
  handlers.change({target:{id:'explore-community-hobby',value:'fotografia'}});
  assert.match(run('renderExplore()'), /Câmera aberta/);
  assert.doesNotMatch(run('renderExplore()'), /Clube dos livros/);
  handlers.input({target:{id:'explore-search',value:'livros',matches:()=>true}});
  assert.match(run('renderExplore()'), /Nenhum grupo encontrado/);
  assert.match(run('renderExplore()'), /Remover filtro de Hobby: Fotografia/);
  await run("onAction({dataset:{action:'explore-view',value:'posts'}})");
  assert.match(run('renderExplore()'), /id="explore-search"[^>]*value="livros"/);
  await run("onAction({dataset:{action:'explore-view',value:'communities'}})");
  assert.match(run('renderExplore()'), /Remover filtro de Hobby: Fotografia/);
  await run("onAction({dataset:{action:'remove-explore-filter',id:'explore-community-hobby'}})");
  assert.match(run('renderExplore()'), /Clube dos livros/);
  assert.equal(run('state.search'),'livros');
  assert.match(run('renderGroupPreview(state.groups[0])'), /HH-COMMUNITY-01\.webp.*\n[\s\S]*data-action="join-group"/);
  assert.match(run("state.search='';renderGroups()"), /data-action="view-group" data-id="joined"[^>]*>Abrir comunidade/);
});

test('profile views expose shared hobbies, public posts and the right account controls', async () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'me',emailVerified:true};
    state.profile={name:'Alex',hobbies:['Fotografia']};
    state.members=[{uid:'lia',name:'Lia',hobbies:['FOTOGRAFIA','Leitura'],photoUrl:'https://example.test/foto.jpg'}];
    state.viewUser='lia';state.modal='person';render=()=>{};
    state.posts=[{id:'public',userId:'lia',content:'Publicação do feed'},{id:'group',userId:'lia',groupId:'mine',content:'Publicação da comunidade'}];
  `);
  assert.match(run('renderModal()'), /Interesses em comum[\s\S]*FOTOGRAFIA[\s\S]*Conversar/);
  assert.match(run('renderModal()'), /Publicação do feed/);
  assert.doesNotMatch(run('renderModal()'), /Publicação da comunidade|foto\.jpg/);
  await run("onAction({dataset:{action:'profile-view',scope:'person',value:'media'}})");
  assert.match(run('renderModal()'), /foto\.jpg/);
  await run("onAction({dataset:{action:'profile-view',scope:'person',value:'testimonials'}})");
  assert.match(run('renderModal()'), /data-draft-key="testimonial:lia"/);
  run("state.modal=null;state.tab='profile'");
  assert.match(run('renderProfile()'), /Editar perfil/);
  await run("onAction({dataset:{action:'profile-view',scope:'own',value:'testimonials'}})");
  assert.match(run('renderProfile()'), /id="received-testimonials"/);
});

test('profile media renders HTTPS files and rejects unsafe protocols', () => {
  const context = appContext();
  const markup = vm.runInContext(`
    renderProfileMedia({photoUrl:'https://example.test/foto.jpg',videoUrl:'https://example.test/video.mp4'})
  `, context);
  assert.match(markup, /<img src="https:\/\/example.test\/foto.jpg"/);
  assert.match(markup, /<video src="https:\/\/example.test\/video.mp4"/);
  assert.equal(vm.runInContext(`renderProfileMedia({photoUrl:'javascript:alert(1)',videoUrl:'http://example.test/video.mp4'})`, context), '');
});

test('publication search combines keywords, hobby and community and opens the matching post', async () => {
  const handlers = {};
  const context = appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    state.tab='explore';state.exploreView='posts';
    state.groups=[{id:'film',name:'Clube da Fotografia'},{id:'other',name:'Outro grupo'}];
    state.posts=[
      {id:'wanted',content:'Uma câmera analógica',groupId:'film',hobby:'Fotografia'},
      {id:'other-group',content:'Outra câmera analógica',groupId:'other',hobby:'Fotografia'},
      {id:'other-hobby',content:'Um livro sobre câmera analógica',groupId:'film',hobby:'Leitura'},
      {id:'other-text',content:'Técnicas digitais',groupId:'film',hobby:'Fotografia'}
    ];
    state.search='  ANALOGICA   camera ';
  `, context);
  handlers.change({target:{id:'post-search-hobby',value:'fotografia'}});
  handlers.change({target:{id:'post-search-group',value:'film'}});
  const markup = vm.runInContext('renderExplore()', context);
  assert.match(markup, /1 resultado/);
  assert.match(markup, /data-action="comments" data-id="wanted">.*Abrir publicação/);
  assert.doesNotMatch(markup, /data-id="other-(?:group|hobby|text)"/);
  vm.runInContext("openComments=id=>{state.selectedPost=id;}", context);
  await vm.runInContext("onAction({dataset:{action:'comments',id:'wanted'}})", context);
  assert.equal(vm.runInContext('state.selectedPost', context), 'wanted');
  handlers.input({target:{id:'explore-search',value:'inexistente',matches:()=>true}});
  assert.match(vm.runInContext('renderExplore()', context), /Nenhuma publicação encontrada/);
});

test('publication search includes older results and resets pagination when a filter changes', async () => {
  const handlers = {};
  const context = appContext(handlers);
  vm.runInContext(`
    state.user={uid:'reader'};
    state.tab='explore';state.exploreView='posts';
    state.posts=Array.from({length:125},(_,i)=>({id:'post-'+i,content:i===124?'Filme raro':'Filme',hobby:'Fotografia'}));
  `, context);
  const initial = vm.runInContext('renderExplore()', context);
  assert.match(initial, /125 resultados/);
  assert.doesNotMatch(initial, /data-id="post-20"/);
  await vm.runInContext("onAction({dataset:{action:'more-post-results'}})", context);
  assert.match(vm.runInContext('renderExplore()', context), /data-id="post-20"/);
  handlers.change({target:{id:'post-search-hobby',value:'fotografia'}});
  assert.doesNotMatch(vm.runInContext('renderExplore()', context), /data-id="post-20"/);
  handlers.input({target:{id:'explore-search',value:'filme raro',matches:()=>true}});
  assert.match(vm.runInContext('renderExplore()', context), /data-id="post-124"/);
});

test('global chat and city chat show distinct messages, including older local messages', () => {
  const context = appContext();
  const local = vm.runInContext(`
    state.profile={location:'Nova Friburgo, RJ'};
    state.messages=[
      {text:'Mensagem antiga da cidade',location:'Nova Friburgo'},
      {text:'Mensagem de outra cidade',location:'Petrópolis'},
      {text:'Mensagem para todos',scope:'global',location:'Nova Friburgo'}
    ];
    renderMessages()
  `, context);
  assert.match(local, /Mensagem antiga da cidade/);
  assert.doesNotMatch(local, /Mensagem de outra cidade|Mensagem para todos/);
  const global = vm.runInContext(`state.chatMode='global';renderMessages()`, context);
  assert.match(global, /Mensagem para todos/);
  assert.doesNotMatch(global, /Mensagem antiga da cidade|Mensagem de outra cidade/);
});

for (const replacementText of ['Olá!', 'Próxima mensagem']) {
  test(`handles a replaced message form containing "${replacementText}" after sending`, async () => {
    const submitHandler = {};
    const context = appContext(submitHandler);
    context.FormData = function () { return [['message', 'Olá!']]; };
    const key = 'message-form:user-a:global';
    const form = {id:'message-form',dataset:{draftKey:key},elements:{message:{value:'Olá!'}}};
    const current = {dataset:{draftKey:key},elements:{message:{value:replacementText}}};
    let finishSending;
    context.sending = new Promise(resolve => { finishSending = resolve; });
    context.writes = [];
    vm.runInContext(`
      state.user={uid:'user-a'};state.chatMode='global';render=()=>{};db={};
      firebase={collection:()=> 'messages', addDoc:(_target,payload)=>{writes.push(payload);return sending;}};
    `, context);
    context.document.getElementById = () => form;
    const submission = submitHandler.submit({target:form,preventDefault(){}});
    context.document.getElementById = () => current;
    finishSending();
    await submission;
    assert.equal(current.elements.message.value, replacementText === 'Olá!' ? '' : replacementText);
    assert.equal(context.writes[0].scope, 'global');
    assert.equal(context.writes.length, 1);
  });
}

test('escapes untrusted text before HTML rendering', () => {
  const context = appContext();
  assert.equal(vm.runInContext(`esc('<img src=x onerror="alert(1)">')`, context),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
});

test('search normalization handles diacritics and whitespace', () => {
  const context = appContext();
  assert.equal(vm.runInContext(`norm('  Fotógrafos  DA  Serra ')`, context),
    'fotografos da serra');
});

test('login offers password recovery without password field on reset screen', () => {
  const context = appContext();
  const login = vm.runInContext(`state.authMode='login';renderAuth()`, context);
  const reset = vm.runInContext(`state.authMode='reset';renderAuth()`, context);
  assert.match(login, /data-action="forgot-password"/);
  assert.match(reset, /id="reset-form"/);
  assert.match(reset, /name="email"/);
  assert.doesNotMatch(reset, /name="password"/);
});

test('direct message thread ID is stable for either participant order', () => {
  const context = appContext();
  assert.equal(vm.runInContext(`threadId('user-b','user-a')`, context),
    vm.runInContext(`threadId('user-a','user-b')`, context));
});

for (const exists of [false,true]) {
  test(exists ? 'does not overwrite an existing chat' : 'creates a new chat once', async()=>{
    const context = appContext();
    context.writes = [];
    vm.runInContext(`
      state.user={uid:'user-a'};
      state.profile={name:'Alice',location:'Brasil'};
      state.members=[{uid:'user-b',name:'Bruno'}];
      render=()=>{};
      db={};
      firebase={
        doc:(_db,...parts)=>parts.join('/'),
        collection:()=>({}),
        onSnapshot:()=>()=>{},
        runTransaction:async(_db,callback)=>callback({
          get:async path=>({exists:()=>!path.includes('/privateUnread/')&&${exists}}),
          set:(...args)=>writes.push(args)
        })
      };
    `, context);
    await vm.runInContext(`startDirect('user-b')`, context);
    assert.equal(context.writes.length, exists?0:1);
    assert.equal(vm.runInContext('state.chatMode',context),'direct');
  });
}

test('opens a conversation while a follow is awaiting confirmation', async () => {
  const context = appContext();
  let confirmFollow;
  context.followWrite = new Promise(resolve => { confirmFollow = resolve; });
  vm.runInContext(`
    state.user={uid:'user-a'};
    state.profile={name:'Alice'};
    state.members=[{uid:'user-b',name:'Bruno'}];
    render=()=>{};
    showToast=()=>{};
    db={};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),
      collection:()=>({}),
      onSnapshot:()=>()=>{},
      setDoc:()=>followWrite,
      runTransaction:async(_db,callback)=>callback({
        get:async()=>({exists:()=>false}),
        set:()=>{}
      })
    };
  `, context);
  const follow = vm.runInContext(`onAction({dataset:{action:'follow',id:'user-b'}})`, context);
  try {
    assert.equal(vm.runInContext('state.updatingFollow', context), true);
    await vm.runInContext(`onAction({dataset:{action:'open-dm',id:'user-b'}})`, context);
    assert.equal(vm.runInContext('state.chatTarget?.uid', context), 'user-b');
  } finally {
    confirmFollow();
    await follow;
  }
});

test('local feed matches a city even with state suffix, but not a different city',()=>{
 const context=appContext();
 assert.equal(vm.runInContext(`state.profile={location:'Nova Friburgo, RJ'};locate('NOVA FRIBURGO - Rio de Janeiro')`,context),true);
 assert.equal(vm.runInContext(`locate('Petrópolis, RJ')`,context),false);
});
test('post card includes a share action for valid public posts',()=>{
 const context=appContext();
 const markup=vm.runInContext(`postCard({id:'abc123',userId:'other',content:'Olá!',hobby:'Leitura',location:'Brasil',likes:[]})`,context);
 assert.match(markup,/data-action="share-post"/);
 assert.match(markup,/data-id="abc123"/);
});

test('a masked profile can join its local room using its private city', async () => {
  const context=appContext();
  const writes=[], reads=[];
  Object.assign(context,{writes,reads});
  await vm.runInContext(`
    state.user={uid:'reader'};
    state.profile={location:'Brasil'};
    protectedLocalChat=true;
    db={};
    showToast=()=>{};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),
      getDoc:async path=>{
        reads.push(path);
        return {data:()=>path.endsWith('/preferences/city')?{location:'Nova Friburgo'}:{cityId:'3303401'}};
      },
      setDoc:async(path,data)=>writes.push([path,data.cityId])
    };
    requestPilotRoom();
  `,context);
  assert.equal(reads.length,2);
  assert.match(reads[0],/adolescentProtection\/reader\/preferences\/city$/);
  assert.match(reads[1],/localChatCities\/Nova Friburgo$/);
  assert.equal(writes.length,1);
  assert.match(writes[0][0],/localChatMemberships\/reader$/);
  assert.equal(writes[0][1],'3303401');
});

test('new profiles publish Brasil and save their city only in the same private batch', async () => {
  const context=appContext();
  const writes=[];
  context.writes=writes;
  const profile=await vm.runInContext(`
    state.pendingSignup={name:'Ana',location:'Nova Friburgo'};
    db={};
    firebase={
      doc:(_db,...parts)=>parts.join('/'),
      getDoc:async()=>({exists:()=>false}),
      writeBatch:()=>({set:(path,data)=>writes.push([path,data]),commit:async()=>{}})
    };
    ensureMember({uid:'reader'});
  `,context);
  assert.equal(profile.location,'Brasil');
  assert.equal(writes.length,2);
  assert.equal(writes[0][1].location,'Brasil');
  assert.equal(writes[1][1].location,'Nova Friburgo');
  assert.ok(writes[1][0].endsWith('/reader/preferences/city'));
});

test('Explore ranks new communities by hobby and visible activity, with search preserving joined results', () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.exploreView='communities';
    state.profile={hobbies:['Fotografia']};
    state.blockedIds=['hidden'];
    state.groups=[
      {id:'recent',name:'Clube do Livro',hobby:'Leitura',members:[]},
      {id:'photo',name:'Clube de Fotografia',hobby:'fotografia',members:[]},
      {id:'joined',name:'Clube em que já estou',hobby:'Fotografia',members:['reader']}
    ];
    state.posts=[
      {id:'photo-post',groupId:'photo',userId:'member',createdAt:now()-2000,content:'Fotografia analógica'},
      {id:'latest',groupId:'recent',userId:'member',createdAt:now()-1000,photoUrl:'https://example.test/photo.jpg'},
      {id:'blocked',groupId:'photo',userId:'hidden',createdAt:now()-1,content:'Texto bloqueado'}
    ];
  `);
  const markup=run('renderExplore()');
  assert.ok(markup.indexOf('Clube de Fotografia')<markup.indexOf('Clube do Livro'));
  assert.match(markup,/Você gosta de fotografia/);
  assert.match(markup,/Fotografia analógica/);
  assert.match(markup,/Última publicação/);
  assert.match(markup,/data-action="join-group" data-id="photo"/);
  assert.doesNotMatch(markup,/Texto bloqueado|Clube em que já estou/);
  assert.equal(run("state.profile.hobbies=[];exploreCommunityRecommendations('')[0].group.id"),'recent');
  assert.match(run("state.search='já estou';renderExplore()"),/Abrir comunidade/);
});

test('verification and password recovery use the canonical HTTPS site', async () => {
  const handlers={}, context=appContext(handlers), links=[];
  context.links=links;
  context.FormData=function(){return [['email','test@example.test']];};
  const run=code=>vm.runInContext(code,context);
  await run(`
    auth={};
    render=()=>{};
    showToast=()=>{};
    firebase={
      sendEmailVerification:async(user,settings)=>links.push(settings.url),
      sendPasswordResetEmail:async(auth,email,settings)=>links.push(settings.url)
    };
    sendAccountVerification({uid:'reader'});
  `);
  await handlers.submit({target:{id:'reset-form'},preventDefault(){}});
  assert.deepEqual(links,['https://www.hobbyhub.app.br/','https://www.hobbyhub.app.br/']);
});

test('contact controls stay hidden until the pilot is enabled', () => {
  const context=appContext();
  const run=code=>vm.runInContext(code,context);
  assert.doesNotMatch(run('state.chatMode=\'direct\';renderMessages()'),/data-action="open-contact-requests"/);
  assert.match(run('contactPilot.enabled=true;state.chatMode=\'direct\';renderMessages()'),/data-action="open-contact-requests"/);
});

test('the audio attachment works on the normal site only in a conversation permitted by the server', async () => {
  const script="state.user={uid:'one'};state.chatMode='direct';state.chatTarget={uid:'two'};";
  const show=ctx=>vm.runInContext('renderMessages()',ctx);
  const normal=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,normal);
  run(script+`
    auth={currentUser:{uid:'one',emailVerified:true,getIdToken:async()=> 'test'}};
    render=()=>{};
    globalThis.fetch=async()=>({ok:false,status:403});
  `);
  await run("refreshPrivateAudioPilot('one_two')");
  assert.doesNotMatch(show(normal),/name="audioFile"/);
  await run(`
    globalThis.fetch=async()=>({ok:true,json:async()=>({enabled:true})});
    refreshPrivateAudioPilot('one_two')
  `);
  assert.match(show(normal),/name="audioFile"/);
  run("state.chatTarget={uid:'other'}");
  assert.doesNotMatch(show(normal),/name="audioFile"/);
});

test('recorded chat audio stays local until submission and releases the microphone when stopped', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  let stopped=0;
  context.navigator.mediaDevices={getUserMedia:async()=>({getTracks:()=>[{stop:()=>stopped++}]})};
  context.MediaRecorder=class {
    static isTypeSupported(type){return type==='audio/webm;codecs=opus';}
    constructor(stream,{mimeType}){this.mimeType=mimeType;this.state='inactive';}
    start(){this.state='recording';}
    stop(){
      this.state='inactive';
      this.ondataavailable({data:new Blob(['test audio'],{type:this.mimeType})});
      this.onstop();
    }
  };
  await run(`
    state.tab='messages';state.user={uid:'one'};state.chatMode='direct';state.chatTarget={uid:'two'};
    privateAudioThread='one_two';render=()=>{};isMobileChatLayout=()=>false;
    startVoiceRecording({})
  `);
  assert.match(run('voiceComposer()'),/Gravando/);
  assert.equal(run('voiceDraft.audio'),undefined);
  await run("onAction({dataset:{action:'stop-voice'}})");
  assert.equal(stopped,1);
  assert.equal(run('voiceDraft.audio.type'),'audio/webm');
  assert.match(run('voiceComposer()'),/Prévia da gravação/);
  await run("onAction({dataset:{action:'discard-voice'}})");
  assert.equal(run('voiceDraft'),null);
});

test('gallery requires the pilot page and a permitted signed-in account', () => {
  const context=appContext({},'https://www.hobbyhub.app.br/?piloto-galeria=1');
  const run=code=>vm.runInContext(code,context);
  run("state.user={uid:'reader'}");
  assert.doesNotMatch(run('sharedMediaFields()'),/name="photoFile"/);
  run("galleryPilotUid='reader'");
  assert.match(run('sharedMediaFields()'),/name="photoFile"/);
  assert.match(run('sharedMediaFields()'),/name="videoFile"/);
  run("state.user={uid:'outside'}");
  assert.doesNotMatch(run('sharedMediaFields()'),/name="photoFile"|name="videoFile"/);
});

test('the normal site offers gallery uploads only after the server opens access', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  await run(`
    state.user={uid:'reader'};
    auth={currentUser:{uid:'reader',emailVerified:true,getIdToken:async()=> 'test'}};
    render=()=>{};
    globalThis.fetch=async()=>({ok:true,json:async()=>({enabled:true,open:false})});
    refreshGalleryPilot('reader')
  `);
  assert.doesNotMatch(run('sharedMediaFields()'),/name="photoFile"/);
  await run(`
    globalThis.fetch=async()=>({ok:true,json:async()=>({enabled:true,open:true})});
    refreshGalleryPilot('reader')
  `);
  assert.match(run('sharedMediaFields()'),/name="photoFile"/);
});

test('the composer keeps selected media and the local draft after an upload failure', async () => {
  const handlers={},context=appContext(handlers,'https://www.hobbyhub.app.br/');
  const stored=new Map();
  context.localStorage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
  context.photo=new File(['image'],'trilha.jpg',{type:'image/jpeg'});
  context.document.querySelector=()=>null;
  context.FormData=class {constructor(){return [['content','Minha trilha'],['hobby','Arte'],['format','text']];}};
  const run=code=>vm.runInContext(code,context);
  run(`
    state.user={uid:'reader'};state.profile={name:'Pessoa',avatar:'🌟'};
    state.groups=[{id:'art',name:'Arte & Trilhas',members:['reader']}];
    galleryPilotUid='reader';render=()=>{};showToast=()=>{};
    state.composingGroup='art';openPostComposer();
    const form={id:'post-form',dataset:{draftKey:postDraftKey()},elements:{
      content:{value:'Minha trilha'},hobby:{value:'Arte'},format:{value:'text'}
    }};
    const uploads=[],posts=[];
    firebase={collection:()=>({}),doc:()=>({id:'first'}),setDoc:async(_doc,post)=>posts.push(post)};
    readGalleryMedia=async data=>{
      uploads.push({photo:data.photoFile,progress:postComposer.progress});
      if(uploads.length===1)throw new Error('O envio foi interrompido.');
      return {photoAsset:'3f22248f-d15b-47cb-b264-c63ca0388034',photoUrl:'',photoDescription:''};
    };
  `);
  assert.match(run('renderModal()'),/Publicando em[\s\S]*Arte &amp; Trilhas/);
  handlers.change({target:{type:'file',name:'photoFile',files:[context.photo],form:run('form')}});
  assert.match(run('renderModal()'),/Trocar foto[\s\S]*Remover foto[\s\S]*trilha.jpg/);
  const submit=()=>handlers.submit({target:run('form'),preventDefault(){}});
  await submit();
  assert.equal(run('posts.length'),0);
  assert.match(run('renderModal()'),/O envio foi interrompido\.[\s\S]*Tentar publicar novamente/);
  assert.equal(run('postComposer.files.photoFile'),context.photo);
  assert.equal(run('readPostDraft(postDraftKey()).content'),'Minha trilha');
  await submit();
  assert.equal(run('uploads[1].photo'),context.photo);
  assert.equal(run('uploads[1].progress'),'Enviando mídia…');
  assert.equal(run('posts[0].groupId'),'art');
  assert.equal(stored.size,0);
  await run("onAction({dataset:{action:'compose'}})");
  assert.match(run('renderModal()'),/Publicando em[\s\S]*Feed geral/);
  assert.equal(run('Object.keys(postComposer.files).length'),0);
});

test('gallery cleanup follows successful writes and preserves current uploads on uncertain failures', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/?piloto-galeria=1');
  const run=code=>vm.runInContext(code,context);
  const requests=[];
  context.requests=requests;
  await run(`
    state.user={uid:'reader'};galleryPilotUid='reader';
    galleryRequest=async(path,request)=>requests.push([request.method,path]);
    const previous={photoAsset:'aaaaaaaa-1111-2222-3333-444444444444',videoAsset:'bbbbbbbb-1111-2222-3333-444444444444'};
    const next={photoAsset:'cccccccc-1111-2222-3333-444444444444'};
    const folder='gallery/reader/profile';
    writeGalleryMedia(folder,previous,next,async()=>requests.push(['saved']),true)
  `);
  assert.deepEqual(requests.map(row=>Array.from(row)),[['saved'],['DELETE','gallery/reader/profile/image/aaaaaaaa-1111-2222-3333-444444444444']]);
  requests.length=0;
  await assert.rejects(run("writeGalleryMedia(folder,previous,next,async()=>{throw Object.assign(new Error('offline'),{code:'unavailable'});},true)"),/offline/);
  assert.equal(requests.length,0);
  await assert.rejects(run("writeGalleryMedia(folder,previous,next,async()=>{throw Object.assign(new Error('denied'),{code:'permission-denied'});},true)"),/denied/);
  assert.deepEqual(requests.map(row=>Array.from(row)),[['DELETE','gallery/reader/profile/image/cccccccc-1111-2222-3333-444444444444']]);
});

test('interrupted gallery uploads are retried after the grace period for their account only', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/?piloto-galeria=1');
  const run=code=>vm.runInContext(code,context);
  const entries=new Map();
  context.localStorage={
    get length(){return entries.size;},
    key:index=>[...entries.keys()][index]??null,
    getItem:key=>entries.get(key)??null,
    setItem:(key,value)=>entries.set(key,value),
    removeItem:key=>entries.delete(key)
  };
  context.setTimeout=()=>0;
  context.clearTimeout=()=>{};
  context.requests=[];
  await assert.rejects(run(`
    state.user={uid:'reader'};galleryPilotUid='reader';
    const interrupted='gallery/reader/profile/image/aaaaaaaa-1111-2222-3333-444444444444';
    const queueKey=interruptedGalleryPrefix+interrupted;
    galleryRequest=async()=>{throw new TypeError('Failed to fetch');};
    uploadGalleryMedia(interrupted,{type:'image/png',file:{size:1,arrayBuffer:async()=>new ArrayBuffer(1)}})
  `),/envio foi interrompido/);
  assert.ok(run('Number(localStorage.getItem(queueKey)) > Date.now()'));
  await run(`
    galleryRequest=async(path,{method})=>{requests.push([method,path]);return {status:502};};
    retryInterruptedGalleryUploads()
  `);
  assert.equal(context.requests.length,0);
  await run("localStorage.setItem(queueKey,'1');state.user={uid:'other'};galleryPilotUid='other';retryInterruptedGalleryUploads()");
  assert.equal(context.requests.length,0);
  await run("state.user={uid:'reader'};galleryPilotUid='reader';retryInterruptedGalleryUploads()");
  assert.equal(run('localStorage.getItem(queueKey)'),'1');
  await run(`
    galleryRequest=async(path,{method})=>{requests.push([method,path]);return {status:409};};
    retryInterruptedGalleryUploads()
  `);
  assert.deepEqual(context.requests.map(row=>Array.from(row)),[
    ['DELETE',run('interrupted')],['DELETE',run('interrupted')]
  ]);
  assert.equal(run('localStorage.getItem(queueKey)'),null);
});

test('mobile gallery imports copy the selected bytes and infer a missing media type', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/');
  const run=code=>vm.runInContext(code,context);
  context.file=new Blob(['test video']);
  context.file.name='Camera.MP4';
  const request=await run(`
    state.user={uid:'reader'};galleryPilotUid='reader';
    galleryRequest=async(path,request)=>{globalThis.sent=request;return {ok:true};};
    const selected=selectedMediaFile({videoFile:file},'videoFile','video');
    uploadGalleryMedia('test',selected).then(()=>sent)
  `);
  assert.equal(request.headers['content-type'],'video/mp4');
  assert.notEqual(request.body,context.file);
  assert.equal(await request.body.text(),'test video');
  await assert.rejects(run(`
    uploadGalleryMedia('test',{type:'video/mp4',file:{arrayBuffer:async()=>{throw new Error('unavailable');}}})
  `),/Não foi possível ler o arquivo escolhido/);
});

test('media reports distinguish the selected attachment and submit only the selected private message', async () => {
  const handlers={}, context=appContext(handlers);
  const run=code=>vm.runInContext(code,context);
  context.FormData=function(){return [['reason','Conteúdo impróprio'],['details','Revisar']];};
  run(`
    state.user={uid:'reader'};
    const mediaPost={id:'post',userId:'author',photoUrl:'https://example.test/photo.jpg',videoUrl:'https://example.test/video.mp4'};
    state.posts=[mediaPost];openModal=()=>{};
  `);
  assert.match(run("renderSharedMedia(mediaPost,'na publicação')"),/Denunciar foto/);
  assert.match(run("renderSharedMedia(mediaPost,'na publicação')"),/Denunciar vídeo/);
  assert.doesNotMatch(run("renderSharedMedia(mediaPost,'na prévia',true)"),/Denunciar/);
  assert.doesNotMatch(run("renderSharedMedia({...mediaPost,userId:'reader'},'na publicação')"),/Denunciar/);
  run("openReport('post','post','video')");
  assert.equal(run('state.reportTarget.media'),'video');
  run(`
    state.chatTarget={uid:'author'};
    state.directMessages=[
      {id:'voice',senderId:'author',text:'Mensagem de áudio',audioAsset:true},
      {id:'unrelated',senderId:'author',text:'Outra mensagem'}
    ];
    openReport('privateMessage','voice','audio')
  `);
  assert.equal(run('state.reportTarget.media'),'audio');
  assert.equal(run('state.reportTarget.targetId'),'voice');
  assert.equal(run('state.reportTarget.parentId'),'author_reader');
  run(`
    render=()=>{};showToast=()=>{};
    firebase={collection:(_db,...parts)=>parts.join('/'),doc:(_db,...parts)=>parts.length?parts.join('/'):{id:'report'},
      serverTimestamp:()=> 'server-time',
      writeBatch:()=>({set:(path,fields)=>{if(typeof path==='string')globalThis.statusWrite=fields;else globalThis.submitted=fields;},commit:async()=>{}})};
  `);
  await handlers.submit({target:{id:'report-form'},preventDefault(){}});
  const sent=context.submitted;
  assert.equal(sent.reason,'áudio · Conteúdo impróprio');
  assert.equal(sent.targetId,'voice');
  assert.equal(sent.targetText,'Mensagem de áudio');
  assert.equal(Object.hasOwn(sent,'media'),false);
  assert.doesNotMatch(JSON.stringify(sent),/Outra mensagem|unrelated/);
  assert.deepEqual({...context.statusWrite},{status:'received',updatedAt:'server-time'});
});

test('audio review queue saves the selected decision and displays the history', async () => {
  const handlers={}, context=appContext(handlers,'https://www.hobbyhub.app.br/?revisar-audio=1',10000);
  const run=code=>vm.runInContext(code,context);
  context.FormData=function(form){return [['decision',form.decision],['followupNote',form.followupNote]];};
  await run(`
    state.user={uid:'reviewer'};
    auth={currentUser:state.user};render=()=>{};showToast=()=>{};
    const filters=[];
    let completed=false,resolved=false,note='';
    firebase={collection:(_db,...path)=>path.join('/'),doc:(_db,...path)=>path.join('/'),
      where:(field,operator,value)=>filters.push([field,operator,value]),
      limit:n=>filters.push(['limit',n]),query:()=>({}),
      getDocsFromServer:async()=>({docs:filters.at(-1)[0]==='decision'
        ?resolved?[]:[{id:'selected',data:()=>({reporterId:'reporter',reason:'áudio · Outro',createdAt:1,decision:'refer',followupNote:note})}]
        :Array.isArray(filters.at(-4)[2])
        ?[{id:'selected',data:()=>({reason:'áudio · Outro',createdAt:1,decision:'refer'})},
          {id:'legacy',data:()=>({reason:'áudio · Outro',createdAt:1})}]
        :completed?[]:[{id:'selected',data:()=>({reporterId:'reporter',reason:'áudio · Outro',details:'<b>Detalhes</b>',createdAt:1})}]}),
      updateDoc:async(path,data)=>{
        globalThis.reviewWrite={path,data};completed=true;
        if(data.followupNote!==undefined)note=data.followupNote;
        if(data.status==='resolved')resolved=true;
      },
      serverTimestamp:()=> 'server-time'};
    firebase.writeBatch=()=>({update:firebase.updateDoc,
      set:(path,data)=>{globalThis.statusWrite={path,data};},commit:async()=>{}});
    loadAudioReviewQueue()
  `);
  const view=run('renderAudioReviewQueue()');
  assert.match(view,/Ouvir áudio denunciado/);
  assert.match(view,/&lt;b&gt;Detalhes&lt;\/b&gt;/);
  assert.deepEqual(Array.from(run('filters[0]')),['status','==','pending']);
  assert.deepEqual(Array.from(run('filters[1]')),['targetType','==','privateMessage']);
  assert.deepEqual(Array.from(run('filters[3]')),['limit',25]);
  const submit=decision=>handlers.submit({target:{id:'review-audio-item-form-selected',decision,hasAttribute:()=>true},preventDefault(){}});
  await submit('invalid');
  assert.equal(context.reviewWrite,undefined);
  await submit('refer');
  assert.deepEqual({...context.reviewWrite.data},{status:'reviewed',decision:'refer',reviewedAt:'server-time',reviewedBy:'reviewer'});
  assert.deepEqual({...context.statusWrite.data},{status:'in_review',updatedAt:'server-time'});
  assert.match(context.statusWrite.path,/members\/reporter\/audioReportStatuses\/selected$/);
  assert.match(run('renderAudioReviewQueue()'),/Nenhuma denúncia/);
  await run("onAction({dataset:{action:'load-audio-review-history'}})");
  assert.match(run('renderAudioReviewQueue()'),/Encaminhar para análise/);
  assert.match(run('renderAudioReviewQueue()'),/Decisão não registrada/);
  assert.doesNotMatch(run('renderAudioReviewQueue()'),/Concluir revisão/);
  await run("onAction({dataset:{action:'load-audio-review-followup'}})");
  assert.match(run('renderAudioReviewQueue()'),/Nota interna/);
  const followup=value=>handlers.submit({
    target:{id:'review-audio-item-form-selected',followupNote:'Nota de teste',hasAttribute:()=>true},
    submitter:{value},preventDefault(){}
  });
  await followup('save');
  assert.deepEqual({...context.reviewWrite.data},{followupNote:'Nota de teste',followupAt:'server-time',followupBy:'reviewer'});
  assert.match(run('renderAudioReviewQueue()'),/Nota de teste/);
  await followup('resolve');
  assert.equal(context.reviewWrite.data.status,'resolved');
  assert.deepEqual({...context.statusWrite.data},{status:'completed',updatedAt:'server-time'});
  assert.match(run('renderAudioReviewQueue()'),/Nenhum caso em acompanhamento/);
});

test('mobile notification list includes relevant posts and unread direct conversations', () => {
  const context=appContext({},'https://www.hobbyhub.app.br/',10000);
  const run=code=>vm.runInContext(code,context);
  const types=()=>Array.from(run('notificationItems().map(item=>item.type)'));
  run(`
    state.user={uid:'reader'};state.profile={location:'Brasil'};
    state.followingIds=['author'];state.groupNewsReadsLoaded=true;
    state.groups=[{id:'joined',members:['reader']},{id:'outside',members:['author']}];
    state.posts=[{id:'feed',userId:'author',createdAt:now()-100},
      {id:'community',userId:'other',groupId:'joined',createdAt:now()-200},
      {id:'unrelated',userId:'author',groupId:'outside',createdAt:now()-300}];
    state.threads=[{id:'author_reader',participants:['author','reader']}];
    state.latestInboundAt.set('author_reader',now()-400);
  `);
  for(const type of ['direct-inbound','group-publication','followed-publication'])assert.ok(types().includes(type));
  assert.equal(run("notificationItems().some(item=>item.postId==='unrelated')"),false);
  run("state.mutedCommunityIds.add('joined');state.blockedIds=['author'];");
  for(const type of ['direct-inbound','group-publication','followed-publication'])assert.equal(types().includes(type),false);
});

test('an authenticated profile can request account closure without triggering deletion', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/',10000);
  const run=code=>vm.runInContext(code,context);
  await run(`
    state.user={uid:'reader',emailVerified:true};
    render=()=>{};showToast=()=>{};openModal=alias=>state.modal=alias;
    firebase={doc:(_db,...path)=>path.join('/'),
      getDocFromServer:async()=>({data:()=>undefined}),serverTimestamp:()=> 'server-time',
      setDoc:async(path,data)=>{globalThis.closureWrite={path,data};}};
    onAction({dataset:{action:'my-account-closure'}})
  `);
  assert.match(run('renderModal()'),/Enviar pedido de exclusão/);
  await run("onAction({dataset:{action:'submit-account-closure'}})");
  assert.equal(context.closureWrite.path,'artifacts/hubbyhub-98c71/accountClosureRequests/reader');
  assert.deepEqual({...context.closureWrite.data},{status:'received',createdAt:'server-time',updatedAt:'server-time'});
  assert.match(run('renderModal()'),/Recebido/);
  assert.doesNotMatch(run('renderModal()'),/Enviar pedido de exclusão/);
});

test('administrative closure marks the requested account only in the blocking step', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/?encerramentos=1',10000);
  const run=code=>vm.runInContext(code,context);
  await run(`
    state.user={uid:'operator',emailVerified:true};
    window.confirm=()=>true;render=()=>{};
    closureView={items:[{id:'requester',status:'verified'}]};
    const writes=[];
    firebase={doc:(_db,...path)=>path.join('/'),serverTimestamp:()=> 'server-time',
      writeBatch:()=>({update:(...args)=>writes.push(args),set:(...args)=>writes.push(args),commit:async()=>{}})};
    loadClosureView=async()=>{};
    onAction({dataset:{action:'advance-closure',id:'requester'}})
  `);
  assert.equal(run('writes.length'),2);
  assert.deepEqual({...run('writes[0][1]')},{status:'blocked',updatedAt:'server-time'});
  assert.equal(run('writes[1][0]'),'artifacts/hubbyhub-98c71/closedAccounts/requester');
});

test('operations center only links to queues authorized by the server', async () => {
  const context=appContext({},'https://www.hobbyhub.app.br/?operacao=1',10000);
  const run=code=>vm.runInContext(code,context);
  await run(`
    state.user={uid:'operator',emailVerified:true};render=()=>{};
    const probes=[];
    const denied=Object.assign(new Error('denied'),{code:'permission-denied'});
    firebase={collection:(_db,...parts)=>parts.join('/'),documentId:()=> '__name__',
      where:(...args)=>args,limit:n=>n,query:(path,...filters)=>({path,filters}),
      getDocsFromServer:async query=>{
        probes.push(query);
        if(query.path.endsWith('accountClosureRequests'))throw denied;
        return {docs:[]};
      }};
    loadOperationsAccess()
  `);
  assert.match(run('renderOperationsCenter()'),/Denúncias de áudio/);
  assert.match(run('renderOperationsCenter()'),/Suporte e privacidade/);
  assert.doesNotMatch(run('renderOperationsCenter()'),/Pedidos de exclusão/);
  assert.equal(run('probes.length'),2);
  assert.ok(run("probes.every(probe=>probe.filters[0][2]==='hobbyhub-operations-probe')"));
  await run("firebase.getDocsFromServer=async()=>{throw denied;};loadOperationsAccess()");
  assert.doesNotMatch(run('renderOperationsCenter()'),/Denúncias de áudio|Pedidos de exclusão|Suporte e privacidade/);
});
test('age operations panel appears only after successful server authorization; no automatic summary',async()=>{
 const context=appContext({},'https://www.hobbyhub.app.br/?operacao=1');
 const run=code=>vm.runInContext(code,context);
 const calls=[];
 context.AbortSignal=AbortSignal;
 context.fetch=async(url,options)=>{
  const action=JSON.parse(options.body).action;calls.push(action);
  assert.match(url,/hobbyHubAgeOperations$/);assert.equal(options.headers['X-Firebase-AppCheck'],'app');assert.equal(options.cache,'no-store');
  return {ok:true,json:async()=>action==='access'?{authorized:true}:{asOf:100,total:2,verified:2,pending:0,notConfirmed:0,valid:1,expired:1,enrolled:0,capped:false}};
 };
 await run(`
  state.user={uid:'operator',emailVerified:true,getIdToken:async()=>'token'};
  auth={currentUser:state.user};requestAppCheckToken=async()=>'app';render=()=>{};
  firebase={collection:(_db,...parts)=>parts.join('/'),documentId:()=> '__name__',where:(...args)=>args,limit:n=>n,query:(path,...filters)=>({path,filters}),getDocsFromServer:async()=>({docs:[]})};
  loadOperationsAccess()
 `);
 assert.deepEqual(calls,['access']);
 assert.match(run('renderOperationsCenter()'),/Aferição de idade/);
 await run('loadAgeOperations()');
 assert.deepEqual(calls,['access','summary']);
 assert.match(run('renderOperationsCenter()'),/Provas com prazo vencido/);
 assert.match(run('renderOperationsCenter()'),/Não confirmado não significa menor de idade/);
 context.fetch=async()=>({ok:false});
 await run('loadOperationsAccess()');
 assert.doesNotMatch(run('renderOperationsCenter()'),/Previsão de custos Kai/);
});
test('optional preparation reminder only appears for the current unverified account',async()=>{
 const context=appContext({},'https://www.hobbyhub.app.br/');
 const run=code=>vm.runInContext(code,context);
 run("render=()=>{};state.user={uid:'one',email:'fixture@example.test',emailVerified:false};");
 const html=run('renderEmailPreparationNotice()');
 assert.match(html,/Proteja sua conta/);assert.match(html,/verify-account-email/);
 assert.match(html,/refresh-account-email/);assert.doesNotMatch(html,/fixture@example.test/);
 await run("onAction({dataset:{action:'dismiss-email-preparation'}})");
 assert.equal(run('renderEmailPreparationNotice()'),'');
 run("state.user={uid:'two',email:'other@example.test',emailVerified:false};");
 assert.match(run('renderEmailPreparationNotice()'),/Enviar confirmação/);
 run('state.user.emailVerified=true;');
 assert.equal(run('renderEmailPreparationNotice()'),'');
 run('state.user=null;');assert.equal(run('renderEmailPreparationNotice()'),'');
});
test('administrative calendar is preview only and cannot be seen without age operations authorization',()=>{
 const context=appContext({},'https://www.hobbyhub.app.br/?operacao=1');
 const run=code=>vm.runInContext(code,context);
 run('operationsAccess={closure:true,age:false};');
 assert.doesNotMatch(run('renderOperationsCenter()'),/Cronograma de adaptação/);
 run('operationsAccess={closure:true,age:true};');
 const html=run('renderOperationsCenter()');
 for(const date of ['2027-01-11T09:00:00-03:00','2027-01-25T09:00:00-03:00','2027-02-24T09:00:00-03:00'])assert.ok(html.includes(date));
 assert.match(html,/Comunicado antecipado publicado/);assert.match(html,/não modifica permissões/);
 assert.doesNotMatch(html,/data-action="(?:activate|schedule|publish)-age/);
});
test('private enrollment needs a fresh Live result and protected Firebase access',async()=>{
 const context=appContext({},'https://www.hobbyhub.app.br/?entrada-18=1');
 const run=code=>vm.runInContext(code,context);
 context.AbortSignal=AbortSignal;
 context.fetch=async(url,opts)=>{
   assert.match(url,/hobbyHubEnrollmentPilot$/);
   assert.deepEqual(JSON.parse(opts.body),{action:'voluntary'});
   return {ok:true,json:async()=>({state:'pilot_enrolled'})};
 };
 run("render=()=>{};state.user={uid:'one',emailVerified:true,getIdToken:async()=>'fixture'};auth={currentUser:state.user};requestAppCheckToken=async()=>'app';");
 assert.equal(run('renderEnrollmentPilot()'),'');
 run("state.ageEntryRequired=true;checkLiveAgeEntry=async()=>'unavailable';ageRequirementState=async()=>'required';ageRuleProbe=async()=>true;");
 await run('runEnrollmentPilot()');
 assert.doesNotMatch(run('renderEnrollmentPilot()'),/acesso confirmados/);
 run("checkLiveAgeEntry=async()=>'verified_adult_live';ageRequirementState=async()=>'not-required';");
 await run('runEnrollmentPilot()');
 assert.doesNotMatch(run('renderEnrollmentPilot()'),/acesso confirmados/);
 run("ageRequirementState=async()=>'required';");
 await run('runEnrollmentPilot()');
 assert.match(run('renderEnrollmentPilot()'),/Inscrição, maioridade e acesso confirmados/);
});

test('official preparation announcement is optional and account-scoped',async()=>{
 const context=appContext({},'https://www.hobbyhub.app.br/');
 const run=code=>vm.runInContext(code,context);
 run("render=()=>{};state.user={uid:'one',emailVerified:false};");
 const html=run('renderAgePreparationAnnouncement()');
 assert.match(html,/Ler comunicado/);
 assert.match(html,/seguranca-etaria\.html#transition-title/);
 assert.doesNotMatch(html,/age-voluntary-enrollment|verify-account-email/);
 await run("onAction({dataset:{action:'dismiss-age-preparation'}})");
 assert.equal(run('renderAgePreparationAnnouncement()'),'');
 run("state.user={uid:'two',emailVerified:true};");
 assert.match(run('renderAgePreparationAnnouncement()'),/Ler comunicado/);
 run('state.user=null');assert.equal(run('renderAgePreparationAnnouncement()'),'');
});
