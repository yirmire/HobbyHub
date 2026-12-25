/* HobbyHub 2.0 — frontend para GitHub Pages + Firebase.
   Credenciais Firebase abaixo são identificadores públicos do projeto, NÃO senhas.
   A segurança depende das regras em firestore.rules, publicadas no Console Firebase. */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyD2evGU9oz4NvGIH4NllIfaVipFltt8f0Q',
  authDomain: 'hubbyhub-98c71.firebaseapp.com',
  projectId: 'hubbyhub-98c71',
  storageBucket: 'hubbyhub-98c71.firebasestorage.app',
  messagingSenderId: '97040838158',
  appId: '1:97040838158:web:47070af0ff42a9817fd65f'
};
const LOCAL_CHAT_PILOT=['localhost','127.0.0.1'].includes(window.location.hostname)
  &&new URLSearchParams(window.location.search).get('piloto')==='1';
const PROJECT = LOCAL_CHAT_PILOT?'demo-hobbyhub':'hubbyhub-98c71';
// Temporary opt-in entry rehearsal. Production rules are not changed by
// this UI pilot; only the Live server can confirm a participating account.
const ageEntryPilot=window.location.hostname==='www.hobbyhub.app.br'&&
 new URLSearchParams(window.location.search).get('entrada-18')==='1';
const ageLiveEntryEndpoint='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeLive';
// Production bridge is private and disabled. No URL parameter may enable it.
const ageTransitionClientEnabled=false; // AGE_TRANSITION_CLIENT_SWITCH
const ageEnrollmentEndpoint='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeEnrollment';
const operationsPage=window.location.hostname==='www.hobbyhub.app.br'&&
 new URLSearchParams(window.location.search).get('operacao')==='1';
let operationsAccess=null;
let ageOperationsView=null;
let emailPreparationDismissedUid=null;
let agePreparationDismissedUid=null;
const ageOperationsEndpoint='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeOperations';
const closureReviewPage=window.location.hostname==='www.hobbyhub.app.br'&&
 new URLSearchParams(window.location.search).get('encerramentos')==='1';
const closureLabels=Object.freeze({received:'Recebido',verified:'Titularidade confirmada',blocked:'Conta bloqueada',completed:'Concluído'});
const closureRequestRef=uid=>firebase.doc(db,'artifacts',PROJECT,'accountClosureRequests',uid);
let closureView=null;
const webPushKey='BMJC113i08Ob4EmECI5GJifz8ifmVnIQmGtAlQqL0UZ2Aw-cdum2yhaMVVIU26TWVbuE8GvSiU2RTJ56jN8dkLs';
const pushDeviceKey=uid=>'hobbyhub-push-device:'+uid;
const pushDeviceRef=id=>firebase.doc(db,'artifacts',PROJECT,'mobilePushDevices',id);
let automaticPushRenewal,pushCleanup,pushRegistrationState;
const pushTestEndpoint='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubPushTest';
const pushTestClientEnabled=false; // PUSH_TEST_CLIENT_SWITCH — only after authorized deployment
const reconnectClientEnabled=true; // RECONNECT_CLIENT_SWITCH
let quickInstallEvent=null,quickInstalled=false,quickInstallHelp=false;
const quickChoiceKey=uid=>pushDeviceKey(uid)+':choice';
function quickRead(key){try{return localStorage.getItem(key)||'';}catch{return '';}}
function quickWrite(key,value){try{localStorage.setItem(key,value);return true;}catch{return false;}}
function pushChoice(uid){const value=quickRead(quickChoiceKey(uid));return ['on','off','later'].includes(value)?value:'';}
function pushPermission(){return typeof Notification==='undefined'?'unsupported':Notification.permission;}
function pushSessionActive(user){return Boolean(user&&auth?.currentUser===user&&state.user===user&&state.profile&&!state.ageProfileSetup&&(!(ageEntryPilot||state.ageEntryRequired)||state.ageEntryState==='verified_adult_live'));}
function canRenewPush(uid){const choice=pushChoice(uid);return choice!=='off'&&choice!=='later'&&(choice==='on'||Boolean(currentPushDevice(uid)));}
function pushDeviceStatus(uid){
 if(pushChoice(uid)==='off')return currentPushDevice(uid)?'disabled-pending':'disabled';
 if(!supportsMobilePush())return 'unsupported';
 if(pushPermission()==='denied')return 'blocked';
 if(pushPermission()!=='granted')return 'permission';
 if(pushRegistrationState?.uid===uid&&pushRegistrationState.user===auth?.currentUser&&pushRegistrationState.status==='failed')return 'repair';
 return currentPushDevice(uid)?'registered':'unregistered';
}
function standaloneQuickStart(){return quickInstalled||window.matchMedia?.('(display-mode: standalone)')?.matches===true||navigator.standalone===true;}

function currentPushDevice(uid){
 try{return localStorage.getItem(pushDeviceKey(uid))||'';}catch{return '';}
}
function supportsMobilePush(){
 return window.location.hostname==='www.hobbyhub.app.br'&&typeof Notification!=='undefined'&&
   Boolean(navigator.serviceWorker)&&typeof PushManager!=='undefined'&&Boolean(globalThis.crypto?.subtle);
}
function installQuickControls(){
 if(standaloneQuickStart())return '<p class="mini muted">A HobbyHub já está instalada neste contexto.</p>';
 return `<button type="button" class="btn btn-outline btn-small" data-action="quick-install">${quickInstallEvent?'Instalar HobbyHub':'Como instalar no celular'}</button>${quickInstallHelp?`<div class="quick-start-help"><p><strong>Android:</strong> abra no Chrome ou navegador compatível, toque no menu de três pontos e escolha “Instalar app” ou “Adicionar à tela inicial”.</p><p><strong>iPhone:</strong> abra no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”. Depois abra pelo ícone. Se estiver no navegador interno do Instagram ou WhatsApp, abra primeiro no navegador do aparelho.</p><p class="mini muted">A opção pode variar conforme o aparelho. Não é necessário usar uma loja de aplicativos.</p></div>`:''}`;
}
async function requestQuickInstall(){
 const event=quickInstallEvent;
 if(!event){quickInstallHelp=!quickInstallHelp;render();return;}
 quickInstallEvent=null;
 try{await event.prompt();const result=await event.userChoice;quickInstallHelp=result?.outcome!=='accepted';}catch{quickInstallHelp=true;}
 render();
}
function renderQuickStart(){
 const uid=me();if(!uid||!state.profile)return '';
 const install=!standaloneQuickStart()&&quickRead('hobbyhub-install-card')!=='hidden';
 const status=pushDeviceStatus(uid);
 const offer=!['off','later'].includes(pushChoice(uid))&&status!=='registered';
 if(!install&&!offer)return '';
 return `<section class="card quick-start-card" aria-label="Acesso rápido à HobbyHub"><span class="eyebrow">HOBBYHUB QUICK START</span><h2>Leve a HobbyHub com você.</h2>
 ${install?`<div class="quick-start-item"><div><strong>Abra pelo ícone do celular</strong><p class="mini muted">Instale sem precisar da loja de aplicativos.</p></div><div class="quick-start-actions">${installQuickControls()}<button type="button" class="text-action" data-action="quick-hide-install">Agora não</button></div></div>`:''}
 ${offer?`<div class="quick-start-item"><div><strong>Não perca boas conexões</strong><p class="mini muted">Receba avisos de mensagens e comunidades. Você pode desligar em Configurar avisos.</p></div><div class="quick-start-actions">${status==='blocked'?'<p class="mini">Notificações bloqueadas. Libere nas configurações do site.</p>':status==='unsupported'?'<p class="mini">No iPhone, instale na tela inicial e abra pelo ícone. Em outros aparelhos, use um navegador compatível.</p>':'<button type="button" class="btn btn-soft btn-small" data-action="enable-mobile-push">Ativar notificações</button>'}<button type="button" class="text-action" data-action="quick-later-push">Agora não</button></div></div>`:''}
 <button type="button" class="text-action" data-action="notification-settings">Configurar avisos</button></section>`;
}
function renderQuickDeviceSettings(){
 const uid=me(),status=pushDeviceStatus(uid),registered=Boolean(currentPushDevice(uid));
 const labels={registered:'Aparelho registrado; a entrega ainda depende do sistema e da conexão.',blocked:'Permissão bloqueada no navegador. Abra as configurações do site para permitir notificações.',permission:'Permissão ainda não concedida. Toque em Ativar avisos.',unregistered:'Permissão concedida, mas aparelho ainda não registrado. Ative para concluir.',repair:'Não foi possível renovar os avisos neste aparelho. Reconecte e tente reparar o registro.',unsupported:'Notificações indisponíveis neste contexto. No iPhone, abra a HobbyHub instalada na tela inicial.',disabled:'Avisos desativados neste aparelho por sua escolha.','disabled-pending':'Desativação solicitada, mas o registro ainda existe. Conecte-se e tente desativar novamente.'};
 return `<section class="card quick-start-card" aria-label="Avisos neste aparelho"><strong>Avisos neste aparelho</strong><p role="status" class="mini muted">${labels[status]}</p>
 <div class="quick-start-actions">${registered?'<button type="button" class="btn btn-outline btn-small" data-action="disable-mobile-push">Desativar avisos</button>':''}${supportsMobilePush()&&!['registered','disabled-pending','blocked'].includes(status)?'<button type="button" class="btn btn-soft btn-small" data-action="enable-mobile-push">Ativar avisos</button>':''}
 ${status==='registered'?'<button type="button" class="btn btn-soft btn-small" data-action="test-mobile-push-display">Testar aviso local</button><button type="button" class="btn btn-outline btn-small" data-action="repair-mobile-push">Reparar registro</button>':''}${status==='registered'&&pushTestClientEnabled?'<button type="button" class="btn btn-outline btn-small" data-action="test-mobile-push-remote">Solicitar aviso remoto</button>':''}</div>
 <p class="mini muted">O teste local verifica a exibição, não o envio remoto. Para testar com o app fechado, peça a outra conta que envie uma mensagem direta após você sair da tela (sem forçar a parada do navegador).</p></section><section class="card quick-start-card"><strong>Instalação no celular</strong>${installQuickControls()}</section>`;
}

async function enableMobilePush(){
 const user=auth.currentUser;
 if(pushCleanup)throw Error('Aguarde a conclusão da desativação neste aparelho.');
 if(!pushSessionActive(user)||!supportsMobilePush())throw new Error('Neste navegador, instale o HobbyHub na tela inicial para receber avisos do celular.');
 if(pushPermission()==='denied')throw new Error('Permita notificações nas configurações do navegador.');
 if(pushPermission()!=='granted'&&await Notification.requestPermission()!=='granted')throw new Error('Permita notificações nas configurações do navegador.');
 if(!pushSessionActive(user))return;
 if(!quickWrite(quickChoiceKey(user.uid),'on'))throw new Error('Não foi possível salvar sua preferência neste aparelho.');
 if(await startMobilePushRegistration(user))showToast('Avisos neste aparelho ativados.');
}
function startMobilePushRegistration(user){
 if(automaticPushRenewal)return automaticPushRenewal.uid===user.uid?automaticPushRenewal.promise:Promise.resolve(null);
 const renewal={uid:user.uid};
 automaticPushRenewal=renewal;
 pushRegistrationState={uid:user.uid,user,status:'checking'};
 renewal.promise=registerMobilePushDevice(user).then(worker=>{
   if(pushSessionActive(user)&&worker)pushRegistrationState={uid:user.uid,user,status:'ready'};
   return worker;
 }).catch(()=>{
   if(pushSessionActive(user))pushRegistrationState={uid:user.uid,user,status:'failed'};
   // Do not expose token, SDK response or device identifier through UI/logs.
   throw new Error('Não foi possível registrar os avisos. Confira sua conexão e tente reparar o registro.');
 }).finally(()=>{if(automaticPushRenewal===renewal)automaticPushRenewal=undefined;if(pushSessionActive(user))render();});
 return renewal.promise;
}
async function waitForPushWorker(registration,{attempts=40,delay=()=>new Promise(resolve=>setTimeout(resolve,250))}={}){
 const expectedScope=new URL('/push/',window.location.origin).href;
 const expectedScript=new URL('/firebase-messaging-sw.js',window.location.origin).href;
 if(registration?.scope!==expectedScope)throw Error('Escopo de avisos inválido.');
 for(let attempt=0;attempt<=attempts;attempt++){
   const active=registration.active;
   if(active?.state==='activated'&&active.scriptURL===expectedScript)return registration;
   if(attempt<attempts)await delay();
 }
 throw Error('Componente de avisos não ativado.');
}
async function repairMobilePush(){
 const user=auth?.currentUser;
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||!supportsMobilePush()||pushPermission()!=='granted'||pushCleanup)return;
 if(await startMobilePushRegistration(user))showToast('Registro renovado. Teste uma mensagem com o aplicativo em segundo plano.');
}
async function registerMobilePushDevice(user){
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||pushPermission()!=='granted')return null;
 const sdk=await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js');
 if(!await sdk.isSupported())throw new Error('Seu navegador não oferece notificações em segundo plano.');
 const registration=await navigator.serviceWorker.register('/firebase-messaging-sw.js',{scope:'/push/',updateViaCache:'none'});
 const worker=await waitForPushWorker(registration);
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||pushPermission()!=='granted')return null;
 const token=await sdk.getToken(sdk.getMessaging(firebase.getApp()),{vapidKey:webPushKey,serviceWorkerRegistration:worker});
 if(auth.currentUser!==user)return;
 if(!token)throw new Error('Não foi possível registrar este aparelho. Tente novamente.');
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||pushPermission()!=='granted')return;
 const id=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
 const previous=currentPushDevice(user.uid);
 const batch=firebase.writeBatch(db);
 if(previous&&previous!==id)batch.delete(pushDeviceRef(previous));
 batch.set(pushDeviceRef(id),{uid:user.uid,token,updatedAt:firebase.serverTimestamp()});
 await batch.commit();
 localStorage.setItem(pushDeviceKey(user.uid),id);
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||pushPermission()!=='granted')return null;
 localStorage.setItem(pushDeviceKey(user.uid)+':renewed',String(Date.now()));
 return worker;
}
async function testMobilePushDisplay(){
 if(Notification.permission!=='granted')throw new Error('Permita as notificações nas configurações do aparelho.');
 const user=auth.currentUser;
 if(!user||!supportsMobilePush())return;
 if(!currentPushDevice(user.uid)||!canRenewPush(user.uid))throw new Error('Ative os avisos antes de testar.');
 const worker=await startMobilePushRegistration(user);
 if(auth.currentUser!==user)return;
 if(!worker?.active||!worker.scope.endsWith('/push/'))throw new Error('O componente de avisos não está ativo neste aparelho. Repare o registro e tente novamente.');
 await worker.showNotification('HobbyHub',{body:'Aviso local de teste.',tag:'hobbyhub-local-push-test',icon:window.location.origin+'/icon-192.png'});
 showToast('Confira se o aviso local apareceu na bandeja do aparelho.');
}
async function testMobilePushRemote(){
 const user=auth?.currentUser;
 if(!pushTestClientEnabled||!pushSessionActive(user)||pushDeviceStatus(user.uid)!=='registered'||!canRenewPush(user.uid))return;
 const headers=await mediaRequestHeaders(user,{'content-type':'application/json'});
 if(!headers['X-Firebase-AppCheck'])throw Error('Não foi possível verificar o aplicativo. Reabra e tente novamente.');
 if(!pushSessionActive(user)||!canRenewPush(user.uid)||pushPermission()!=='granted')return;
 const response=await fetch(pushTestEndpoint,{method:'POST',headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),body:JSON.stringify({deviceId:currentPushDevice(user.uid)})});
 if(!pushSessionActive(user))return;
 if(response.status===429)throw Error('Limite de teste atingido. Tente novamente mais tarde.');
 if(!response.ok)throw Error('Teste remoto indisponível. Confira as permissões ou fale com o suporte.');
 const result=await response.json();
 if(result?.status!=='accepted')throw Error('O Firebase não confirmou o encaminhamento.');
 showToast('Firebase aceitou o envio. Confira se o aviso chega ao aparelho; isso não confirma a entrega.');
}
function reconcilePushOptOut(uid){
 const user=auth?.currentUser;
 if(!pushSessionActive(user)||user.uid!==uid||navigator.onLine===false||pushChoice(uid)!=='off'||!currentPushDevice(uid)||pushCleanup)return;
 const operation={uid};
 pushCleanup=operation;
 operation.promise=disableMobilePush(uid).catch(()=>{}).finally(()=>{if(pushCleanup===operation)pushCleanup=undefined;if(pushSessionActive(user))render();});
}
async function disableMobilePush(uid,{rememberChoice=true}={}){
 if(!uid||auth?.currentUser?.uid!==uid)return;
 if(rememberChoice&&!quickWrite(quickChoiceKey(uid),'off'))throw new Error('Não foi possível salvar a desativação neste aparelho.');
 if(automaticPushRenewal?.uid===uid)await automaticPushRenewal.promise.catch(()=>{});
 if(auth?.currentUser?.uid!==uid||!currentPushDevice(uid))return;
 if(navigator.onLine===false)throw new Error('Conecte-se à internet para concluir a desativação dos avisos neste aparelho.');
 const id=currentPushDevice(uid);
 if(!id)return;
 let timer;
 try{
   await Promise.race([firebase.deleteDoc(pushDeviceRef(id)),new Promise((_,reject)=>{
     timer=setTimeout(()=>reject(new Error('Não foi possível desativar os avisos. Tente novamente.')),4000);
   })]);
 }finally{
   clearTimeout(timer);
 }
 localStorage.removeItem(pushDeviceKey(uid));
 localStorage.removeItem(pushDeviceKey(uid)+':renewed');
}
function renewMobilePush(uid){
 if(pushChoice(uid)==='off'){reconcilePushOptOut(uid);return;}
 const id=currentPushDevice(uid),user=auth?.currentUser;
 if(!pushSessionActive(user)||user.uid!==uid||!canRenewPush(uid)||!supportsMobilePush()||pushPermission()!=='granted'||automaticPushRenewal)return;
 try{
   const renewed=Number(quickRead(pushDeviceKey(uid)+':renewed')||0);
   if(!id||Date.now()-renewed>86400000)void startMobilePushRegistration(user).then(()=>{if(pushSessionActive(user))render();}).catch(()=>{});
 }catch{}
}
const AUDIO_WEB=window.location.hostname==='www.hobbyhub.app.br';
const audioPilotOrigin='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/privateAudio';
const audioReviewPage=window.location.hostname==='www.hobbyhub.app.br'&&
 new URLSearchParams(window.location.search).get('revisar-audio')==='1';
const audioReviewReasons=['Spam','Assédio ou ofensa','Golpe ou fraude','Conteúdo impróprio','Outro'];
const audioReviewDecisions=Object.freeze({no_action:'Nenhuma ação necessária',refer:'Encaminhar para análise'});
let audioReviewQueue=null;
let myAudioReports=null;
const privateAudioTypes=new Set(['audio/mp4','audio/mpeg','audio/aac','audio/ogg','audio/webm','audio/wav']);
let privateAudioThread='';
let voiceDraft=null;
const GALLERY_WEB=window.location.hostname==='www.hobbyhub.app.br';
const GALLERY_WEB_PILOT=GALLERY_WEB&&new URLSearchParams(window.location.search).get('piloto-galeria')==='1';
const galleryPilotOrigin='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/privateGallery';
const nowPilotOrigin='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubNow';
const nowGoals={meet:'Conhecer pessoas',learn:'Aprender algo novo',share:'Compartilhar uma experiência'};
const nowPeriods={now:'Agora',today:'Hoje',week:'Nesta semana'};
const nowExpiryFormat=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
let nowView;
const nowIntroductionSeen = new Set();
let nowNotices = [];
let nowNoticeRequest;
let nowNoticeTimer;
let ageEntryTimer, ageEntryRefresh, ageTransitionNoticeTimer;
let openingNowLink;
let galleryPilotUid='';

const privateMediaUrls=new Set();
let postComposer=null;

let protectedLocalChat=LOCAL_CHAT_PILOT;
let pilotLocalRoom={id:'',messages:[],stop:null};
let pilotCityReview={allowed:false,requests:[]};
let contactPilot={enabled:false,pending:[],approved:[],peer:null};
const BASE = ['artifacts', PROJECT, 'public', 'data'];
const TOPICS = [
  {name:'Fotografia',emoji:'📸',color:'pink'}, {name:'Música',emoji:'🎵',color:'orange'},
  {name:'Arte',emoji:'🎨',color:'pink'}, {name:'Games',emoji:'🎮',color:'green'},
  {name:'Tecnologia',emoji:'💻',color:'green'}, {name:'Leitura',emoji:'📚',color:'orange'},
  {name:'Gastronomia',emoji:'🍳',color:'orange'}, {name:'Esportes',emoji:'🏃',color:'green'},
  {name:'Viagens',emoji:'✈️',color:'pink'}, {name:'Natureza',emoji:'🌿',color:'green'},
  {name:'Bem-estar',emoji:'🧘',color:'pink'}, {name:'Outros',emoji:'✨',color:'pink'}
];
const ICONS = {
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',
  compass:'<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.4 6-6 2.4 2.4-6z"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  chat:'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8z"/>',
  bookmark:'<path d="M19 21 12 16l-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  heart:'<path d="M20.8 4.6a5.6 5.6 0 0 0-7.9 0L12 5.5l-.9-.9a5.6 5.6 0 0 0-7.9 7.9L12 21l8.8-8.5a5.6 5.6 0 0 0 0-7.9z"/>',
  send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  microphone:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6"/>',
  map:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0"/><circle cx="12" cy="10" r="2.5"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  moon:'<path d="M20.9 13a9 9 0 0 1-9.9-9.9A9 9 0 1 0 20.9 13"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  edit:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
  x:'<path d="M18 6 6 18M6 6l12 12"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  arrow:'<path d="m5 12 14 0M13 6l6 6-6 6"/>',
  trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6M10 10v7M14 10v7"/>',
  spark:'<path d="m12 3 1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9zM20 19v4M18 21h4"/>',
  lock:'<rect x="4" y="11" width="16" height="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  info:'<circle cx="12" cy="12" r="10"/><path d="M12 11v5M12 8h.01"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>'
};
const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.spark}</svg>`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const norm = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const emoji = (topic) => TOPICS.find((t) => t.name === topic)?.emoji || '✨';
const topicColor = (topic) => TOPICS.find((t) => t.name === topic)?.color || 'pink';
const short = (text,max=105) => { const str=String(text ?? ''); return str.length>max?`${str.slice(0,max).trim()}…`:str; };
const when = (value) => { const n=typeof value==='number'?value:0; if(!n)return 'Agora'; const d=Math.max(0,Date.now()-n); if(d<60000)return 'Agora'; if(d<3600000)return `${Math.floor(d/60000)} min`; if(d<86400000)return `${Math.floor(d/3600000)} h`; return new Date(n).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}); };
const dateLabel = (day) => {if(!day)return 'A combinar';const d=new Date(`${day}T12:00:00`);return Number.isNaN(d.getTime())? 'A combinar':d.toLocaleDateString('pt-BR',{day:'2-digit',month:'short'});};
const now = () => Date.now();
const state = {
  boot:true, initError:'', user:null, ageEntryState:null, ageEntryRequired:false, ageTransitionStatus:null, ageProfileSetup:null, profile:null, members:[], posts:[], groups:[], events:[], messages:[],
  threads:[], directMessages:[], comments:[], savedIds:[], savedEventDates:new Map(), followingIds:[], followedPosts:new Map(), followedPostWatches:new Map(), blockedIds:[], receivedTestimonials:[], visibleTestimonials:[], sentTestimonial:null, testimonialStatus:'',
  tab:'home', feed:'all', topic:'Todos', groupView:'mine', groupNewsLimit:20, groupNewsGroup:'', groupNewsUnseenOnly:false, groupNewsSearch:'', groupHobby:'', groupMyInterests:false, savedDiscoveryOnly:false, groupDiscoveryOrder:'default', groupCity:'', eventFilter:'upcoming', receivedEventInvites:null, sentEventInvites:null, dismissedEventInviteIds:new Set(), showDismissedEventInvites:false, search:'', exploreCity:'', exploreHobby:'',
  exploreCommunityHobby:'',
  profileView:'posts', personProfileView:'posts',
  savedView:'saved', savedReadingOnly:false, readSavedPosts:new Set(), savedPostOrder:'recent', savedPostDates:new Map(), savedGroup:'', savedSearch:'', followedPostsFilter:'all',
  savedCollections:[], savedMemberships:new Map(), selectedSavedCollection:'', collectionPostId:null, editingSavedCollectionId:null,
  savedSelection:null,
  savedNotes:new Map(), savedNotePostId:null,
  savedComments:new Map(), savedCommentWatches:new Map(),
  myCommentActivity:null,
  exploreView:'people', postSearchHobby:'', postSearchGroup:'', postSearchLimit:20,
  eventSearch:'', eventHobby:'', eventCommunity:'', eventFormat:'', eventCityFilter:'', eventFiltersOpen:false, savedEventSearches:new Map(), savedEventSearchesLoaded:false, eventRoom:null, homeEventRooms:new Map(),
  eventAgendaView:'list', eventWeekOffset:0,
  chatMode:'community', chatTarget:null, communityReply:null, communityHistoryAnchor:null, communitySearch:null, communitySavedPanel:null, communitySavedCloud:null, communitySavedMigration:null, communityReadSync:null, communityAttentionLimit:25, mobileChatOpen:false, mobileChatOptions:false, directMessageMenu:null, mobileChatListScroll:0, directSearch:null, directLinksLimit:0, directEventLimit:0, allSavedDirect:null, directSavedLimit:0, directSavedIds:null, directSavedUnsub:null, directHistoryAnchor:null, directReply:null, eventChatShares:new Map(), directMessageEditor:null, directReactionPicker:null, selectedPost:null, postEditor:null, commentEditor:null, commentReplyId:null, expandedCommentReplies:new Set(), selectedGroup:null, composingGroup:null, viewUser:null,
  modal:null, modalReturnFocus:null, authMode:'login', busy:false, openingDirect:false, updatingFollow:false, updatingBlock:false, updatingGroup:false, alerts:[], quizMood:null,
  reportTarget:null,
  groupsLoaded:false, homeBlocksLoaded:false,
  eventGroupId:null, eventTemplate:null, selectedEvent:null, eventsLoaded:false, eventConflict:null,
  eventReads:new Map(), eventReadsLoaded:false,
  personalHistory:{records:new Map(),loading:false,error:false},
  eventOfferTimer:null, eventReminderTimer:null, eventBulletins:new Map(), eventCheckins:null,
  eventFeedback:null, eventDiscussion:null, eventAnswerId:null,
  groupRoles:new Map(), moderationSelection:null,
  groupRemoval:null, moderationHistory:null,
  moderationQueue:null, groupPolls:null, pollDetail:null,
  pollWatches:new Map(), pollNoticeTimer:null,
  notifications:[], notificationSettings:{}, notificationSettingsLoaded:false, eventHobbyAlerts:new Map(), eventHobbyAlertsLoaded:false, reportNotices:new Map(), reportNoticeUnsubs:new Map(), notificationReads:new Set(),
  mutedCommunityIds:new Set(), mutedCommunitiesLoaded:false,
  pinnedGroupIds:new Set(), pinnedGroupsLoaded:false, changingPinnedGroup:false,
  savedDiscoveryGroupIds:new Set(), savedDiscoveryGroupsLoaded:false, changingSavedDiscoveryGroup:false,
  groupNewsReads:new Map(), groupNewsReadsLoaded:false, markingGroupNews:false,
  notificationFilter:'all', notificationReadSync:null, feedbackAdmin:false, feedbackAdminRole:null, productFeedbackQueue:null,
  myProductFeedback:null, selectedFeedbackId:null, feedbackSupplements:null,
  invitedGroupId:null, groupFirstStepsId:null, openGroupIntroductions:null, changingGroupWelcome:false, weeklyQuestionHistory:null, weeklyAnswerFilter:'all', weeklyAnswers:null, composingIntroduction:false, composingRecapId:null, pendingPostDraft:null, welcomePending:false, welcomeHobby:'',
  pinnedDirectThreads:[], directThreadFilter:'all', directThreadSearch:'', manualUnreadThreads:new Set(), mutedDirectThreads:new Map(), directMuteMenu:null, directMuteTimer:null, archivedDirectThreads:new Map(), latestInboundAt:new Map(), privateReadAt:new Map(), inboundUnsubs:new Map(), pendingReads:new Set(),
  dark:localStorage.getItem('hobbyhub-theme')==='dark', pendingSignup:null,
  sessionUnsubs:[], messageUnsub:null, commentUnsub:null, drafts:new Map()
};
let firebase = null; let auth = null; let db = null; let toastTimer = null;
let requestAppCheckToken;
function parseAgeEnrollmentResponse(value){
 const unavailable={state:'unavailable'};
 if(!value||typeof value!=='object'||Array.isArray(value))return unavailable;
 const keys=Object.keys(value).sort().join(',');
 if(['off','not-open','review','unavailable'].includes(value.state))return keys==='state'?{state:value.state}:unavailable;
 if(keys!=='cohort,enrolled,required,requiredAt,state'||!['notice','grace','required','confirm-email'].includes(value.state)||
   !['new','existing'].includes(value.cohort)||typeof value.required!=='boolean'||typeof value.enrolled!=='boolean'||
   !Number.isSafeInteger(value.requiredAt)||value.requiredAt<0||value.requiredAt>8640000000000000||
   (['notice','grace'].includes(value.state)&&(value.required||value.cohort!=='existing'))||
   (value.state==='required'&&!value.required))return unavailable;
 return {state:value.state,cohort:value.cohort,required:value.required,requiredAt:value.requiredAt,enrolled:value.enrolled};
}
async function requestAgeEnrollment(user,action='ensure',enabled=ageTransitionClientEnabled){
 if(!enabled)return {state:'off'};
 if(window.location.hostname!=='www.hobbyhub.app.br'||!user||auth.currentUser!==user||
   !requestAppCheckToken||!['ensure','status','voluntary'].includes(action))return {state:'unavailable'};
 try{
   const [idToken,appToken]=await Promise.all([user.getIdToken(),requestAppCheckToken()]);
   if(auth.currentUser!==user||!idToken||!appToken)return {state:'unavailable'};
   const response=await fetch(ageEnrollmentEndpoint,{method:'POST',cache:'no-store',credentials:'omit',
     headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':appToken},
     body:JSON.stringify({action}),signal:AbortSignal.timeout(30000)});
   if(auth.currentUser!==user||!response.ok)return {state:'unavailable'};
   const value=await response.json();
   return auth.currentUser===user?parseAgeEnrollmentResponse(value):{state:'unavailable'};
 }catch{return {state:'unavailable'};}
}
async function ageRequirementState(user){
 if(!user||auth.currentUser!==user||!firebase?.getDocFromServer||LOCAL_CHAT_PILOT)return 'unavailable';
 try{
   await firebase.getDocFromServer(firebase.doc(db,'artifacts',PROJECT,'ageAccessEnrollment',user.uid));
   return auth.currentUser===user?'required':'unavailable';
 }catch(error){
   return auth.currentUser===user&&error?.code==='permission-denied'?'not-required':'unavailable';
 }
}
// The enrollment endpoint is not a permission grant. It only supplies the
// next step. Firebase rules and the separate confirmed Live proof still gate
// social access and profile creation.
async function resolveAgeEntryBeforeProfile(user,enabled=ageTransitionClientEnabled){
 if(!enabled)return {required:await requireAgeEntry(user),transition:null,blocked:null};
 const [rule,transition]=await Promise.all([ageRequirementState(user),requestAgeEnrollment(user,'ensure',true)]);
 if(auth.currentUser!==user)return null;
 const required=rule==='required'||transition.required===true||rule==='unavailable';
 let blocked=null;
 // If the production plan and Firebase rule disagree, do not enter through
 // the "already valid grant" fallback (that probe also allows non-pilots).
 if(rule==='unavailable'||(transition.required===true&&rule!=='required'))blocked='enrollment_unavailable';
 else if(required&&transition.state==='review')blocked='enrollment_review';
 else if(transition.required===true){
   if(!user.emailVerified||transition.state==='confirm-email')blocked='email';
   else if(!transition.enrolled)blocked='enrollment_pending';
 }
 return {required,transition,blocked};
}
async function checkLiveAgeEntry(user,required=false){
 if(!ageEntryPilot&&!required)return 'bypassed';
 if(!user?.emailVerified)return 'email';
 if(!requestAppCheckToken)return 'unavailable';
 try{
   const [idToken,appToken]=await Promise.all([user.getIdToken(),requestAppCheckToken()]);
   if(auth.currentUser!==user||!idToken||!appToken)return 'unavailable';
   const response=await fetch(ageLiveEntryEndpoint,{
     method:'POST',cache:'no-store',credentials:'omit',
     headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':appToken},
     body:JSON.stringify({action:'status'}),signal:AbortSignal.timeout(45000)
   });
   if(auth.currentUser!==user)return 'unavailable';
   if(response.status===401||response.status===403)return 'restricted';
   if(!response.ok)return 'unavailable';
   const result=await response.json();
   if(auth.currentUser!==user)return 'unavailable';
   return ['verified_adult_live','not_started','pending','not_confirmed'].includes(result?.state)?result.state:'unavailable';
 }catch{return 'unavailable';}
}
async function ageRuleProbe(user,collection){
 if(!user||auth.currentUser!==user||!firebase?.getDocFromServer||LOCAL_CHAT_PILOT)return false;
 try{
   await firebase.getDocFromServer(firebase.doc(db,'artifacts',PROJECT,collection,user.uid));
   return auth.currentUser===user;
 }catch{return false;}
}
async function requireAgeEntry(user){
 return ageRuleProbe(user,'ageAccessEnrollment');
}
async function confirmRequiredAgeEntry(user,transitionRequired=false){
 const result=await checkLiveAgeEntry(user,true);
 if(auth.currentUser!==user)return 'unavailable';
 // The access-check sentinel also permits unrestricted accounts. If the
 // schedule requires age confirmation, recheck enrollment before using it.
 if(transitionRequired&&await ageRequirementState(user)!=='required')return 'enrollment_unavailable';
 if(auth.currentUser!==user)return 'unavailable';
 if(result==='verified_adult_live'){
   // The internal mirror is an event-driven operation; wait briefly for the
   // Firestore rule itself to authorize before loading social data.
   for(let i=0;i<10;i++){
     if(await ageRuleProbe(user,'ageAccessCheck'))return result;
     if(auth.currentUser!==user)return 'unavailable';
     if(i<9)await new Promise(resolve=>setTimeout(resolve,1200));
   }
   return 'sync_pending';
 }
 // Temporary provider outage may leave an already valid, unexpired grant.
 if(result==='unavailable'&&await ageRuleProbe(user,'ageAccessCheck'))return 'verified_adult_live';
 return result;
}
function startAgeEntryRefresh(user){
 clearInterval(ageEntryTimer);
 if(!state.ageEntryRequired)return;
 ageEntryTimer=setInterval(()=>{
   if(auth.currentUser!==user||state.user!==user||ageEntryRefresh)return;
   const refresh={user};
   ageEntryRefresh=refresh;
   confirmRequiredAgeEntry(user,ageTransitionClientEnabled&&state.ageTransitionStatus?.required===true).then(result=>{
     if(auth.currentUser!==user||state.user!==user||ageEntryRefresh!==refresh)return;
     if(result!=='verified_adult_live'){
       state.ageEntryState=result;unsubscribeAll();state.profile=null;state.posts=[];state.groups=[];state.members=[];state.events=[];state.messages=[];state.directMessages=[];state.threads=[];render();
     }
   }).finally(()=>{if(ageEntryRefresh===refresh)ageEntryRefresh=undefined;});
 },6*60*60*1000);
}
async function mediaRequestHeaders(user, headers){
 const result={...headers,authorization:'Bearer '+await user.getIdToken()};
 if(!requestAppCheckToken)return result;
 let timer;
 try{
   const token=await Promise.race([requestAppCheckToken(),new Promise(resolve=>{timer=setTimeout(resolve,3000);})]);
   if(token)result['X-Firebase-AppCheck']=token;
 }catch{ /* O monitoramento do App Check não exige token aqui. */ }
 finally{clearTimeout(timer);}
 return result;
}
const root = () => document.getElementById('app');
const col = (...segments) => firebase.collection(db,...BASE,...segments);
const ref = (...segments) => firebase.doc(db,...BASE,...segments);
const memberRef = (uid) => ref('members',uid);
const legacyProfileRef = (uid) => firebase.doc(db,'artifacts',PROJECT,'users',uid,'profile','data');
const dmRef = (threadId) => firebase.doc(db,'artifacts',PROJECT,'dm_threads',threadId);
const directMessagesCol = (id) => firebase.collection(db,'artifacts',PROJECT,'dm_threads',id,'messages');
const threadId = (a,b) => [a,b].sort().join('_');
const me = () => state.user?.uid || '';
const myName = () => state.profile?.name || 'Pessoa do HobbyHub';
const myLocation = () => state.profile?.location || 'Brasil';
// A cidade pode ter um estado/UF depois de vírgula ou hífen.
const cityKey = (location) => norm(String(location ?? '').split(/\s+[-–]\s+|,/)[0]);
const locate = (location) => Boolean(cityKey(location)) && cityKey(location) === cityKey(myLocation());
const member = (uid) => state.members.find((p) => p.uid===uid);
const authorName = (record) => member(record.userId || record.senderId)?.name || record.userName || record.senderName || 'Pessoa da comunidade';
function showToast(message, error=false) {
 const toast=document.getElementById('toast');
 const status=document.getElementById('toast-status');
 const alert=document.getElementById('toast-error');
 if(status)status.textContent=error?'':message;
 if(alert)alert.textContent=error?message:'';
 toast.textContent=message;
 toast.className=`toast show ${error?'error':''}`;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>{
   toast.className='toast';
   if(status)status.textContent='';
   if(alert)alert.textContent='';
 },4000);
}
function friendlyError(error) {
  const key = error?.code || '';
  const labels = {
    'auth/email-already-in-use':'Esse e-mail já possui uma conta.',
    'auth/invalid-email':'Digite um e-mail válido.',
    'auth/weak-password':'Sua senha precisa ser mais forte (mínimo de 6 caracteres).',
    'auth/invalid-credential':'E-mail ou senha incorretos.',
    'auth/too-many-requests':'Muitas tentativas. Aguarde antes de tentar novamente.',
    'auth/network-request-failed':'Sem conexão. Confira sua internet.',
    'permission-denied':'Acesso não permitido. Confira se as regras do Firestore foram publicadas.',
    'unavailable':'O serviço está indisponível ou você está offline.'
  };
  return labels[key] || `Não foi possível concluir. ${error?.message ? String(error.message).slice(0,100):'Tente novamente.'}`;
}
function accountEmailSettings(){
 return LOCAL_CHAT_PILOT?undefined:{url:'https://www.hobbyhub.app.br/'};
}
function sendAccountVerification(user){
 return firebase.sendEmailVerification(user,accountEmailSettings());
}
async function attempt(callback, pending='busy', permissionMessage) {
  if(state[pending])return;
  state[pending]=true;
  try {await callback();}
  catch(error) {console.error('HobbyHub:',error);showToast(error?.code==='permission-denied'&&permissionMessage?permissionMessage:friendlyError(error),true);}
  finally {state[pending]=false;render();}
}
function unsubscribeAll() {
 resetHomeFeedWindow();
 homeDiscoveryOwner='';
 homeLocalRequest=null;
 enrollmentPilotRun=null;
 clearInterval(nowNoticeTimer);
 clearInterval(ageEntryTimer);ageEntryRefresh=undefined;
 clearTimeout(ageTransitionNoticeTimer);
 nowNoticeRequest=undefined;
 nowNotices=[];
 operationsAccess=null;ageOperationsView=null;emailPreparationDismissedUid=null;agePreparationDismissedUid=null;
 closureView=null;
 myAudioReports=null;
 audioReviewQueue=null;
 clearVoiceDraft();
 postComposer=null;
 galleryPilotUid='';
 privateAudioThread='';
 protectedLocalChat=LOCAL_CHAT_PILOT;
 pilotLocalRoom.stop?.();
 pilotLocalRoom={id:'',messages:[],stop:null};
 pilotCityReview={allowed:false,requests:[]};
 contactPilot={enabled:false,pending:[],approved:[],peer:null};
 state.savedEventSearchNews=null;
 state.receivedEventInvites=null;state.sentEventInvites=null;state.dismissedEventInviteIds.clear();state.showDismissedEventInvites=false;
 if(['invites','sent-invites'].includes(state.eventFilter))state.eventFilter='upcoming';
 state.eventChatShares.clear();
 state.mobileChatOpen=false;state.mobileChatOptions=false;state.directMessageMenu=null;state.mobileChatListScroll=0;
 state.directMessageEditor=null;state.communityReply=null;state.communityHistoryAnchor=null;state.communitySearch=null;state.communitySavedPanel=null;
 state.communitySavedCloud=null;state.communitySavedMigration=null;
 clearTimeout(state.communityReadSync?.timer);state.communityReadSync=null;
 closeAllSavedDirectMessages();
 stopDirectSavedMessages();
 for(const unsub of state.sessionUnsubs.splice(0))try{unsub();}catch{}
 for(const unsubscribe of state.inboundUnsubs.values())unsubscribe();
 state.inboundUnsubs.clear();
 for(const unsubscribe of state.reportNoticeUnsubs.values())unsubscribe();
 state.reportNoticeUnsubs.clear();state.reportNotices.clear();
 for(const watch of state.pollWatches.values())watch.unsubscribe();
 state.pollWatches.clear();clearTimeout(state.pollNoticeTimer);clearTimeout(state.eventOfferTimer);clearTimeout(state.eventReminderTimer);
 for(const watch of state.eventBulletins.values())watch.unsubscribe();
 state.eventBulletins.clear();
 for(const watch of state.followedPostWatches.values())watch.unsubscribe();
 state.followedPostWatches.clear();state.followedPosts.clear();
 stopSavedCommentWatches();state.savedComments.clear();
 if(state.messageUnsub){state.messageUnsub();state.messageUnsub=null;}
 if(state.commentUnsub){state.commentUnsub();state.commentUnsub=null;}
}
function subscribe(reference, setter, label) {
  const unsub=firebase.onSnapshot(reference,(snap)=>{setter(snap);render();},(error)=>{console.error('HobbyHub listener:',label,error);state.alerts=[...new Set([...state.alerts,`Não foi possível carregar ${label}: ${friendlyError(error)}`])];render();});
  state.sessionUnsubs.push(unsub);
}
function watchLatestIncomingMessages() {
 const uid=me();
 const activeIds=new Set(state.threads.map(thread=>thread.id));
 for(const [id,unsubscribe] of state.inboundUnsubs){
   if(activeIds.has(id))continue;
   unsubscribe();
   state.inboundUnsubs.delete(id);
   state.latestInboundAt.delete(id);
 }
 for(const thread of state.threads){
   const peer=thread.participants?.find(id=>id!==uid);
   if(!peer||state.inboundUnsubs.has(thread.id))continue;
   const latest=firebase.query(directMessagesCol(thread.id),firebase.where('senderId','==',peer),firebase.orderBy('createdAt','desc'),firebase.limit(1));
   const unsubscribe=firebase.onSnapshot(latest,snapshot=>{
     if(me()!==uid)return;
     state.latestInboundAt.set(thread.id,snapshot.docs[0]?.data().createdAt||0);
     render();
   },error=>console.error('Indicador de mensagens:',error));
   state.inboundUnsubs.set(thread.id,unsubscribe);
 }
}
function isArchivedDirectThread(id){
 return state.archivedDirectThreads.has(id)&&
   (state.latestInboundAt.get(id)||0)<=state.archivedDirectThreads.get(id);
}
function showCommunityChat(mode,open=false,messageId=null){
 if(open&&isMobileChatLayout()&&!state.mobileChatOpen)state.mobileChatListScroll=window.scrollY;
 state.mobileChatOpen=open;state.mobileChatOptions=false;state.directMessageMenu=null;
 state.directMuteMenu=null;
 stopDirectSavedMessages();
 if(state.chatMode!==mode)state.communityReply=null;
 state.communityHistoryAnchor=null;state.communitySearch=null;state.communitySavedPanel=null;
 state.chatMode=mode;state.chatTarget=null;
 if(messageId)state.communityHistoryAnchor={key:communityReadingKey(),id:messageId};
 state.directSearch=null;state.directLinksLimit=0;state.directEventLimit=0;state.directHistoryAnchor=null;state.directReply=null;state.directReactionPicker=null;
 if(state.messageUnsub){state.messageUnsub();state.messageUnsub=null;}
 state.directMessages=[];
 render();
 if(open)focusMobileChat();
 if(messageId)focusCommunityMessage(messageId);
}
async function toggleArchivedDirectThread(){
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct')return;
 const id=threadId(uid,peer);
 if(!state.threads.some(thread=>thread.id===id))return;
 const archived=isArchivedDirectThread(id);
 const lastInboundAt=state.directMessages.reduce((latest,message)=>
   message.senderId!==uid?Math.max(latest,message.createdAt||0):latest,state.latestInboundAt.get(id)||0);
 await attempt(async()=>{
   const marker=ref('members',uid,'privateArchive',id);
   if(archived)await firebase.deleteDoc(marker);
   else await firebase.setDoc(marker,{lastInboundAt:Math.ceil(lastInboundAt)});
   if(me()!==uid)return;
   if(state.chatMode==='direct'&&state.chatTarget?.uid===peer){
     if(archived)state.directThreadFilter='all';
     else showCommunityChat('community');
   }
   showToast(archived?'Conversa desarquivada.':'Conversa arquivada.');
 },'changingDirectArchive');
}
const directMuteDurations=new Map([['1h',3600000],['8h',28800000],['manual',0]]);
function directThreadMuted(id,at=now()){
 const until=state.mutedDirectThreads.get(id);
 return until===0||until>at;
}
function scheduleDirectMuteRefresh(){
 clearTimeout(state.directMuteTimer);
 const at=now();
 let expires=Infinity;
 for(const until of state.mutedDirectThreads.values()){
   if(until>at)expires=Math.min(expires,until);
 }
 if(Number.isFinite(expires))state.directMuteTimer=setTimeout(()=>{
   scheduleDirectMuteRefresh();
   render();
 },expires-at);
}
async function toggleMutedDirectThread(duration){
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct')return;
 const id=threadId(uid,peer);
 if(!state.threads.some(thread=>thread.id===id))return;
 const muted=directThreadMuted(id);
 if(!muted&&!duration){
   state.directMuteMenu=state.directMuteMenu===id?null:id;
   render();
   return;
 }
 if(duration&&(!directMuteDurations.has(duration)||state.directMuteMenu!==id||muted))return;
 await attempt(async()=>{
   const marker=ref('members',uid,'privateMuted',id);
   if(muted)await firebase.deleteDoc(marker);
   else{
     const ms=directMuteDurations.get(duration);
     await firebase.setDoc(marker,{muted:true,...(ms?{until:now()+ms}:{})});
   }
   if(me()===uid){
     if(state.directMuteMenu===id)state.directMuteMenu=null;
     showToast(muted?'Contador da conversa reativado.':'Conversa silenciada.');
   }
 },'changingDirectMute');
}
function unreadThread(id) {
 return state.manualUnreadThreads.has(id)||(state.latestInboundAt.get(id)||0)>(state.privateReadAt.get(id)||0);
}
async function markDirectThreadUnread(){
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct')return;
 const id=threadId(uid,peer);
 if(!state.threads.some(thread=>thread.id===id))return;
 await attempt(async()=>{
   await firebase.setDoc(ref('members',uid,'privateUnread',id),{unread:true});
   if(me()===uid)showToast('Conversa marcada como não lida.');
 },'markingDirectUnread');
}
function isMobileChatLayout(){
 return window.matchMedia?.('(max-width: 850px)').matches===true;
}
function focusMobileChat(){
 if(!isMobileChatLayout())return;
 window.scrollTo({top:0,behavior:'instant'});
 document.getElementById('mobile-chat-back')?.focus({preventScroll:true});
}
async function markOpenConversationRead() {
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct'||state.tab!=='messages'||state.modal||state.allSavedDirect||(isMobileChatLayout()&&!state.mobileChatOpen)||document.visibilityState!=='visible')return;
 const id=threadId(uid,peer);
 const lastReadAt=state.directMessages.reduce((latest,message)=>message.senderId!==uid?Math.max(latest,message.createdAt||0):latest,0);
 const pending=state.pendingReads;
 if(lastReadAt<=(state.privateReadAt.get(id)||0)||pending.has(id))return;
 pending.add(id);
 try {
   const marker=ref('members',uid,'privateReads',id);
   const saved=await firebase.runTransaction(db,async tx=>{
     const snapshot=await tx.get(marker);
     const previous=snapshot.data()?.lastReadAt||0;
     if(lastReadAt>previous)tx.set(marker,{lastReadAt});
     return Math.max(lastReadAt,previous);
   });
   if(me()!==uid||state.pendingReads!==pending)return;
   state.privateReadAt.set(id,Math.max(saved,state.privateReadAt.get(id)||0));
   render();
 }catch(error){
   console.error('Marcar conversa como lida:',error);
   return;
 }finally{
   pending.delete(id);
 }
 if(me()===uid&&state.pendingReads===pending)void markOpenConversationRead();
}
function privateProfileCityRef(uid){
  return firebase.doc(db,'artifacts',PROJECT,'adolescentProtection',uid,'preferences','city');
}
function validProfileCity(value){
  return value.length<=90&&!value.includes('/');
}
async function ensureMember(user,{deferMissing=false,profileDetails=null}={}) {
  const target=memberRef(user.uid);
  const snap=await firebase.getDoc(target);
  if(snap.exists())return {...snap.data(),uid:user.uid};
  let older=null;
  try {const prior=await firebase.getDoc(legacyProfileRef(user.uid));if(prior.exists())older=prior.data();}catch(error){console.warn('Não foi possível migrar o perfil antigo:',error?.code);}
  const pending=profileDetails||(deferMissing?null:state.pendingSignup);
  if(deferMissing&&!older&&!profileDetails)return null;
  // In the future entry flow, do not write a profile after an account switch.
  if(deferMissing&&(auth.currentUser!==user||state.user!==user))return null;
  const location=String(pending?.location || older?.location || '').trim().slice(0,90);
  const profile={
    uid:user.uid, name:String(pending?.name || older?.name || user.displayName || user.email?.split('@')[0] || 'Novo membro').slice(0,60),
    avatar:String(older?.avatar || '🌟').slice(0,8),location:'Brasil',
    bio:String(pending?'Cheguei ao HobbyHub para descobrir novas paixões!':(older?.bio || 'Explorando novas paixões no HobbyHub!')).slice(0,300),
    hobbies:Array.isArray(older?.hobbies)?older.hobbies:[],joinedAt:now()
  };
  const batch=firebase.writeBatch(db);
  batch.set(target,profile);
  if(location&&location!=='Brasil'&&validProfileCity(location))batch.set(privateProfileCityRef(user.uid),{location});
  await batch.commit();
  state.pendingSignup=null;
  return profile;
}
function watchPilotLocalRoom(uid) {
 subscribe(firebase.doc(db,'artifacts',PROJECT,'localChatModerators',uid),snapshot=>{
   if(me()===uid)pilotCityReview.allowed=snapshot.data()?.active===true;
 },'permissão de moderação local');
 subscribe(firebase.doc(db,'artifacts',PROJECT,'localChatMemberships',uid),snapshot=>{
   if(me()!==uid)return;
   const id=snapshot.data()?.cityId||'';
   if(id===pilotLocalRoom.id)return;
   pilotLocalRoom.stop?.();
   const room={id,messages:[],stop:null};
   pilotLocalRoom=room;
   if(!id)return;
   room.stop=firebase.onSnapshot(pilotRoomMessages(id),messages=>{
     if(pilotLocalRoom!==room||me()!==uid)return;
     room.messages=messages.docs.map(doc=>({...doc.data(),id:doc.id})).sort((a,b)=>compareCommunityPositions(communityMessagePosition(a),communityMessagePosition(b)));
     render();
   },error=>{
     if(pilotLocalRoom!==room)return;
     room.messages=[];showToast(friendlyError(error),true);render();
   });
 },'sala local');
}
function pilotRoomMessages(id){
 return firebase.collection(db,'artifacts',PROJECT,'localChatRooms',id,'messages');
}
async function requestPilotRoom(){
 const uid=me();
 if(!protectedLocalChat||!uid)return;
 let location=myLocation();
 if(location==='Brasil'){
  const city=await firebase.getDoc(privateProfileCityRef(uid));
  if(me()!==uid)return;
  location=city.data()?.location||location;
 }
 if(!location||location.includes('/'))return;
 const alias=await firebase.getDoc(firebase.doc(db,'artifacts',PROJECT,'localChatCities',location));
 if(me()!==uid)return;
 const id=alias.data()?.cityId;
 if(!id){showToast('A cidade do seu perfil ainda não está no teste.',true);return;}
 if(id===pilotLocalRoom.id){showToast('Você já participa da sala dessa cidade.');return;}
 const changing=Boolean(pilotLocalRoom.id);
 const kind=changing?'localChatChangeRequests':'localChatMemberships';
 await firebase.setDoc(firebase.doc(db,'artifacts',PROJECT,kind,uid),{cityId:id});
 if(me()===uid)showToast(changing?'Pedido de troca enviado para moderação.':'Você entrou na sala local.');
}
async function openPilotCityReview(){
 const uid=me(),review=pilotCityReview;
 if(!protectedLocalChat||!uid||!review.allowed)return;
 const requests=firebase.collection(db,'artifacts',PROJECT,'localChatChangeRequests');
 const result=await firebase.getDocs(firebase.query(requests,firebase.limit(50)));
 if(me()!==uid||pilotCityReview!==review||!review.allowed)return;
 review.requests=result.docs.map(doc=>({uid:doc.id,cityId:doc.data().cityId}));
 openModal('pilot-city-review');
}
async function approvePilotCity(uid,cityId){
 const reviewer=me(),review=pilotCityReview;
 if(!protectedLocalChat||!reviewer||!review.allowed||state.modal!=='pilot-city-review'||
    !review.requests.some(request=>request.uid===uid&&request.cityId===cityId))return;
 const request=firebase.doc(db,'artifacts',PROJECT,'localChatChangeRequests',uid);
 const membership=firebase.doc(db,'artifacts',PROJECT,'localChatMemberships',uid);
 const approved=await firebase.runTransaction(db,async transaction=>{
   const pending=await transaction.get(request);
   if(pending.data()?.cityId!==cityId)return false;
   transaction.set(membership,{cityId});
   transaction.delete(request);
   return true;
 });
 if(me()!==reviewer||pilotCityReview!==review)return;
 if(state.modal==='pilot-city-review')await openPilotCityReview();
 showToast(approved?'Troca de cidade aprovada.':'O pedido mudou. Confira a lista atualizada.',!approved);
}
function watchCommunityChatMode(uid) {
 let stopMessages, activeMode, watchingRooms=false;
 function setMode(enabled){
   if(me()!==uid||activeMode===enabled)return;
   activeMode=enabled;
   protectedLocalChat=enabled;
   stopMessages?.();
   state.messages=[];
   state.communityHistoryAnchor=null;state.communityReply=null;state.directMessageMenu=null;
   if(state.modal==='pilot-city-review'&&!enabled)state.modal=null;
   if(enabled&&!watchingRooms){watchingRooms=true;watchPilotLocalRoom(uid);}
   const source=col('messages');
   const query=enabled?firebase.query(source,firebase.where('scope','==','global')):source;
   stopMessages=firebase.onSnapshot(query,snapshot=>{
     if(me()!==uid||activeMode!==enabled)return;
     state.messages=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}))
       .sort((a,b)=>compareCommunityPositions(communityMessagePosition(a),communityMessagePosition(b)));
     render();
   },error=>{
     if(me()===uid&&activeMode===enabled){console.warn('HobbyHub: chat da comunidade.',error);showToast(friendlyError(error),true);}
   });
 }
 state.sessionUnsubs.push(()=>stopMessages?.());
 if(LOCAL_CHAT_PILOT){setMode(true);return;}
 subscribe(firebase.doc(db,'artifacts',PROJECT,'settings','localChatRollout'),snapshot=>{
   setMode(snapshot.data()?.protectedRooms===true);
 },'configuração do chat local');
}
function contactCollection(uid,kind){
 return firebase.collection(db,'artifacts',PROJECT,'adolescentProtection',uid,kind);
}
function contactDocument(uid,kind,peer){
 return firebase.doc(db,'artifacts',PROJECT,'adolescentProtection',uid,kind,peer);
}
function watchContactPilot(uid){
 const pilot=contactPilot;
 let stopLists=[];
 const clear=()=>{for(const stop of stopLists)stop();stopLists=[];};
 state.sessionUnsubs.push(clear);
 subscribe(firebase.doc(db,'artifacts',PROJECT,'settings','adolescentSafety'),snapshot=>{
   if(contactPilot!==pilot||me()!==uid)return;
   const enabled=snapshot.data()?.contactApproval===true;
   if(pilot.enabled===enabled)return;
   pilot.enabled=enabled;clear();pilot.pending=[];pilot.approved=[];
   if(!enabled){
     if(['contact-requests','contact-request-send'].includes(state.modal))state.modal=null;
     return;
   }
   for(const [kind,key] of [['contactRequests','pending'],['approvedContacts','approved']]){
     stopLists.push(firebase.onSnapshot(contactCollection(uid,kind),snapshot=>{
       if(contactPilot!==pilot||!pilot.enabled||me()!==uid)return;
       pilot[key]=snapshot.docs.map(doc=>doc.id);render();
     },error=>{if(contactPilot===pilot&&pilot.enabled)showToast(friendlyError(error),true);}));
   }
 },'configuração de pedidos de contato');
}
function openContactRequest(peer){
 if(!contactPilot.enabled||!peer||peer===me())return;
 contactPilot.peer=peer;openModal('contact-request-send');
}
async function sendContactRequest(){
 const {peer}=contactPilot,uid=me();
 if(!contactPilot.enabled||state.modal!=='contact-request-send'||!uid||!peer||peer===uid)return;
 const target=contactDocument(peer,'contactRequests',uid);
 const created=await firebase.runTransaction(db,async transaction=>{
   if((await transaction.get(target)).exists())return false;
   transaction.set(target,{createdAt:firebase.serverTimestamp()});return true;
 });
 if(me()!==uid)return;
 if(state.modal==='contact-request-send'&&contactPilot.peer===peer)closeModal();
 showToast(created?'Pedido de contato enviado.':'Você já enviou um pedido a essa pessoa.');
}
async function changeContactApproval(action,peer){
 const uid=me();
 if(!contactPilot.enabled||state.modal!=='contact-requests'||!uid||!peer||peer===uid)return;
 const revoke=action==='revoke-contact';
 if(!(revoke?contactPilot.approved:contactPilot.pending).includes(peer))return;
 const batch=firebase.writeBatch(db);
 if(action==='accept-contact-request')batch.set(contactDocument(uid,'approvedContacts',peer),{approved:true});
 else batch.set(contactDocument(uid,'contactCooldowns',peer),{closedAt:firebase.serverTimestamp()});
 batch.delete(contactDocument(uid,revoke?'approvedContacts':'contactRequests',peer));
 await batch.commit();
 if(me()===uid)showToast(action==='revoke-contact'?'Autorização revogada.':
   action==='dismiss-contact-request'?'Pedido removido.':'Contato aceito.');
}
function startSession() {
  const uid=me();
  subscribe(col('members',uid,'communitySaved'),snapshot=>{
    if(me()===uid)state.communitySavedCloud={uid,markers:new Map(snapshot.docs.map(marker=>[marker.id,marker.data().saved]))};
  },'mensagens salvas das comunidades');
  void migrateCommunitySaved(uid);
  watchCommunityReading(uid);
  const docs=(snapshot)=>snapshot.docs.map((d)=>({...d.data(),id:d.id}));
  subscribe(col('members'), (s)=>{state.members=docs(s);state.profile=state.members.find((p)=>p.uid===me()) || state.profile;},'membros');
  subscribe(col('posts'), (s)=>{
    state.posts=docs(s).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    void refreshWeeklyAnswers();
    watchFollowedPosts();
    watchSavedComments();
    queueMicrotask(openLinkedContent);
  },'publicações');
  subscribe(col('groups'), (s)=>{
    state.groups=docs(s).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    void refreshWeeklyAnswers();
    state.groupsLoaded=true;
    watchReportNotices();watchPollNotices();
    queueMicrotask(openLinkedContent);
  },'comunidades');
  subscribe(col('events'), (s)=>{
    state.events=docs(s).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
    state.eventsLoaded=true;scheduleEventOffers();scheduleEventReminderRefresh();watchEventBulletins();void loadPersonalHistory();void loadEventRoom();loadHomeEventRooms();queueMicrotask(openLinkedContent);
  },'eventos');
  watchCommunityChatMode(uid);
  void refreshGalleryPilot(uid);
  watchContactPilot(uid);
  subscribe(firebase.query(firebase.collection(db,'artifacts',PROJECT,'dm_threads'),firebase.where('participants','array-contains',me())),
    (s)=>{
      const previous=state.threads.map(thread=>thread.id).sort().join(',');
      state.threads=docs(s).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
      watchLatestIncomingMessages();
      if(state.tab==='events'&&['invites','sent-invites'].includes(state.eventFilter)&&previous!==state.threads.map(thread=>thread.id).sort().join(','))void loadEventInvitations();
    },'conversas privadas');
  subscribe(ref('members',me(),'chatPreferences','pinned'),snapshot=>{
    state.pinnedDirectThreads=pinnedDirectThreads(snapshot);
  },'conversas fixadas');
  subscribe(col('members',me(),'privateArchive'),snapshot=>{
    state.archivedDirectThreads=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().lastInboundAt]));
  },'conversas arquivadas');
  subscribe(col('members',me(),'dismissedEventInvites'),snapshot=>{
    state.dismissedEventInviteIds=new Set(snapshot.docs.map(doc=>doc.id));
  },'convites dispensados');
  subscribe(col('members',me(),'privateMuted'),snapshot=>{
    state.mutedDirectThreads=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().until??0]));
    scheduleDirectMuteRefresh();
  },'conversas silenciadas');
  subscribe(col('members',me(),'privateUnread'),snapshot=>{
    state.manualUnreadThreads=new Set(snapshot.docs.map(doc=>doc.id));
  },'conversas marcadas como não lidas');
  subscribe(col('members',me(),'privateReads'),snapshot=>{
    for(const doc of snapshot.docs)state.privateReadAt.set(doc.id,Math.max(doc.data().lastReadAt||0,state.privateReadAt.get(doc.id)||0));
  },'estado de leitura de mensagens');
  subscribe(col('members',me(),'saved'),snapshot=>{
    state.savedIds=snapshot.docs.map(doc=>doc.id);
    state.readSavedPosts=new Set(snapshot.docs.filter(doc=>doc.data().read===true).map(doc=>doc.id));
    state.savedPostDates=new Map(snapshot.docs.map(doc=>{
      const date=doc.data().savedAt;
      return [doc.id,typeof date==='number'?date:date?.toMillis?.()];
    }));
    for(const id of state.savedSelection||[]){
      if(!state.savedIds.includes(id))state.savedSelection.delete(id);
    }
    state.savedMemberships=new Map(snapshot.docs.map(doc=>{
      const ids=doc.data().collectionIds;
      return [doc.id,Array.isArray(ids)?ids:[]];
    }));
    state.savedNotes=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().note]).filter(([,note])=>typeof note==='string'&&note));
  },'itens salvos');
  subscribe(col('members',me(),'savedCollections'),snapshot=>{
    state.savedCollections=docs(snapshot).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    if(!state.savedCollections.some(item=>item.id===state.selectedSavedCollection))state.selectedSavedCollection='';
  },'coleções salvas');
  subscribe(col('members',me(),'savedComments'),snapshot=>{
    state.savedComments=new Map(snapshot.docs.map(doc=>[doc.id,doc.data()]));
    watchSavedComments();
  },'comentários salvos');
  subscribe(col('members',me(),'followedPosts'),snapshot=>{
    state.followedPosts=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().followedAt?.toMillis?.()]));
    watchFollowedPosts();
  },'publicações acompanhadas');
  subscribe(col('members',me(),'savedEvents'),snapshot=>{state.savedEventDates=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().savedAt]));},'eventos salvos');
  subscribe(col('members',me(),'following'),(s)=>{state.followingIds=s.docs.map((d)=>d.id);},'pessoas seguidas');
  subscribe(col('members',me(),'blocked'),snapshot=>{
    state.blockedIds=snapshot.docs.map(doc=>doc.id);state.homeBlocksLoaded=true;
    void refreshWeeklyAnswers();
  },'pessoas bloqueadas');
  subscribe(col('members',me(),'moderation'),snapshot=>{
    state.groupRoles=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().status]));
    watchReportNotices();
  },'convites de moderação');
  subscribe(firebase.query(col('members',me(),'notifications'),firebase.orderBy('createdAt','desc'),firebase.limit(50)),
    snapshot=>{state.notifications=docs(snapshot);},'notificações');
  subscribe(firebase.doc(db,'artifacts',PROJECT,'feedbackAdmins',me()),snapshot=>{
    state.feedbackAdminRole=snapshot.data()||null;
    updateFeedbackAdminAccess();
  },'acesso ao painel de feedback');
  subscribe(firebase.query(firebase.collection(db,'artifacts',PROJECT,'productFeedback'),firebase.where('authorId','==',me())),snapshot=>{
    state.myProductFeedback=docs(snapshot).sort((a,b)=>(b.createdAt?.toMillis()||0)-(a.createdAt?.toMillis()||0));
  },'seus feedbacks');
  const readSync=state.notificationReadSync;
  subscribe(ref('members',me(),'notificationReadState','main'),snapshot=>{
    if(state.notificationReadSync!==readSync)return;
    state.notificationReads=new Set(mergeNotificationReads(snapshot.data()?.keys,[...readSync.pending]));
  },'leitura dos avisos');
  void syncNotificationReads();
  subscribe(col('members',me(),'savedEventSearches'),snapshot=>{
    state.savedEventSearches=new Map(docs(snapshot).map(search=>[search.id,search]));
    state.savedEventSearchesLoaded=true;
  },'buscas salvas de eventos');
  subscribe(col('members',me(),'eventHobbyAlerts'),snapshot=>{
    state.eventHobbyAlerts=new Map(snapshot.docs.map(doc=>[doc.id,doc.data()]));state.eventHobbyAlertsLoaded=true;
  },'alertas por hobby');
  subscribe(ref('members',me(),'notificationSettings','main'),snapshot=>{
    state.notificationSettings=snapshot.data()||{};state.notificationSettingsLoaded=true;
  },'preferências de notificações');
  subscribe(col('members',me(),'mutedCommunities'),snapshot=>{
    state.mutedCommunityIds=new Set(snapshot.docs.map(doc=>doc.id));state.mutedCommunitiesLoaded=true;
  },'comunidades silenciadas');
  subscribe(col('members',me(),'pinnedGroups'),snapshot=>{
    state.pinnedGroupIds=new Set(snapshot.docs.map(doc=>doc.id));
    state.pinnedGroupsLoaded=true;
  },'grupos fixados');
  subscribe(col('members',me(),'savedDiscoveryGroups'),snapshot=>{
    state.savedDiscoveryGroupIds=new Set(snapshot.docs.map(doc=>doc.id));
    state.savedDiscoveryGroupsLoaded=true;
  },'grupos guardados');
  subscribe(col('members',me(),'groupNewsReads'),snapshot=>{
    state.groupNewsReads=new Map(snapshot.docs.map(doc=>[doc.id,doc.data().seenThrough]));
    state.groupNewsReadsLoaded=true;
  },'novidades vistas dos grupos');
  subscribe(col('members',me(),'testimonials'),(s)=>{state.receivedTestimonials=docs(s);},'depoimentos');
  subscribe(col('members',me(),'eventReads'),snapshot=>{
    for(const doc of snapshot.docs){
      if(!doc.metadata.hasPendingWrites)state.eventReads.set(doc.id,Math.max(doc.data().revision||0,state.eventReads.get(doc.id)||0));
    }
    state.eventReadsLoaded=true;
  },'avisos de eventos');
}
async function init() {
  document.body.classList.toggle('dark',state.dark);
  render();
  try {
    const [appModule,authModule,storeModule]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js')
    ]);
    firebase={...appModule,...authModule,...storeModule};
    const app=firebase.initializeApp(LOCAL_CHAT_PILOT?{...FIREBASE_CONFIG,apiKey:'demo',projectId:PROJECT}:FIREBASE_CONFIG);
    const appCheckKey=document.querySelector('meta[name="firebase-app-check-site-key"]')?.content.trim();
    if(appCheckKey&&!LOCAL_CHAT_PILOT){
      try{
        const {getToken,initializeAppCheck,ReCaptchaEnterpriseProvider}=await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js');
        const check=initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(appCheckKey),isTokenAutoRefreshEnabled:true});
        requestAppCheckToken=async()=> (await getToken(check)).token;
      }catch(error){console.warn('HobbyHub: App Check indisponível.',error);}
    }
    auth=firebase.getAuth(app);auth.languageCode='pt-BR';db=firebase.getFirestore(app);
    if(LOCAL_CHAT_PILOT){
      firebase.connectAuthEmulator(auth,'http://127.0.0.1:9099');
      firebase.connectFirestoreEmulator(db,'127.0.0.1',8080);
    }
    firebase.onAuthStateChanged(auth,async(user)=>{
      const justSignedUp=Boolean(user&&state.pendingSignup);
      unsubscribeAll();state.alerts=[];state.user=user;state.profile=null;state.ageEntryState=null;state.ageEntryRequired=false;state.ageTransitionStatus=null;state.ageProfileSetup=null;
      state.posts=[];state.groups=[];state.events=[];state.members=[];state.messages=[];state.directMessages=[];
      state.directSearch=null;state.directLinksLimit=0;state.directEventLimit=0;state.directHistoryAnchor=null;state.directReply=null;state.directReactionPicker=null;
      state.threads=[];state.savedIds=[];state.savedEventDates.clear();state.followingIds=[];state.blockedIds=[];state.homeBlocksLoaded=false;state.receivedTestimonials=[];state.visibleTestimonials=[];state.sentTestimonial=null;state.testimonialStatus='';state.selectedPost=null;state.postEditor=null;state.commentEditor=null;state.commentReplyId=null;state.chatMode='community';state.chatTarget=null;state.modal=null;
      state.profileView='posts';state.personProfileView='posts';
      state.expandedCommentReplies.clear();
      state.savedView='saved';state.savedGroup='';state.savedPostOrder='recent';state.savedPostDates.clear();
      state.savedReadingOnly=false;state.readSavedPosts.clear();state.localDraftToDiscard=null;
      state.savedSearch='';
      state.savedCollections=[];state.savedMemberships.clear();state.selectedSavedCollection='';state.collectionPostId=null;
      state.editingSavedCollectionId=null;
      state.savedSelection=null;
      state.savedNotes.clear();state.savedNotePostId=null;
      state.myCommentActivity=null;
      state.followedPostsFilter='all';
      state.reportTarget=null;state.selectedGroup=null;state.groupsLoaded=false;state.modalReturnFocus=null;
      state.eventGroupId=null;state.eventTemplate=null;state.selectedEvent=null;state.eventsLoaded=false;state.eventConflict=null;
      state.eventFormat='';state.eventCityFilter='';state.eventFiltersOpen=false;state.savedEventSearches.clear();state.savedEventSearchesLoaded=false;state.eventRoom=null;
      state.homeEventRooms.clear();
      state.exploreView='people';state.postSearchHobby='';state.postSearchGroup='';state.postSearchLimit=20;
      state.groupView='mine';state.groupNewsLimit=20;state.groupNewsGroup='';state.groupNewsUnseenOnly=false;state.groupNewsSearch='';state.groupHobby='';state.groupMyInterests=false;state.groupDiscoveryOrder='default';state.groupCity='';
      state.eventFilter='upcoming';state.eventSearch='';state.eventHobby='';state.eventCommunity='';
      state.eventAgendaView='list';state.eventWeekOffset=0;
      state.eventReads.clear();state.eventReadsLoaded=false;
      state.personalHistory={records:new Map(),loading:false,error:false};
      state.eventFeedback=null;state.eventDiscussion=null;state.eventAnswerId=null;state.eventCheckins=null;
      state.groupRoles.clear();state.moderationSelection=null;
      state.groupRemoval=null;state.moderationHistory=null;
      state.moderationQueue=null;state.notifications=[];state.notificationSettings={};state.notificationSettingsLoaded=false;state.eventHobbyAlerts.clear();state.eventHobbyAlertsLoaded=false;state.groupPolls=null;state.pollDetail=null;
      state.mutedCommunityIds.clear();state.mutedCommunitiesLoaded=false;
      state.pinnedGroupIds.clear();state.pinnedGroupsLoaded=false;state.changingPinnedGroup=false;
      state.savedDiscoveryGroupIds.clear();state.savedDiscoveryGroupsLoaded=false;state.changingSavedDiscoveryGroup=false;state.savedDiscoveryOnly=false;
      state.groupNewsReads.clear();state.groupNewsReadsLoaded=false;state.markingGroupNews=false;
      state.notificationFilter='all';state.feedbackAdmin=false;state.feedbackAdminRole=null;state.productFeedbackQueue=null;
      state.myProductFeedback=null;state.selectedFeedbackId=null;state.feedbackSupplements=null;
      state.notificationReadSync=user?{uid:user.uid,pending:new Set(readPendingNotifications(user.uid)),flushing:false}:null;
      state.notificationReads=new Set(state.notificationReadSync?.pending);
      state.invitedGroupId=null;state.groupFirstStepsId=null;state.openGroupIntroductions=null;state.changingGroupWelcome=false;state.composingIntroduction=false;state.composingRecapId=null;state.pendingPostDraft=null;state.welcomePending=justSignedUp;state.welcomeHobby='';
      state.weeklyQuestionHistory=null;
      state.weeklyAnswerFilter='all';state.weeklyAnswers=null;
      state.pinnedDirectThreads=[];state.directThreadFilter='all';state.directThreadSearch='';state.manualUnreadThreads.clear();state.mutedDirectThreads.clear();state.directMuteMenu=null;clearTimeout(state.directMuteTimer);state.archivedDirectThreads.clear();state.latestInboundAt.clear();state.privateReadAt.clear();state.pendingReads=new Set();
      if(user){
        const entry=await resolveAgeEntryBeforeProfile(user);
        if(state.user!==user||auth.currentUser!==user||!entry)return;
        state.ageEntryRequired=entry.required;
        state.ageTransitionStatus=entry.transition;
        if(entry.blocked){
          state.ageEntryState=entry.blocked;state.pendingSignup=null;state.boot=false;render();return;
        }
      }
      if(user&&(ageEntryPilot||state.ageEntryRequired)){
        state.ageEntryState='checking';state.boot=false;render();
        const result=state.ageEntryRequired?await confirmRequiredAgeEntry(user,ageTransitionClientEnabled&&state.ageTransitionStatus?.required===true):await checkLiveAgeEntry(user);
        if(state.user!==user||auth.currentUser!==user)return;
        state.ageEntryState=result;
        if(result!=='verified_adult_live'){
          state.pendingSignup=null;render();return;
        }
      }
      if(user){try{
        const profile=await ensureMember(user,{deferMissing:ageTransitionClientEnabled});
        if(state.user!==user||auth.currentUser!==user)return;
        if(!profile&&ageTransitionClientEnabled)state.ageProfileSetup={uid:user.uid};
        else openMemberSession(user,profile);
      }catch(error){console.error(error);state.alerts=[`Não foi possível abrir seu perfil: ${friendlyError(error)}`];}}
      state.boot=false;render();
    },(error)=>{state.boot=false;state.initError=friendlyError(error);render();});
  } catch(error) {console.error(error);state.boot=false;state.initError='Não foi possível conectar ao Firebase. Verifique sua internet e tente recarregar.';render();}
}
function openMemberSession(user,profile){
 if(!profile||state.user!==user||auth.currentUser!==user)return;
 state.profile=profile;state.pendingSignup=null;state.ageProfileSetup=null;startSession();
 startAgeEntryRefresh(user);
 scheduleAgeTransitionNotice(user);
 void refreshNowNotices();
 if(user.emailVerified)nowNoticeTimer=setInterval(()=>{
   if(document.visibilityState==='visible')void refreshNowNotices();
 },120000);
 if(operationsPage)void loadOperationsAccess();
 renewMobilePush(user.uid);
 if(new URLSearchParams(window.location.search).get('notificacoes')==='1')state.modal='notifications';
}
const nav = [
  ['home','Início','home'],['explore','Explorar','compass'],['groups','Comunidades','users'],
  ['events','Eventos','calendar'],['messages','Mensagens','chat'],['saved','Salvos','bookmark'],['profile','Meu perfil','user']
];
function brand() {return `<div class="brand"><img class="mark-day" src="./brand/logo.svg" alt="HobbyHub" width="680" height="138"><img class="mark-night" src="./brand/logo-light.svg" alt="HobbyHub" width="680" height="136"></div>`;}
function avatar(p,big=false) {return `<span class="avatar ${big?'big':''}" aria-hidden="true">${esc(p?.avatar || '🌟')}</span>`;}
function empty(ico,title,description,button='',action='compose') {return `<div class="card empty"><span class="empty-icon">${ico}</span><h3>${title}</h3><p>${description}</p>${button?`<button class="btn btn-soft btn-small" data-action="${esc(action)}">${esc(button)} ${icon('arrow')}</button>`:''}</div>`;}
function renderAuth() {
  const register=state.authMode==='register'&&!ageEntryPilot;
  const recovering=state.authMode==='reset';
  return `<div class="auth-shell illustrated-entry"><section class="entry-intro">
    ${brand()}
    <h1>Onde paixões viram conexões.</h1>
    <p>Encontre pessoas que gostam do que você gosta.</p>
  </section><section class="auth-right"><div class="auth-box">
    <div class="eyebrow">BEM-VINDO AO HOBBYHUB</div>
    <h2>${recovering?'Recuperar acesso':register?'Crie seu espaço.':'Que bom ter você aqui!'}</h2>
    ${ageEntryPilot?'<p class="tip">Piloto privado de entrada 18+. Entre com a conta já autorizada para testar a confirmação de maioridade. <a href="./">Voltar à versão normal</a>.</p>':''}
    <p>${recovering?'Digite seu e-mail. Enviaremos um link para redefinir sua senha.':register?'Comece pelas coisas que te fazem feliz.':'Entre para reencontrar sua comunidade.'}</p>
    <form id="${recovering?'reset-form':'auth-form'}" data-draft="true" class="form-stack">
    ${register&&!ageTransitionClientEnabled?`<div class="field"><label for="register-name">Seu nome</label><input class="input" id="register-name" name="name" maxlength="60" required autocomplete="name" placeholder="Como podemos chamar você?"></div>
    <div class="field"><label for="register-location">Sua cidade</label><input class="input" id="register-location" name="location" required maxlength="90" autocomplete="address-level2" placeholder="Ex.: Nova Friburgo"><small class="mini muted">Sua cidade fica privada e permite encontrar sua sala local.</small></div>`:''}
    <div class="field"><label for="auth-email">E-mail</label><input class="input" id="auth-email" type="email" name="email" required autocomplete="email" placeholder="seu@email.com"></div>
    ${recovering?'':`<div class="field"><label for="auth-password">Senha</label><input class="input" id="auth-password" name="password" type="password" minlength="6" required autocomplete="${register?'new-password':'current-password'}" placeholder="Mínimo de 6 caracteres"></div>`}
    ${register?(ageTransitionClientEnabled?'<p class="tip">Comece pelo e-mail. Você concluirá seu perfil depois das etapas de entrada aplicáveis à sua conta. <a href="./seguranca-etaria.html">Entenda a verificação de idade.</a></p>':'<p class="mini muted">A verificação de idade está sendo implantada gradualmente. <a href="./seguranca-etaria.html">Entenda as etapas e como obter ajuda.</a></p>'):''}
    <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>${recovering?'Enviar link de recuperação':register?'Criar minha conta':'Entrar na comunidade'} ${icon('arrow')}</button>
    </form>
    ${!register&&!recovering?'<div class="auth-switch"><button data-action="forgot-password">Esqueci minha senha</button></div>':''}
    ${!ageEntryPilot||recovering?`<div class="auth-switch">${recovering?'Lembrou da senha?':register?'Já tem uma conta?':'Ainda não faz parte?'} <button data-action="toggle-auth">${register||recovering?'Fazer login':'Cadastre-se grátis'}</button></div>`:''}
    ${!ageEntryPilot?installQuickControls():''}
    <div class="auth-note">${icon('lock')} <span>Seu e-mail é usado para entrar e recuperar a conta. Sua cidade fica privada e é usada para encontrar a sala local.</span></div>
    <nav class="auth-legal" aria-label="Informações legais"><a href="./termos.html">Termos de Uso</a><a href="./privacidade.html">Política de Privacidade</a><a href="./seguranca-etaria.html">Verificação de idade</a><a href="mailto:hobbyhubsuporte@gmail.com">Suporte</a></nav>
    <div class="auth-switch"><button data-action="theme">${icon(state.dark?'sun':'moon')} ${state.dark?'Tema claro':'Tema escuro'}</button></div>
  </div></section>
  <img class="entry-illustration" src="./brand/HH-CONNECTIONS-01.webp" alt="Amigos conversam ao pôr do sol." width="1448" height="1086" decoding="async">
  </div>`;
}
function renderAgeEntry(){
 const status=state.ageEntryState;
 const transition=ageTransitionClientEnabled&&state.ageEntryRequired;
 const messages={
   checking:'Estamos consultando a confirmação de maioridade no servidor.',
   email:'Confirme primeiro seu e-mail. Você pode receber um novo link e voltar à aferição por esta tela.',
   restricted:transition?'Ainda não foi possível iniciar a verificação desta conta. Atualize a entrada ou solicite ajuda.':'Esta conta ou navegador não está autorizado a participar do piloto privado.',
   not_started:'A confirmação de maioridade ainda não foi realizada.',
   pending:'Sua aferição está pendente. Retome a etapa para concluir.',
   not_confirmed:'A maioridade ainda não foi confirmada. Você pode tentar novamente ou pedir revisão.',
   sync_pending:'A confirmação da k-ID foi recebida. Aguardamos a autorização segura do Firebase.',
   enrollment_pending:'Ainda não foi possível concluir sua inscrição na aferição. Atualize a confirmação para tentar novamente.',
   enrollment_unavailable:'Não foi possível confirmar as etapas de entrada. Tente novamente ou entre em contato com o suporte.',
   enrollment_review:'Sua inscrição precisa de revisão. Entre em contato com o suporte antes de tentar novamente.',
   unavailable:'Não foi possível consultar a confirmação. Tente novamente em instantes.'
 };
 const canVerify=['not_started','pending','not_confirmed'].includes(status);
 return `<div class="auth-shell age-entry-shell"><section class="auth-right"><div class="auth-box">
 ${brand()}<div class="eyebrow">${transition?'VERIFICAÇÃO DE IDADE · ENTRADA':'PILOTO PRIVADO · 18+'}</div><h1>Confirme sua maioridade</h1>
 <p class="tip" role="status">${messages[status]||messages.checking}</p>
 <p>${transition?'Siga as etapas indicadas para sua conta. A inscrição não substitui a confirmação de maioridade pelo servidor.':state.ageEntryRequired?'Esta conta participa do piloto de proteção 18+. A autorização é necessária para acessar a rede.':'Esta prévia testa a entrada na rede antes de aplicarmos a regra aos membros. A versão normal permanece disponível.'}</p>
 ${status==='email'?'<div class="form-stack"><button class="btn btn-primary" type="button" data-action="verify-account-email">Enviar link de confirmação de e-mail</button><button class="btn btn-outline" type="button" data-action="refresh-account-email">Já confirmei meu e-mail</button></div>':''}
 ${canVerify?`<a class="btn btn-primary" href="./kai-live.html?return=entry">${status==='pending'?'Retomar aferição':'Confirmar maioridade com a k-ID'}</a>`:''}
 ${status==='checking'?'': '<button class="btn btn-soft" type="button" data-action="reload">Atualizar confirmação</button><button class="btn btn-outline" type="button" data-action="logout">Sair da conta</button>'}
 <p><a href="./">${state.ageEntryRequired?'Voltar ao início':'Voltar à versão normal'}</a> · <a href="./seguranca-etaria.html#direitos">Suporte e revisão</a></p>
 ${state.user?.emailVerified===true?'<button class="text-action" type="button" data-action="my-account-closure">Solicitar exclusão de conta</button>':'<p><a href="mailto:hobbyhubsuporte@gmail.com?subject=Solicita%C3%A7%C3%A3o%20de%20encerramento%20de%20conta">Solicitar encerramento pelo suporte</a></p>'}
 <nav class="auth-legal" aria-label="Informações legais"><a href="./termos.html">Termos de Uso</a><a href="./privacidade.html">Política de Privacidade</a></nav>
 </div></section></div>${state.modal==='account-closure'?renderModal():''}`;
}
function renderAgeProfileSetup(){
 return `<div class="auth-shell age-entry-shell"><section class="auth-right"><div class="auth-box">
 ${brand()}<div class="eyebrow">ÚLTIMA ETAPA</div><h1>Crie seu espaço.</h1>
 <p>Agora você pode escolher como aparecer no HobbyHub. Sua cidade fica privada e permite encontrar a sala local.</p>
 <form id="age-profile-form" class="form-stack" data-draft="true">
 <div class="field"><label for="age-profile-name">Seu nome</label><input class="input" id="age-profile-name" name="name" maxlength="60" required autocomplete="name"></div>
 <div class="field"><label for="age-profile-city">Sua cidade</label><input class="input" id="age-profile-city" name="location" maxlength="90" required autocomplete="address-level2"></div>
 <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Concluir perfil</button></form>
 <button class="btn btn-outline" type="button" data-action="logout">Sair da conta</button>
 <p><a href="./seguranca-etaria.html#direitos">Suporte e revisão</a></p>
 ${state.user?.emailVerified===true?'<button class="text-action" type="button" data-action="my-account-closure">Solicitar exclusão de conta</button>':''}
 <nav class="auth-legal" aria-label="Informações legais"><a href="./termos.html">Termos de Uso</a><a href="./privacidade.html">Política de Privacidade</a></nav></div></section></div>${state.modal==='account-closure'?renderModal():''}`;
}
function renderAgePreparationAnnouncement(){
 if(ageTransitionClientEnabled||ageEntryPilot||!state.user?.uid||agePreparationDismissedUid===state.user.uid)return '';
 return `<section class="card age-transition-notice" aria-label="Comunicado sobre verificação de idade">
 <div class="eyebrow">SEGURANÇA DA COMUNIDADE</div><h2>Uma nova etapa de segurança no HobbyHub</h2>
 <p>Estamos preparando a confirmação de maioridade. Confira o calendário previsto para 2027 e saiba como preparar sua conta.</p>
 <div class="toggle-row"><a class="btn btn-soft btn-small" href="./seguranca-etaria.html#transition-title">Ler comunicado</a><button type="button" class="text-action" data-action="dismiss-age-preparation">Agora não</button></div></section>`;
}
function renderAgeTransitionNotice(enabled=ageTransitionClientEnabled){
 const status=state.ageTransitionStatus;
 if(!enabled||state.ageEntryRequired||!status||!['notice','grace'].includes(status.state)||status.cohort!=='existing'||status.required!==false)return '';
 const deadline=new Date(status.requiredAt);
 if(!Number.isFinite(deadline.getTime()))return '';
 const date=deadline.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const ended=Date.now()>=status.requiredAt;
 return `<section class="card age-transition-notice" aria-label="Aviso de verificação de idade">
 <div class="eyebrow">VERIFICAÇÃO DE IDADE</div><h2>${ended?'Atualize sua confirmação':'Prepare-se com tranquilidade'}</h2>
 <p>${ended?'O prazo informado anteriormente já passou. Atualize a entrada para consultar sua situação no servidor.':'Você tem uma janela de adaptação. A verificação está disponível voluntariamente para sua conta até '} ${ended?'':`<strong>${esc(date)} (Brasília).</strong> Depois desse prazo, será necessário confirmar a maioridade para acessar a rede.`}</p>
 <div class="toggle-row"><button type="button" class="btn btn-soft btn-small" data-action="${ended?'reload':'age-voluntary-enrollment'}">${ended?'Atualizar entrada':status.enrolled?'Continuar aferição':'Iniciar verificação voluntária'}</button>
 <a href="./seguranca-etaria.html">Saiba mais</a></div></section>`;
}
function scheduleAgeTransitionNotice(user){
 clearTimeout(ageTransitionNoticeTimer);
 const status=state.ageTransitionStatus;
 if(!ageTransitionClientEnabled||state.ageEntryRequired||!status||!['notice','grace'].includes(status.state)||status.required!==false)return;
 const remaining=status.requiredAt-Date.now();
 if(remaining<=0)return;
 ageTransitionNoticeTimer=setTimeout(()=>{
   if(auth.currentUser!==user||state.user!==user||state.ageTransitionStatus!==status)return;
   render();scheduleAgeTransitionNotice(user);
 },Math.min(remaining+250,2147483647));
}
function watchReportNotices() {
 const groups=state.groups.filter(canManageGroup);
 const activeIds=new Set(groups.map(group=>group.id));
 for(const [id,unsubscribe] of state.reportNoticeUnsubs){
   if(activeIds.has(id))continue;
   unsubscribe();state.reportNoticeUnsubs.delete(id);state.reportNotices.delete(id);
 }
 for(const {id} of groups){
   if(state.reportNoticeUnsubs.has(id))continue;
   const pending=firebase.query(col('groups',id,'reports'),firebase.where('status','==','pending'));
   const unsubscribe=firebase.onSnapshot(pending,snapshot=>{
     if(!state.reportNoticeUnsubs.has(id))return;
     state.reportNotices.set(id,snapshot.docs.map(doc=>({id:doc.id,createdAt:doc.data().createdAt})));
     render();
   },error=>{
     console.error('HobbyHub report notifications:',error);
     state.reportNoticeUnsubs.delete(id);state.reportNotices.delete(id);render();
   });
   state.reportNoticeUnsubs.set(id,unsubscribe);
 }
}
function watchPollNotices(){
 const uid=me(),joined=new Set(state.groups.filter(group=>group.members?.includes(uid)).map(group=>group.id));
 for(const [id,watch] of state.pollWatches){
   if(joined.has(id))continue;
   watch.unsubscribe();state.pollWatches.delete(id);
 }
 for(const id of joined){
   if(state.pollWatches.has(id))continue;
   const watch={polls:[],ballots:new Map()};
   state.pollWatches.set(id,watch);
   const recent=firebase.query(col('groups',id,'polls'),firebase.orderBy('createdAt','desc'),firebase.limit(12));
   watch.unsubscribe=firebase.onSnapshot(recent,snapshot=>{
     if(me()!==uid||state.pollWatches.get(id)!==watch)return;
     watch.polls=snapshot.docs.map(doc=>({...doc.data(),id:doc.id})).filter(poll=>poll.createdAt&&poll.endsAt);
     const active=new Set(watch.polls.map(poll=>poll.id));
     for(const key of watch.ballots.keys())if(!active.has(key))watch.ballots.delete(key);
     refreshPollNotices();render();
   },error=>{
     if(state.pollWatches.get(id)!==watch)return;
     console.error('HobbyHub poll notifications:',error);
     state.pollWatches.delete(id);refreshPollNotices();render();
   });
 }
 refreshPollNotices();
}
function refreshPollNotices(){
 clearTimeout(state.pollNoticeTimer);
 const uid=me(),moment=now();
 let next=Infinity;
 for(const [groupId,watch] of state.pollWatches){
   for(const poll of watch.polls){
     const deadline=poll.endsAt.toMillis();
     if(deadline>moment){next=Math.min(next,deadline);continue;}
     if(watch.ballots.has(poll.id))continue;
     watch.ballots.set(poll.id,null);
     const current=()=>me()===uid&&state.pollWatches.get(groupId)===watch&&watch.ballots.has(poll.id);
     firebase.getDocFromServer(ref('groups',groupId,'polls',poll.id,'votes',uid)).then(snapshot=>{
       if(!current())return;
       watch.ballots.set(poll.id,snapshot.exists());render();
     }).catch(error=>{
       if(!current())return;
       watch.ballots.delete(poll.id);
       console.error('HobbyHub poll ballot:',error);
     });
   }
 }
 if(Number.isFinite(next))state.pollNoticeTimer=setTimeout(()=>{refreshPollNotices();render();},Math.max(1,next-moment));
}
function notificationFields(type,postId='',commentId=''){
 return {type,actorId:me(),postId,commentId,createdAt:firebase.serverTimestamp()};
}
function notificationReadKey(uid){return 'hobbyhub-notification-reads:'+uid;}
function mergeNotificationReads(...lists){
 const keys=new Set(lists.flatMap(list=>Array.isArray(list)?list.filter(key=>typeof key==='string'&&key.length<=600):[]));
 const time=key=>Number(key.slice(key.lastIndexOf(':')+1))||0;
 return [...keys].sort((a,b)=>time(b)-time(a)).slice(0,500);
}
function readPendingNotifications(uid){
 try{return mergeNotificationReads(JSON.parse(localStorage.getItem(notificationReadKey(uid))||'[]'));}
 catch{return [];}
}
function persistPendingNotifications(sync){
 try{localStorage.setItem(notificationReadKey(sync.uid),JSON.stringify([...sync.pending]));}catch{}
}
async function syncNotificationReads(){
 const sync=state.notificationReadSync;
 if(!sync||sync.flushing||!sync.pending.size||me()!==sync.uid)return;
 const target=ref('members',sync.uid,'notificationReadState','main');
 sync.flushing=true;
 try{
   while(state.notificationReadSync===sync&&sync.pending.size){
     const pending=[...sync.pending];
     const merged=await firebase.runTransaction(db,async transaction=>{
       const remote=(await transaction.get(target)).data()?.keys;
       const keys=mergeNotificationReads(remote,pending);
       transaction.set(target,{keys});return keys;
     });
     if(state.notificationReadSync!==sync)return;
     const remaining=mergeNotificationReads(readPendingNotifications(sync.uid),[...sync.pending]).filter(key=>!pending.includes(key));
     sync.pending=new Set(remaining);
     persistPendingNotifications(sync);
     state.notificationReads=new Set(mergeNotificationReads([...state.notificationReads],merged,remaining));
     render();
   }
 }catch(error){console.error('HobbyHub notification read sync:',error);}
 finally{sync.flushing=false;}
}
const notificationCategories={
 polls:'Enquetes',
 bulletins:'Recados de eventos',
 savedEvents:'Mudanças em eventos salvos',
 interactions:'Seguidores, comentários e depoimentos'
};
const notificationCategoryByType=new Map([
 ['poll-open','polls'],['poll-result','polls'],['event-bulletin','bulletins'],
 ['saved-event-change','savedEvents'],['follow','interactions'],['comment','interactions'],['comment-reply','interactions'],['testimonial','interactions'],['group-welcome','interactions']
]);
const communityNoticeTypes=new Set(['event-hobby-alert','poll-open','poll-result','event-bulletin','saved-event-change','weekly-question','group-publication','now-mutual']);
function watchFollowedPosts(){
 const uid=me(),available=new Set(state.posts.map(post=>post.id));
 const watches=state.followedPostWatches;
 for(const [id,watch] of watches){
   if(!available.has(id)||state.followedPosts.get(id)!==watch.since){
     watch.unsubscribe();watches.delete(id);
   }
 }
 if(!uid)return;
 for(const [id,since] of state.followedPosts){
   if(!available.has(id)||!Number.isFinite(since)||watches.has(id))continue;
   const list=firebase.query(col('posts',id,'comments'),firebase.where('createdAt','>',since),
     firebase.orderBy('createdAt','desc'),firebase.limit(50));
   const watch={since,entries:[],unsubscribe:()=>{}};
   watches.set(id,watch);
   watch.unsubscribe=firebase.onSnapshot(list,snapshot=>{
     if(me()!==uid||watches.get(id)!==watch)return;
     watch.entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));
     render();
   },()=>{
     if(watches.get(id)!==watch)return;
     watch.entries=[];render();
   });
 }
}
function savedCommentKey(postId,commentId){
 return postId+':'+commentId;
}
// Saved comment bodies are needed only by the saved-comments view.
let savedCommentViewOwner='';
function savedCommentViewUid(){
 return state.profile&&state.tab==='saved'&&state.savedView==='comments'?me():'';
}
function stopSavedCommentWatches(){
 savedCommentViewOwner='';
 const watches=[...state.savedCommentWatches.values()];
 state.savedCommentWatches.clear();
 for(const watch of watches)watch.unsubscribe?.();
}
function syncSavedCommentView(){
 if(savedCommentViewOwner!==savedCommentViewUid())watchSavedComments();
}
function watchSavedComments(){
 const uid=savedCommentViewUid(),watches=state.savedCommentWatches;
 if(!uid){stopSavedCommentWatches();return;}
 if(savedCommentViewOwner!==uid){stopSavedCommentWatches();savedCommentViewOwner=uid;}
 const posts=new Set(state.posts.map(post=>post.id));
 for(const [key,watch] of watches){
   const saved=state.savedComments.get(key);
   if(!saved||!posts.has(saved.postId)||saved.postId!==watch.postId||saved.commentId!==watch.commentId){
     watches.delete(key);watch.unsubscribe();
   }
 }
 for(const [key,saved] of state.savedComments){
   const {postId,commentId}=saved||{};
   if(watches.has(key)||!posts.has(postId)||typeof commentId!=='string'||!commentId)continue;
   const watch={postId,commentId,loading:true,comment:null,unsubscribe:()=>{}};
   watches.set(key,watch);
   const finish=comment=>{
     if(savedCommentViewUid()!==uid||savedCommentViewOwner!==uid||watches.get(key)!==watch)return;
     watch.loading=false;watch.comment=comment;render();
   };
   watch.unsubscribe=firebase.onSnapshot(ref('posts',postId,'comments',commentId),snapshot=>finish(snapshot.data()),()=>finish(null));
 }
}
function followedCommentReadKey(postId,commentId){
 return 'followed-comment:'+postId+':'+commentId;
}
function isNotificationRead(item){
 return state.notificationReads.has(item.readKey)||
   (['comment','comment-reply'].includes(item.type)&&state.notificationReads.has(followedCommentReadKey(item.postId,item.commentId)));
}
const eventReminderOptions={eve:'Na véspera',day:'No dia',both:'Na véspera e no dia',off:'Desligados'};
const eventHobbyAlertScopes={city:'Presenciais na minha cidade',online:'Online',both:'Online e na minha cidade'};
function eventMatchesCity(event,city,group){
 if(eventFormat(event)==='online'||!city||city==='brasil')return false;
 if(typeof event.city==='string'&&event.city.trim())return cityKey(event.city)===city;
 return cityKey(group?.location)===city||String(event.location||'').split(/[,;\n]/).some(part=>cityKey(part)===city);
}
function eventMatchesProfileCity(event,group=state.groups.find(item=>item.id===event.groupId)){
 return eventMatchesCity(event,cityKey(myLocation()),group);
}
function eventLocationWithCity(event){
 const location=String(event.location||'').trim(),city=String(event.city||'').trim();
 if(!city||norm(location).includes(norm(city)))return location;
 return [location,city].filter(Boolean).join(', ');
}
function matchesHobbyEventAlert(event,alert){
 if(!alert)return false;
 if(eventFormat(event)==='online')return alert.scope==='online'||alert.scope==='both';
 if(alert.scope!=='city'&&alert.scope!=='both')return false;
 return eventMatchesProfileCity(event);
}
function renderEventHobbyAlerts(){
 const choices=[...state.eventHobbyAlerts].sort(([a],[b])=>a.localeCompare(b,'pt-BR'));
 return modalWrap('Alertas por hobby',`<form id="event-hobby-alert-form" data-draft="true" class="form-stack">
 <p>Receba avisos no sino sobre novos encontros dos hobbies que escolher.</p>
 <label class="field">Hobby${topicSelect()}</label>
 <label class="field">Quais encontros<select class="select" name="scope" required>
 ${Object.entries(eventHobbyAlertScopes).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}
 </select></label>
 <p class="mini muted">Cidade do perfil: ${esc(myLocation())}. O aviso usa a cidade do evento ou, em eventos sem esse campo, a cidade do local ou da comunidade.</p>
 <button type="submit" class="btn btn-primary" ${!state.eventHobbyAlertsLoaded||state.busy?'disabled':''}>Salvar alerta</button>
 ${state.eventHobbyAlertsLoaded&&!choices.length?'<p class="mini muted">Nenhum alerta configurado.</p>':''}
 ${choices.map(([hobby,alert])=>`<div class="card toggle-row" style="padding:10px;flex-wrap:wrap;justify-content:space-between">
 <div><strong>${esc(hobby)}</strong><p class="mini muted">${esc(eventHobbyAlertScopes[alert.scope])}</p></div>
 <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline btn-small" data-action="edit-event-hobby-alert" data-id="${esc(hobby)}">Editar</button>
 <button type="button" class="btn btn-outline btn-small" data-action="remove-event-hobby-alert" data-id="${esc(hobby)}" ${state.busy?'disabled':''}>Desligar</button></div></div>`).join('')}
 </form>`);
}
function notificationItems(){
 const items=state.notifications.map(item=>({...item,key:item.id}));
 const uid=me();
 if(uid){
   for(const thread of state.threads){
     const actorId=thread.participants?.find(id=>id!==uid),createdAt=state.latestInboundAt.get(thread.id);
     if(actorId&&createdAt&&unreadThread(thread.id)&&!directThreadMuted(thread.id)&&!isArchivedDirectThread(thread.id)){
       items.push({type:'direct-inbound',actorId,createdAt,key:'direct-inbound:'+thread.id});
     }
   }
   const followed=new Set(state.followingIds);
   const joined=new Set(state.groups.filter(group=>group.members?.includes(uid)).map(group=>group.id));
   for(const notice of nowNotices){
     if(joined.has(notice.groupId)&&notice.expiresAt>now()){
       items.push({...notice,type:'now-mutual',key:'now-mutual:'+notice.matchId});
     }
   }
   const recent=now()-7*86400000;
   const blocked=new Set(state.blockedIds);
   for(const post of state.posts){
     if(post.userId===uid||!Number.isFinite(post.createdAt)||post.createdAt<recent||post.createdAt>now())continue;
     const isGroup=joined.has(post.groupId);
     if(isGroup?!isUnseenGroupPost(post,uid,blocked,now()):post.groupId||!followed.has(post.userId))continue;
     items.push({type:isGroup?'group-publication':'followed-publication',actorId:post.userId,
       groupId:post.groupId,postId:post.id,createdAt:post.createdAt,key:'publication:'+post.id});
   }
   for(const mode of ['global','community']){
     const position=readCommunityPosition(communityReadingKey(mode));
     if(!position)continue;
     const latest=chatMessages(mode).findLast(message=>message.id&&message.senderId!==uid&&!blocked.has(message.senderId)
       &&compareCommunityPositions(communityMessagePosition(message),position)>0);
     if(latest)items.push({type:'community-inbound',mode,actorId:latest.senderId,
       createdAt:latest.createdAt,key:'community-inbound:'+mode+':'+latest.id});
   }
 }
 if(uid&&state.notificationSettings.interactions!==false){
   const blocked=new Set(state.blockedIds);
   for(const post of state.posts){
     if(post.userId!==uid||post.groupIntroduction!==true||!Array.isArray(post.welcomedBy))continue;
     const count=post.welcomedBy.filter(id=>id!==uid&&!blocked.has(id)).length;
     if(count)items.push({type:'group-welcome',postId:post.id,groupId:post.groupId,count,
       key:'group-welcome:'+post.id,createdAt:post.welcomesChangedAt||post.createdAt});
   }
 }
 if(uid){
   const groups=state.groups.filter(group=>group.weeklyQuestionPostId&&group.members?.includes(uid)&&!state.mutedCommunityIds.has(group.id));
   if(groups.length){
     const posts=new Map(state.posts.map(post=>[post.id,post]));
     for(const group of groups){
       const post=posts.get(group.weeklyQuestionPostId);
       if(post?.groupId!==group.id)continue;
       items.push({type:'weekly-question',groupId:group.id,postId:post.id,actorId:post.userId,
         key:'weekly-question:'+group.id+':'+post.id,createdAt:group.weeklyQuestionChangedAt||post.createdAt});
     }
   }
 }
 const directComments=new Set(state.notificationSettings.interactions===false?[]:state.notifications
   .filter(item=>item.type==='comment'||item.type==='comment-reply').map(item=>followedCommentReadKey(item.postId,item.commentId)));
 for(const [postId,watch] of state.followedPostWatches){
   for(const comment of watch.entries){
     const key=followedCommentReadKey(postId,comment.id);
     if(comment.userId===me()||directComments.has(key))continue;
     items.push({type:'followed-comment',postId,commentId:comment.id,actorId:comment.userId,createdAt:comment.createdAt,key});
   }
 }
 const date=new Date(),day=localDateKey(date),nextDay=tomorrow(date);
 const savedSearchAlerts=[...state.savedEventSearches.values()].filter(search=>search.alertSince).map(savedSearchAlert);
 for(const event of state.events){
   const alert=state.eventHobbyAlerts.get(event.hobby);
   const since=alert?.since?.toMillis?.();
   if(!alert&&!savedSearchAlerts.length)continue;
   const created=newEventAlertTime(event,day);
   if(!Number.isFinite(created))continue;
   const group=state.groups.find(item=>item.id===event.groupId);
   const search=savedSearchAlerts.find(item=>matchesSavedSearchAlert(event,item,created,group));
   if(!search&&!(Number.isFinite(since)&&created>=since&&matchesHobbyEventAlert(event,alert)))continue;
   items.push({type:'event-hobby-alert',eventId:event.id,eventTitle:event.title,actorId:event.createdBy,
     groupId:event.groupId,createdAt:created,key:'event-hobby-alert:'+event.id,searchName:search?.name,searchId:search?.id});
 }
 const reminders=state.notificationSettings.eventReminders||'eve';
 const reminderTime=new Date(date.getFullYear(),date.getMonth(),date.getDate()).getTime();
 const latestNews=productNews[0];
 if(me()&&latestNews)items.push({
   type:'product-news',news:latestNews,key:'product-news:'+latestNews.id,createdAt:Date.parse(latestNews.date)
 });
 for(const item of state.myProductFeedback||[]){
   if(item.status==='resolved'&&item.reviewedAt)items.push({
     type:'feedback-resolved',feedbackId:item.id,key:'feedback-resolved:'+item.id,createdAt:item.reviewedAt,hasResolution:!!item.resolution
   });
   if(item.status==='in-review'&&item.resolutionChoice==='needs-help'&&item.reviewedAt)items.push({
     type:'feedback-resumed',feedbackId:item.id,key:'feedback-resumed:'+item.id,createdAt:item.reviewedAt
   });
 }
 for(const item of state.receivedTestimonials)items.push({type:'testimonial',actorId:item.id,key:'testimonial-'+item.id,createdAt:item.createdAt});
 for(const group of state.groups.filter(canManageGroup)){
   for(const item of state.reportNotices.get(group.id)||[])items.push({
     type:'report',groupId:group.id,key:'report-'+group.id+':'+item.id,createdAt:item.createdAt
   });
 }
 for(const event of state.events){
   const onDay=(reminders==='day'||reminders==='both')&&isConfirmedEventOn(event,day);
   const onEve=(reminders==='eve'||reminders==='both')&&isConfirmedEventOn(event,nextDay);
   if(onDay||onEve)items.push({
     type:'event-reminder',eventId:event.id,eventTitle:event.title,eventTime:viewerEventSchedule(event).time,
     onDay,key:(onDay?'event-reminder-today:':'event-reminder:')+event.id,createdAt:reminderTime
   });
   const savedAt=state.savedEventDates.get(event.id)?.toMillis?.();
   const changedAt=event.scheduleChangedAt?.toMillis?.();
   const confirmedCancellation=event.cancelled===true&&event.attendees?.includes(me())&&event.createdBy!==me();
   if(confirmedCancellation&&Number.isFinite(changedAt))items.push({
     type:'confirmed-event-cancellation',eventId:event.id,event,key:'confirmed-event-cancellation:'+event.id+':'+event.revision,createdAt:changedAt
   });
   else if(changedAt>savedAt&&event.createdBy!==me())items.push({
     type:'saved-event-change',eventId:event.id,groupId:event.groupId,event,key:'saved-event-change:'+event.id+':'+event.revision,createdAt:changedAt
   });
   if(canReadEventBulletins(event)&&event.createdBy!==me()){
     for(const item of state.eventBulletins.get(event.id)?.entries||[])items.push({
       type:'event-bulletin',eventId:event.id,groupId:event.groupId,bulletinId:item.id,key:'event-bulletin:'+event.id+':'+item.id,
       actorId:event.createdBy,createdAt:item.createdAt
     });
   }
   const deadline=eventSeatOffer(event);
   if(deadline&&(!event.groupId||pollMember(event.groupId)))items.push({
     type:'event-seat',eventId:event.id,key:'event-seat:'+event.id,createdAt:deadline-EVENT_OFFER_MS
   });
 }
 for(const [groupId,watch] of state.pollWatches){
   if(!pollMember(groupId))continue;
   for(const poll of watch.polls){
     const base={groupId,poll,actorId:poll.createdBy};
     if(!pollClosed(poll))items.push({...base,type:'poll-open',key:'poll-open:'+groupId+':'+poll.id,createdAt:poll.createdAt});
     else if(watch.ballots.get(poll.id))items.push({...base,type:'poll-result',key:'poll-result:'+groupId+':'+poll.id,createdAt:poll.endsAt});
   }
 }
 return items.filter(item=>!state.blockedIds.includes(item.actorId)
   && state.notificationSettings[notificationCategoryByType.get(item.type)]!==false
   && !(communityNoticeTypes.has(item.type)&&state.mutedCommunityIds.has(item.groupId)))
   .map(item=>{
     const time=typeof item.createdAt==='number'?item.createdAt:item.createdAt?.toMillis?.();
     return {...item,time,readKey:['event-reminder','followed-comment'].includes(item.type)?item.key:item.key+':'+time};
   }).filter(item=>Number.isFinite(item.time))
   .sort((a,b)=>b.time-a.time).slice(0,50);
}
function markNotificationsRead(items){
 const keys=items.flatMap(item=>['comment','comment-reply'].includes(item.type)&&state.followedPosts.has(item.postId)?
   [item.readKey,followedCommentReadKey(item.postId,item.commentId)]:[item.readKey]);
 state.notificationReads=new Set(mergeNotificationReads([...state.notificationReads],keys));
 const sync=state.notificationReadSync;
 if(!sync||!keys.length)return;
 sync.pending=new Set(mergeNotificationReads(readPendingNotifications(sync.uid),[...sync.pending],keys));
 persistPendingNotifications(sync);
 void syncNotificationReads();
}
function notificationButton(mobile=false){
 const count=notificationItems().filter(item=>!isNotificationRead(item)).length;
 const badge=count?`<span class="unread-count" aria-hidden="true">${count}</span>`:'';
 return `<button class="${mobile?'circle-btn':'nav-btn'}" data-action="notifications" title="Notificações" aria-label="Notificações${count?', '+count+' não lidas':''}">${icon('bell')}${mobile?'':'<span>Notificações</span>'}${badge}</button>`;
}
function notificationIcon(type){
 if(type==='now-mutual')return 'spark';
 if((typeof type==='string'&&type.startsWith('event-'))||['saved-event-change','confirmed-event-cancellation'].includes(type))return 'calendar';
 if(['direct-inbound','community-inbound','comment','comment-reply','followed-comment'].includes(type))return 'chat';
 if(communityNoticeTypes.has(type)||type==='group-welcome')return 'users';
 if(type==='follow')return 'user';
 if(type==='testimonial')return 'heart';
 return 'bell';
}
function renderNotifications(){
 const items=notificationItems();
 const unread=items.filter(item=>!isNotificationRead(item));
 const filter=state.notificationFilter;
 const list=(filter==='unread'?unread:items).map(item=>{
   const isUnread=!isNotificationRead(item);
   const actor=member(item.actorId)?.name||'Alguém';
   const group=state.groups.find(group=>group.id===item.groupId);
   const message={
     follow:actor+' começou a seguir você.',
     'direct-inbound':actor+' enviou uma mensagem direta.',
     'now-mutual':'Sua combinação no HobbyHub Now foi aceita pelas duas pessoas.',
     'community-inbound':item.mode==='global'?'Nova mensagem no chat global.':'Nova mensagem no chat da sua comunidade.',
     'followed-publication':actor+' fez uma nova publicação.',
     'group-publication':'Nova publicação em '+(group?.name||'uma comunidade')+'.',
     comment:actor+' comentou na sua publicação.',
     'comment-reply':actor+' respondeu ao seu comentário.',
     'followed-comment':actor+' comentou em uma publicação que você acompanha.',
     testimonial:actor+' enviou um depoimento para você.',
     'group-welcome':(item.count===1?'1 pessoa deu':item.count+' pessoas deram')+' boas-vindas à sua apresentação.',
     'weekly-question':'Nova pergunta da semana em '+(group?.name||'uma comunidade')+'.',
     report:'Nova denúncia em '+(group?.name||'uma comunidade')+'.',
     'poll-open':'Nova enquete em '+(group?.name||'uma comunidade')+(item.poll?.question?' · '+item.poll.question:''),
     'poll-result':'Resultado da enquete em '+(group?.name||'uma comunidade')+(item.poll?.question?' · '+item.poll.question:''),
     'event-bulletin':'Recado do organizador · '+(state.events.find(event=>event.id===item.eventId)?.title||'Evento'),
     'event-seat':'Uma vaga está reservada para você · '+(state.events.find(event=>event.id===item.eventId)?.title||'Evento'),
     'event-hobby-alert':item.searchName?'Novo evento em '+item.searchName+' · '+item.eventTitle:'Novo encontro · '+item.eventTitle,
     'event-reminder':(item.onDay?'Hoje: ':'Amanhã: ')+item.eventTitle+(item.eventTime?' · às '+item.eventTime:''),
     'saved-event-change':(item.event?.cancelled===true?'Evento salvo cancelado · ':'Seu evento salvo mudou · ')+item.event?.title,
     'confirmed-event-cancellation':'Evento confirmado cancelado · '+item.event?.title,
     'feedback-resolved':'Seu feedback foi resolvido',
     'feedback-resumed':'A equipe retomou a análise do seu feedback',
     'product-news':item.news?.title,
     'event-answer':'Sua pergunta foi respondida · '+(state.events.find(event=>event.id===item.eventId)?.title||'Evento')
   }[item.type];
   const label={follow:'Abrir perfil',comment:'Abrir comentários','comment-reply':'Ver resposta','followed-comment':'Ver comentário',testimonial:'Ver depoimentos','group-welcome':'Abrir apresentação','weekly-question':'Abrir conversa',report:'Abrir denúncias','poll-open':'Abrir enquete','poll-result':'Ver resultado','event-answer':'Ver resposta','event-seat':'Ver vaga','event-reminder':'Ver evento','event-hobby-alert':'Ver evento','event-bulletin':'Ler recado','saved-event-change':'Ver evento','confirmed-event-cancellation':'Ver evento','feedback-resolved':item.hasResolution?'Ver resposta':'Ver feedback','feedback-resumed':'Ver feedback','product-news':'Ver novidades'}[item.type];
   const actionLabel=label||({ 'direct-inbound':'Abrir conversa','community-inbound':'Abrir chat','now-mutual':'Ver combinação',
     'followed-publication':'Abrir publicação','group-publication':'Abrir publicação' })[item.type]||'Abrir aviso';
   const changes=item.event?eventChangeDescriptions(item.event).map(change=>`<li>${esc(change)}</li>`).join(''):'';
   const date=item.type==='product-news'?productNewsDate.format(item.time):when(item.time);
   return `<article class="card notification-row${isUnread?' notification-unread':''}">
   <button type="button" class="notification-open" data-action="open-notification" data-id="${esc(item.readKey)}">
   <span class="notification-icon">${icon(notificationIcon(item.type))}</span>
   <span class="notification-copy"><span class="notification-meta">${isUnread?'<strong>Nova</strong>':''}<small>${esc(date)}</small></span>
   <span class="notification-message">${esc(message||'Nova atividade no HobbyHub')}</span>
   <span class="notification-destination">${actionLabel} ${icon('arrow')}</span></span></button>
   ${isUnread?`<button type="button" class="circle-btn notification-read" data-action="read-notification" data-id="${esc(item.readKey)}" title="Marcar como lida" aria-label="Marcar como lida: ${esc(message||'Nova atividade no HobbyHub')}">${icon('check')}</button>`:''}
   ${changes?`<ul class="mini notification-changes">${changes}</ul>`:''}
   ${item.searchId?`<button type="button" class="text-action notification-extra" data-action="view-saved-event-search-news" data-id="${esc(item.searchId)}">Ver novidades</button>`:''}
   </article>`;
 }).join('');
 const options=[['unread','Novas'],['all','Todas']].map(([id,label])=>
   `<button type="button" id="notification-filter-${id}" class="filter ${filter===id?'active':''}" data-action="notification-filter" data-value="${id}" aria-pressed="${filter===id}">${label}${id==='unread'&&unread.length?` <span class="notification-filter-count">${unread.length}</span>`:''}</button>`).join('');
 const emptyMessage=filter==='unread'?'Você está em dia. Nenhuma notificação nova.':'Nenhuma notificação por enquanto.';
 return modalWrap('Notificações',`<div class="notification-center">
 <div class="notification-toolbar"><div class="notification-filters" role="group" aria-label="Filtrar notificações">${options}</div>
 <button type="button" class="text-action" data-action="notification-settings">Configurar avisos</button></div>
 ${unread.length?'<button type="button" class="text-action notification-mark-all" data-action="read-notifications">Marcar todas como lidas</button>':''}
 ${list||`<p class="tip">${emptyMessage}</p>`}</div>`);
}
const mobilePushCategories=Object.freeze({
 pushDirect:'Mensagens privadas',
 pushFeed:'Publicações do feed',
 pushCommunities:'Comunidades e grupos',
 pushNow:'HobbyHub Now',
 pushGlobal:'Chat global'
});
function mobilePushCategoryEnabled(id,settings=state.notificationSettings){
 const preference=id==='pushNow' ? settings.pushNow ?? settings.pushCommunities : settings[id];
 return preference!==false;
}
function renderMobilePushCategories(){
 return Object.entries(mobilePushCategories).map(([id,label])=>{
   const enabled=mobilePushCategoryEnabled(id);
   return `<button type="button" class="btn btn-outline" role="switch" aria-checked="${enabled}" aria-label="${esc(label)}"
   data-action="toggle-mobile-push-category" data-id="${id}" ${!state.notificationSettingsLoaded||state.busy?'disabled':''}>${esc(label)} · ${enabled?'Ligado':'Desligado'}</button>`;
 }).join('');
}
function renderReconnectPreference(){
 const enabled=state.notificationSettings.pushReconnect===true;
 if(!reconnectClientEnabled&&!enabled)return '';
 return `<section class="card quick-start-card" aria-label="HobbyHub Reconnect"><strong>HobbyHub Reconnect</strong><p class="mini muted">Receba até dois lembretes por semana com a maioridade confirmada. Você pode desligar a qualquer momento. Seu tempo de inatividade não é monitorado.</p><button type="button" class="btn btn-outline btn-small" role="switch" aria-label="Lembretes de retorno" aria-checked="${enabled}" data-action="toggle-reconnect" ${!state.notificationSettingsLoaded||state.busy?'disabled':''}>Lembretes de retorno · ${enabled?'Ligado':'Desligado'}</button>${!reconnectClientEnabled?'<p class="mini muted">Piloto indisponível. Você ainda pode desativar sua preferência.</p>':''}</section>`;
}
function renderNotificationSettings(){
 const groupNames=new Map(state.groups.map(group=>[group.id,group.name]));
 const muted=[...state.mutedCommunityIds].map(id=>({id,name:String(groupNames.get(id)||'Comunidade indisponível')}));
 muted.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const communities=muted.map(({id,name})=>`<div class="card toggle-row" style="padding:12px;justify-content:space-between;flex-wrap:wrap">
 <span>${esc(name)}</span><button class="text-action" data-action="restore-community-notices" data-id="${esc(id)}"
 aria-label="Reativar avisos de ${esc(name)}" ${state.busy?'disabled':''}>Reativar avisos</button></div>`).join('');
 return modalWrap('Configurar avisos',`<div class="form-stack">
 ${renderQuickDeviceSettings()}
 <section class="form-stack mobile-push-categories" aria-label="Categorias de avisos no celular"><h3>Avisos no celular por categoria</h3>
 <p class="muted">Estas escolhas valem para a bandeja em todos os aparelhos da sua conta. O sino do HobbyHub mantém suas próprias preferências.</p>
 ${renderMobilePushCategories()}</section>
 ${renderReconnectPreference()}
 ${state.notificationSettingsLoaded?'':'<p class="tip" role="status">Carregando preferências…</p>'}
 ${Object.entries(notificationCategories).map(([id,label])=>{
   const enabled=state.notificationSettings[id]!==false;
   return `<button class="btn btn-outline" role="switch" aria-checked="${enabled}" aria-label="${esc(label)}"
   data-action="toggle-notification-setting" data-id="${id}" ${state.notificationSettingsLoaded?'':'disabled'}>${esc(label)} · ${enabled?'Ligado':'Desligado'}</button>`;
 }).join('')}
 <section class="form-stack" aria-label="Lembretes de eventos"><h3>Lembretes de eventos</h3>
 <div class="filters" role="group" aria-label="Quando receber lembretes de eventos">${Object.entries(eventReminderOptions).map(([value,label])=>{
   const selected=(state.notificationSettings.eventReminders||'eve')===value;
   return `<button class="filter ${selected?'active':''}" aria-pressed="${selected}" data-action="set-event-reminders" data-value="${value}" ${!state.notificationSettingsLoaded||state.busy?'disabled':''}>${label}</button>`;
 }).join('')}</div></section>
 <p class="tip">Reservas de vaga e cancelamentos de eventos com presença confirmada sempre aparecem no sino.</p>
 <section class="form-stack" aria-label="Comunidades silenciadas"><h3>Comunidades silenciadas</h3>
 ${!state.mutedCommunitiesLoaded?'<p class="tip">Carregando comunidades…</p>':communities||'<p class="tip">Você ainda não silenciou nenhuma comunidade.</p>'}</section>
 <button class="text-action" data-action="notifications">Voltar aos avisos</button></div>`);
}
function unreadBadge(tab) {
 const count=tab==='messages'?state.threads.filter(thread=>!directThreadMuted(thread.id)&&unreadThread(thread.id)).length:0;
 return count?`<span class="unread-count"><span aria-hidden="true">${count>99?'99+':count}</span><span class="sr-only">${count} ${count===1?'conversa não lida':'conversas não lidas'}</span></span>`:'';
}
function groupNewsNavCount(){
 const unread=groupUnreadNews();
 return state.groups.reduce((count,group)=>count+(group.members?.includes(me())?(unread.get(group.id)?.count||0):0),0);
}
function navWithGroupNews(tab,button,count){
 if(tab!=='groups'||!count)return button;
 return `<div class="nav-group-slot">${button}<button type="button" class="group-news-shortcut unread-count" data-action="open-unseen-group-news" aria-label="Abrir ${count} ${count===1?'publicação não vista':'publicações não vistas'} dos meus grupos">${count>99?'99+':count}</button></div>`;
}
function renderSidebar(groupNewsCount) {
  return `<aside class="sidebar">${brand()}<nav class="nav-items" aria-label="Menu principal">${nav.map(([tab,title,ico])=>navWithGroupNews(tab,`<button class="nav-btn ${state.tab===tab?'active':''}" data-action="tab" data-tab="${tab}">${icon(ico)} <span>${title}</span>${unreadBadge(tab)}</button>`,groupNewsCount)).join('')}${notificationButton()}</nav>
  <div class="sidebar-cta"><button class="btn btn-primary" data-action="compose">${icon('plus')} Nova publicação</button></div>
  <div class="sidebar-footer"><button data-action="theme">${icon(state.dark?'sun':'moon')} ${state.dark?'Tema claro':'Tema escuro'}</button><p>Feito para viver mais daquilo que você ama. ✨</p><small>HobbyHub © ${new Date().getFullYear()}</small></div></aside>`;
}
function renderBottomNav(groupNewsCount){
  const items=[['home','Início','home'],['explore','Explorar','compass'],['events','Eventos','calendar'],['compose','','plus'],['groups','Grupos','users'],['messages','Chat','chat'],['profile','Perfil','user']];
  return `<nav class="bottom-nav" aria-label="Navegação móvel">${items.map(([tab,title,ico])=>navWithGroupNews(tab,`<button data-action="${tab==='compose'?'compose':'tab'}" ${tab!=='compose'?`data-tab="${tab}"`:'aria-label="Criar publicação"'} ${state.tab===tab?'aria-current="page"':''} class="${state.tab===tab?'active':''} ${tab==='compose'?'add-nav':''}">${icon(ico)}${title?`<span>${title}</span>`:''}${unreadBadge(tab)}</button>`,groupNewsCount)).join('')}</nav>`;
}
function titleBar() {
 const titles={home:['Seu cantinho no mundo','Descubra algo novo hoje.'],explore:['Explorar',''],groups:['Suas comunidades','Um lugar para cada paixão.'],events:['Encontros & experiências','Da conversa para a vida real.'],messages:['Mensagens','Boas conexões começam com uma conversa.'],saved:['Seus favoritos','Tudo o que vale revisitar.'],profile:['Seu perfil','Sua história começa com o que você ama.']};
 const [title,sub]=titles[state.tab]||titles.home;
 return `<div class="page-head"><div><h1>${title}</h1>${sub?`<p>${sub}</p>`:''}</div><div class="page-actions">${state.tab==='explore'?'':`<label class="head-search">${icon('search')}<input id="global-search" aria-label="Pesquisar" placeholder="Buscar no HobbyHub..." value="${esc(state.search)}" data-live-search="true"></label>`}<button class="circle-btn" data-action="theme" aria-label="Alterar tema">${icon(state.dark?'sun':'moon')}</button></div></div>`;
}
function renderRight() {
 const people=state.homeBlocksLoaded?state.members.filter(p=>p.uid!==me()&&!state.blockedIds.includes(p.uid)&&!state.followingIds.includes(p.uid)).slice(0,3):[];
 const groups=state.groups.filter(g=>!(g.members||[]).includes(me())).slice(0,2);
 return `<aside class="rightbar"><div class="card right-card"><div class="right-title"><h3>Pessoas para conhecer</h3><button data-action="explore">Ver todas</button></div>
 ${people.length?people.map(p=>`<div class="suggestion">${avatar(p)}<div style="min-width:0;flex:1"><div class="label">${esc(short(p.name,18))}</div><div class="sublabel">${esc(short(p.location,22))}</div></div><button class="btn btn-soft btn-small" data-action="follow" data-id="${esc(p.uid)}">${icon('plus')}</button></div>`).join(''):'<p class="tip">Convide seus amigos para fazer parte da primeira turma.</p>'}</div>
 <div class="right-promo"><span class="eyebrow" style="color:#703d37">DESAFIO DA SEMANA</span><h3>Experimente algo novo.</h3><p>Descubra um hobby que combina com você.</p><button data-action="quiz">Fazer descoberta ${icon('arrow')}</button></div>
 <div class="card right-card"><div class="right-title"><h3>Comunidades em destaque</h3><button data-action="discover-groups">Explorar</button></div>
 ${groups.length?groups.map(g=>`<div class="suggestion"><span class="avatar">${emoji(g.hobby)}</span><div style="min-width:0;flex:1"><div class="label">${esc(short(g.name,23))}</div><div class="sublabel">${(g.members||[]).length} membros</div></div></div>`).join(''):'<p class="tip">As primeiras comunidades estão esperando criadores.</p>'}</div>
 </aside>`;
}
function eventChangeDescriptions(event) {
 if(event.cancelled===true)return ['O evento foi cancelado pelo organizador.'];
 const previous=event.previousSchedule;
 if(previous?.revision!==event.revision)return ['Confira as informações atualizadas do evento.'];
 const formatDate=value=>String(value||'').split('-').reverse().join('/');
 const changes=[];
 const oldSchedule=viewerEventSchedule({...previous,timeZone:previous.timeZone??event.timeZone,endTime:previous.endTime??event.endTime});
 const schedule=viewerEventSchedule(event);
 if(oldSchedule.date!==schedule.date)changes.push(`Data alterada de ${formatDate(oldSchedule.date)} para ${formatDate(schedule.date)}.`);
 if(oldSchedule.time!==schedule.time)changes.push(`Horário alterado de ${oldSchedule.time} para ${schedule.time}.`);
 if((previous.timeZone??event.timeZone??'')!==(event.timeZone||''))changes.push('Fuso horário do encontro atualizado.');
 if(oldSchedule.endTime!==schedule.endTime||oldSchedule.endDate!==schedule.endDate&&schedule.endTime){
   changes.push(schedule.endTime?`Novo horário de término: ${schedule.endTime}.`:'Horário de término removido.');
 }
 if(Object.hasOwn(previous,'city')&&previous.city!==(event.city||''))changes.push(event.city?'Cidade atualizada para '+event.city+'.':'Cidade removida do evento.');
 if(previous.location!==event.location)changes.push(`Local alterado de ${previous.location} para ${event.location}.`);
 return changes.length?changes:['Confira as informações atualizadas do evento.'];
}
function renderEventNotices() {
 if(!state.eventReadsLoaded)return '';
 const notices=state.events.filter(event=>viewerEventSchedule(event).date>=today()&&event.attendees?.includes(me())&&event.revision>(state.eventReads.get(event.id)||0));
 if(!notices.length)return '';
 return `<section class="card" style="padding:16px;margin-bottom:16px" aria-label="Avisos dos seus eventos"><h2 style="font-size:16px;margin:0 0 8px">Avisos dos seus eventos</h2>
 <div class="form-stack">${notices.slice(0,3).map(event=>`<div><strong>${event.cancelled===true?'Evento cancelado':'O evento mudou'} · ${esc(event.title)}</strong><p class="mini">${esc(eventChangeDescriptions(event)[0])}</p><button class="text-action" data-action="view-event-notice" data-id="${esc(event.id)}">Ver aviso</button></div>`).join('')}</div></section>`;
}
function renderLayout() {
 if(!state.profile)return `<div class="splash"><span class="splash-mark" aria-hidden="true"><img class="mark-day" src="./brand/symbol.svg" alt="" width="60" height="60"><img class="mark-night" src="./brand/symbol-light.svg" alt="" width="60" height="60"></span><h1>HobbyHub</h1><p>Preparando seu perfil...</p>${state.alerts.length?`<div class="error-banner">${esc(state.alerts[0])}</div><button data-action="logout" class="btn btn-outline">Sair da conta</button>`:''}</div>`;
 if(operationsPage)return renderOperationsCenter();
 if(closureReviewPage)return renderClosureQueue();
 if(audioReviewPage)return `<main class="main-column"><section class="card" style="max-width:560px;margin:2rem auto;padding:20px">
 <h1>Revisar áudio denunciado</h1>
 ${renderAudioReviewQueue()}
 <details><summary>Buscar pelo código da denúncia</summary>
 <form id="review-audio-form" class="form-stack">
 <label class="field">Código da denúncia<input class="input" name="reportId" maxlength="180" pattern="[A-Za-z0-9_\\-]+" required></label>
 <button class="btn btn-primary" type="submit">Carregar áudio</button>
 <p role="status" class="muted"></p><div data-review-player></div></form></details>
 <a href="./?operacao=1">Central de operação</a><a href="./">Voltar ao HobbyHub</a>
 </section></main>`;
 const content={home:renderHome,explore:renderExplore,groups:renderGroups,events:renderEvents,messages:renderMessages,saved:renderSaved,profile:renderProfile};
 const groupNewsCount=groupNewsNavCount();
 return `<div class="layout ${state.tab==='events'?'event-agenda-layout':''} ${state.tab==='messages'&&state.mobileChatOpen&&!state.allSavedDirect?'mobile-chat-detail':''}">${renderSidebar(groupNewsCount)}<div class="main-column"><div class="mobile-header">${brand()}<div class="toggle-row">${notificationButton(true)}<button data-action="tab" data-tab="saved" class="circle-btn" aria-label="Salvos">${icon('bookmark')}</button><button data-action="theme" class="circle-btn" aria-label="Alternar tema">${icon(state.dark?'sun':'moon')}</button></div></div>
 ${state.alerts.length?`<div class="error-banner">${icon('info')} <span>${esc(state.alerts[0])}</span></div>`:''}
 ${titleBar()}${state.tab==='explore'?'':`<label class="mobile-search">${icon('search')}<input id="mobile-search" aria-label="Pesquisar no HobbyHub" placeholder="Buscar pessoas, grupos e publicações..." value="${esc(state.search)}" data-live-search="true"></label>`}${state.tab==='home'?renderAgePreparationAnnouncement()+renderAgeTransitionNotice():''}${renderEventNotices()}${(content[state.tab]||renderHome)()}</div>${renderRight()}</div>${renderBottomNav(groupNewsCount)}${renderModal()}`;
}
async function loadOperationsAccess(){
 const uid=me();
 if(!operationsPage||!uid||operationsAccess?.loading)return;
 const access={loading:true};
 operationsAccess=access;ageOperationsView=null;
 render();
 const onlyProbe=firebase.where(firebase.documentId(),'==','hobbyhub-operations-probe');
 const closureCollection=firebase.collection(db,'artifacts',PROJECT,'accountClosureRequests');
 // Use the same server-side restrictions as the two queues and avoid fetching real records.
 const checks=[
   firebase.query(col('reports'),onlyProbe,firebase.where('status','==','pending'),
     firebase.where('targetType','==','privateMessage'),
     firebase.where('reason','in',audioReviewReasons.map(reason=>'áudio · '+reason)),firebase.limit(1)),
   firebase.query(closureCollection,onlyProbe,firebase.limit(1))
 ];
 const results=await Promise.allSettled(checks.map(query=>firebase.getDocsFromServer(query)));
 if(operationsAccess!==access||me()!==uid)return;
 [access.audio,access.closure]=results.map(result=>result.status==='fulfilled');
 access.error=results.some(result=>result.status==='rejected'&&result.reason?.code!=='permission-denied');
 if(access.closure){
   const user=auth?.currentUser;
   if(user&&user.uid===uid){
     const result=await requestAgeOperations(user,'access');
     if(operationsAccess!==access||me()!==uid)return;
     access.age=result?.authorized===true;
   }
 }
 access.loading=false;
 render();
}
async function requestAgeOperations(user,action){
 if(!user?.emailVerified||!requestAppCheckToken)return null;
 try{
   const [token,appToken]=await Promise.all([user.getIdToken(),requestAppCheckToken()]);
   if(auth.currentUser!==user||!token||!appToken)return null;
   const response=await fetch(ageOperationsEndpoint,{method:'POST',credentials:'omit',cache:'no-store',
     headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Firebase-AppCheck':appToken},
     body:JSON.stringify({action}),signal:AbortSignal.timeout(35000)});
   if(!response.ok||auth.currentUser!==user)return null;
   const result=await response.json();
   return auth.currentUser===user?result:null;
 }catch{return null;}
}
async function loadAgeOperations(){
 const user=auth?.currentUser;
 if(!operationsPage||!operationsAccess?.age||!user||ageOperationsView?.loading)return;
 const view={loading:true};ageOperationsView=view;render();
 const result=await requestAgeOperations(user,'summary');
 if(ageOperationsView!==view||auth.currentUser!==user)return;
 const fields=['total','verified','pending','notConfirmed','valid','expired','enrolled'];
 const valid=fields.every(key=>Number.isSafeInteger(result?.[key])&&result[key]>=0&&result[key]<=100001)
   &&Number.isSafeInteger(result?.asOf)&&result.asOf>=0&&typeof result.capped==='boolean';
 view.loading=false;
 if(valid)view.data=result;else view.error=true;
 render();
}
function renderAgeAdaptationPlan(){
 return `<section class="form-stack age-ops-plan" aria-label="Cronograma de adaptação">
 <h3>Cronograma de adaptação</h3>
 <span class="mini muted">Planejamento · nenhuma data está ativada por esta tela.</span>
 <ol class="age-ops-timeline">
 <li><time datetime="2026-12-13">Dezembro de 2026</time><strong>Preparação e revisão</strong><span>Inventário de contas, custos, privacidade e validação do piloto.</span></li>
 <li><time datetime="2027-01-11T09:00:00-03:00">11/01/2027 · 9h</time><strong>Aviso antecipado</strong><span>Reforçar o comunicado e orientar sobre os prazos de adaptação.</span></li>
 <li><time datetime="2027-01-25T09:00:00-03:00">25/01/2027 · 9h</time><strong>Novos cadastros</strong><span>Proposta de exigir a confirmação antes do acesso social, preservando o prazo dos membros existentes.</span></li>
 <li><time datetime="2027-02-24T09:00:00-03:00">24/02/2027 · 9h</time><strong>Fim da adaptação</strong><span>Proposta de aplicar a exigência aos membros existentes; suporte e revisão permanecem acessíveis.</span></li>
 </ol>
 <p class="tip">Horário de Brasília. As etapas dependem de testes reais, cobertura do inventário, revisão e decisão de lançamento. O cronograma desta tela não modifica permissões.</p>
 <p class="tip">Comunicado antecipado publicado em 13/12/2026. A confirmação voluntária está disponível. As datas de exigência seguem o calendário previsto e dependem da validação final.</p><a class="text-action" href="./seguranca-etaria.html#transition-title">Ler comunicado publicado</a>
 <a class="text-action" href="./?entrada-18=1">Testar entrada 18+ do piloto existente</a>
 <a class="text-action" href="./idade-inscricao-previa.html">Revisar prévia do novo cadastro</a>
 </section>`;
}
function renderAgeOperations(){
 const view=ageOperationsView,d=view?.data;
 const metric=(title,n)=>`<article class="card age-ops-metric"><strong>${n===100001?'100.001+':n.toLocaleString('pt-BR')}</strong><span>${title}</span></article>`;
 return `<section class="form-stack age-ops-panel" aria-label="Acompanhamento da aferição">
 <h2>Aferição de idade</h2><p class="muted">Ambiente Live · indicadores agregados, sem acesso a documentos ou resultados individuais. O painel não modifica o cronograma nem libera acesso.</p>
 <button type="button" class="btn btn-soft" data-action="load-age-operations" ${view?.loading?'disabled':''}>${d?'Atualizar indicadores':'Consultar indicadores'}</button>
 ${view?.loading?'<p role="status">Consultando indicadores…</p>':view?.error?'<p role="status">Não foi possível consultar os indicadores. Confira a conexão e as permissões da conta.</p>':''}
 ${d?`<p class="mini">Consulta em ${esc(new Date(d.asOf).toLocaleString('pt-BR'))} · valores de registros, não o total de membros.</p>
 <div class="age-ops-grid">${metric('Registros Live',d.total)}${metric('Último estado: adulto confirmado',d.verified)}${metric('Provas dentro do prazo registrado',d.valid)}${metric('Provas com prazo vencido',d.expired)}${metric('Pendentes',d.pending)}${metric('Não confirmados',d.notConfirmed)}${metric('Inscrições de adaptação',d.enrolled)}</div>
 <p class="tip">Contagens podem se sobrepor; uma prova vigente no registro não garante acesso social. Não confirmado não significa menor de idade. Falhas técnicas não estão incluídas como reprovação.${d.capped?' Algumas contagens atingiram o limite da consulta.':''}</p>`:''}
 ${renderLaunchMonitoring(d?.launch,metric,Boolean(d))}
 ${renderAgeAdaptationPlan()}
 <h3>Previsão de custos Kai</h3><p class="muted">Informe a quantidade de IDs Live distintos no mês UTC, conforme o painel Kai. Não usamos o total de registros acima como faturamento.</p>
 <label class="field">Sessões distintas no mês<input class="input" type="number" min="0" max="100000000" step="1" data-age-cost-sessions placeholder="Ex.: 100"></label>
 <label class="field">Câmbio estimado (R$/US$)<input class="input" type="number" min="0.01" max="1000" step="0.01" value="6" data-age-cost-fx></label>
 <output class="tip" data-age-cost-result aria-live="polite">10.000 sessões incluídas; US$ 0,02 por excedente, conforme tabela pública. Estimativa sem impostos e Firebase.</output>
 <div class="form-stack"><a class="text-action" href="https://portal.k-id.com/" target="_blank" rel="noopener noreferrer">Conferir uso e faturamento na Kai</a><a class="text-action" href="https://console.cloud.google.com/billing" target="_blank" rel="noopener noreferrer">Conferir despesas do Firebase</a></div>
 <h3>Atendimento e revisão</h3><p class="muted">Oriente quem enfrenta falhas ou discorda do resultado. Não peça documento, selfie, senha ou código por e-mail. Nenhuma decisão etária pode ser aprovada neste painel.</p>
 <a class="text-action" href="https://console.cloud.google.com/logs/query?project=hubbyhub-98c71" target="_blank" rel="noopener noreferrer">Consultar erros técnicos (Google Cloud)</a><a class="text-action" href="./seguranca-etaria.html">Central de segurança etária</a><a class="text-action" href="mailto:hobbyhubsuporte@gmail.com?subject=Revis%C3%A3o%20da%20aferi%C3%A7%C3%A3o%20de%20idade">Abrir e-mail de suporte</a>
 </section>`;
}
function renderLaunchMonitoring(launch,metric,loaded){
 const date=at=>esc(new Date(at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}));
 const {kai,reconnect}=launch||{};
 const status={
  scheduled:'Envio agendado.',
  waiting:'Aguardando o resultado do envio.',
  unreported:'Nenhum resumo da execução encontrado para a janela.',
  unavailable:'Resumo do envio temporariamente indisponível.'
 };
 return `<section class="form-stack" aria-label="Acompanhamento do lançamento">
 <h3>Primeira semana da confirmação voluntária</h3>
 ${kai?`<p class="mini muted">De ${date(kai.start)} até ${date(kai.end)}, horário de Brasília.</p>
 <div class="age-ops-grid">${metric('Registros com última atividade na semana',kai.activity)}${metric('Registros com confirmação 18+ na semana',kai.confirmed)}</div>
 <p class="mini muted">São contados os últimos registros disponíveis no servidor. Aberturas da tela antes de uma resposta da k-ID não entram na contagem.</p>
 ${kai.errors?`<div class="age-ops-grid">${metric('Falhas técnicas na autenticação',kai.errors.auth)}${metric('Falhas técnicas ao receber resultado',kai.errors.claim)}${metric('Falhas técnicas ao consultar resultado',kai.errors.status)}</div>`:'<p class="mini muted">Contagem de falhas técnicas indisponível.</p>'}`
 :`<p class="mini muted">${loaded?'Resumo da primeira semana indisponível nesta consulta.':'Consulte os indicadores para ver o período e os totais.'}</p>`}
 <h3>Primeiro envio do Reconnect</h3>
 ${reconnect?`<p class="mini muted">${date(reconnect.at)} · horário de Brasília.</p>
 ${reconnect.state==='reported'?`<div class="age-ops-grid">${metric('Contas com tentativa de envio',reconnect.attempted)}${metric('Contas com envio aceito pelo Firebase',reconnect.sent)}${metric('Contas puladas na execução',reconnect.skipped)}${metric('Falhas no processamento',reconnect.failed)}</div>
 <p class="mini muted">Um envio aceito pelo Firebase ainda pode não aparecer no aparelho.</p>`:`<p>${status[reconnect.state]||status.unavailable}</p>`}`
 :'<p class="mini muted">Agendado para 22 de dezembro, às 18h de Brasília.</p>'}
 </section>`;
}
function updateAgeCost(target){
 const section=target.closest('.age-ops-panel');
 if(!section||!operationsAccess?.age)return;
 const input=section.querySelector('[data-age-cost-sessions]'),fx=section.querySelector('[data-age-cost-fx]'),out=section.querySelector('[data-age-cost-result]');
 const n=Number(input.value),rate=Number(fx.value);
 if(input.value===''||fx.value===''||!Number.isSafeInteger(n)||n<0||n>100000000||!Number.isFinite(rate)||rate<0.01||rate>1000){
   out.textContent='Informe sessões inteiras e um câmbio positivo.';return;
 }
 const usd=Math.max(0,n-10000)*2/100;
 const brl=usd*rate;
 const status=n>=9500?'Revisar imediatamente a previsão.':n>=8500?'Atenção: 85% ou mais da franquia.':n>=7000?'Acompanhar: 70% ou mais da franquia.':'Dentro da faixa incluída publicada.';
 out.textContent=`Estimativa Kai: US$ ${usd.toFixed(2)} · ${brl.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}. ${status} Não inclui Firebase, impostos ou taxas.`;
}
function renderOperationsCenter(){
 const access=operationsAccess;
 const links=[
   access?.audio&&['./?revisar-audio=1','Denúncias de áudio','Abra a fila para ouvir a mídia denunciada e acompanhar a revisão.'],
   access?.closure&&['./?encerramentos=1','Pedidos de exclusão','Acompanhe os pedidos, o bloqueio de sessões e a conclusão.'],
   (access?.audio||access?.closure)&&['mailto:hobbyhubsuporte@gmail.com','Suporte e privacidade','Abra o e-mail publicado para atendimento.']
 ].filter(Boolean);
 return `<main class="main-column"><section class="card form-stack" style="max-width:640px;margin:2rem auto;padding:20px">
 <h1>Central de operação</h1>
 ${access?.loading||!access?'<p role="status">Verificando permissões…</p>':''}
 ${access?.error?'<p role="status">Não foi possível confirmar todas as permissões.</p><button type="button" class="btn btn-soft" data-action="retry-operations-access">Tentar novamente</button>':''}
 ${access&&!access.loading&&!access.error&&!links.length?'<p role="status">A Central está disponível para contas autorizadas.</p>':''}
 ${links.map(([url,title,description])=>`<article class="card form-stack" style="padding:12px"><a class="text-action" href="${url}">${title}</a><p class="muted">${description}</p></article>`).join('')}
 ${access?.age?renderAgeOperations():access?.closure&&!access.loading?'<p class="tip">Acompanhamento etário: acesso específico necessário. Se você é o operador autorizado, recarregue o HobbyHub e tente novamente.</p>':''}
 <a href="./">Voltar ao HobbyHub</a></section></main>`;
}
function renderClosureQueue(){
 const queue=closureView;
 const actionLabels={received:'Confirmar titularidade',verified:'Bloquear sessões',blocked:'Registrar conclusão'};
 return `<main class="main-column"><section class="card form-stack" style="max-width:620px;margin:2rem auto;padding:20px">
 <h1>Pedidos de exclusão</h1>
 <button type="button" class="btn btn-soft" data-action="load-closure-queue" ${queue?.loading?'disabled':''}>Carregar pedidos</button>
 ${queue?.loading?'<p role="status">Carregando…</p>':queue?.error?'<p role="status">A fila está disponível para a equipe autorizada.</p>':
    queue?.items?.map(item=>`<article class="card form-stack" style="padding:12px">
     <strong>${esc(closureLabels[item.status])}</strong>
     <small>Conta ${esc(item.id)} · ${esc(item.createdAt?.toDate?.().toLocaleString('pt-BR')||'')}</small>
     ${item.status==='blocked'?'<p class="muted">Antes de registrar a conclusão, confira o encerramento da conta, os dados selecionados e os registros de aferição nos bancos privados. Confirme com o fornecedor a revogação das sessões aplicáveis.</p>':''}
     <button class="btn btn-outline" type="button" data-action="advance-closure" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>${actionLabels[item.status]}</button>
     </article>`).join('')||(queue?'<p role="status">Nenhum pedido pendente.</p>':'')}
 <a href="./?operacao=1">Central de operação</a><a href="./">Voltar ao HobbyHub</a></section></main>`;
}
async function loadClosureView(admin=false){
 const uid=me(),view={loading:true};
 if(!uid)return;
 closureView=view;
 if(admin)render();else openModal('account-closure');
 try{
   if(admin){
     const collection=firebase.collection(db,'artifacts',PROJECT,'accountClosureRequests');
     const query=firebase.query(collection,firebase.where('status','in',['received','verified','blocked']),firebase.limit(25));
     const snapshot=await firebase.getDocsFromServer(query);
     view.items=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}))
       .sort((a,b)=>(a.createdAt?.toMillis?.()||0)-(b.createdAt?.toMillis?.()||0));
   }else{
     view.status=(await firebase.getDocFromServer(closureRequestRef(uid))).data()?.status;
   }
 }catch{view.error=true;}
 view.loading=false;
 if(closureView===view&&me()===uid&&(admin||state.modal==='account-closure'))render();
}
function topicButtons(selected,action='topic') {return `<div class="topics" aria-label="Interesses">${[{name:'Todos',emoji:'✨'},...TOPICS].map(t=>`<button data-action="${action}" data-topic="${esc(t.name)}" class="topic ${selected===t.name?'active':''}"><span>${t.emoji}</span> ${esc(t.name)}</button>`).join('')}</div>`;}
function recapEventButton(post){
 const event=state.events.find(item=>item.id===post.eventRecapId&&item.groupId===post.groupId);
 return event?`<button class="text-action" data-action="view-event" data-id="${esc(event.id)}">Ver encontro</button>`:'';
}
function eventRecapButton(event){
 const post=state.posts.find(item=>item.eventRecapId===event.id&&item.groupId===event.groupId);
 return post?`<button class="btn btn-outline btn-small" data-action="comments" data-id="${esc(post.id)}">Ler relato</button>`:'';
}
function postOptionsButton(post){
 return me()?`<button class="post-action" data-action="post-options" data-id="${esc(post.id)}" aria-label="Opções da publicação" aria-haspopup="dialog">⋯</button>`:'';
}
function editedPostLabel(post){
 return post.editedAt?'<small class="muted">Editado</small>':'';
}
function postCard(post) {
 const likes=Array.isArray(post.likes)?post.likes:[];
 const liked=likes.includes(me()),saved=state.savedIds.includes(post.id);
 const owner=post.userId===me(),author=authorName(post);
 return `<article class="card post"><div class="post-head">${avatar({avatar:member(post.userId)?.avatar || post.userAvatar})}
 <div class="author"><button data-action="person" data-id="${esc(post.userId)}">${esc(author)}</button><small>${icon('map')} ${esc(post.location||'Comunidade')} · ${when(post.createdAt)}</small></div>
 <span class="post-category"><span aria-hidden="true">${emoji(post.hobby)}</span> ${esc(post.hobby||'Interesses')}</span>
 ${postOptionsButton(post)}</div>
 ${post.groupId?`<button class="pill post-community" data-action="view-group" data-id="${esc(post.groupId)}">${icon('users')} ${esc(short(state.groups.find(g=>g.id===post.groupId)?.name||'Comunidade',34))}</button>`:''}
 ${post.content?`<div class="post-copy">${esc(post.content)}</div>`:''}${renderSharedMedia(post,'na publicação')}${editedPostLabel(post)}
 ${recapEventButton(post)}
 ${post.format==='highlight'?`<div class="post-visual"><span class="emoji">${emoji(post.hobby)}</span><div><small>Uma paixão, mil possibilidades</small><br><strong>Compartilhe o que faz você feliz.</strong></div></div>`:''}
 <div class="post-stats"><span>${likes.length} ${likes.length===1?'curtida':'curtidas'}</span></div>
 <div class="post-actions"><button class="post-action ${liked?'liked':''}" data-action="like" data-id="${esc(post.id)}" aria-label="Curtir" aria-pressed="${liked}">${icon('heart')} ${liked?'Curtido':'Curtir'}</button>
 <button class="post-action" data-action="comments" data-id="${esc(post.id)}">${icon('chat')} ${state.tab==='explore'?'Abrir publicação':'Comentar'}</button>
 <button class="post-action ${saved?'bookmarked':''}" data-action="save" data-id="${esc(post.id)}" aria-label="Salvar publicação" aria-pressed="${saved}">${icon('bookmark')} ${saved?'Salvo':'Salvar'}</button>
 <button class="post-action" data-action="share-post" data-id="${esc(post.id)}" aria-label="Compartilhar publicação" title="Compartilhar">${icon('send')} <span>Compartilhar</span></button>
 ${owner?'':`<button class="post-action" data-action="report-post" data-id="${esc(post.id)}" aria-label="Denunciar publicação" title="Denunciar">${icon('info')}</button>`}</div></article>`;
}
const HOME_FEED_PAGE_SIZE=12;
const HOME_FEED_MAX=120;
let homeFeedWindow={key:'',limit:HOME_FEED_PAGE_SIZE};
function resetHomeFeedWindow(){homeFeedWindow={key:'',limit:HOME_FEED_PAGE_SIZE};}
function homeFeedScope(){return JSON.stringify([me(),state.feed,state.topic,norm(state.search)]);}
function homeFeedLimit(){return homeFeedWindow.key===homeFeedScope()?homeFeedWindow.limit:HOME_FEED_PAGE_SIZE;}
function filteredPosts(posts=state.posts) {
 let found=[...posts];
 if(state.feed==='local'&&state.tab==='home')found=found.filter(p=>locate(p.location));
 if(state.feed==='following'&&state.tab==='home')found=found.filter(p=>state.followingIds.includes(p.userId));
 if(state.topic!=='Todos'&&state.tab==='home')found=found.filter(p=>p.hobby===state.topic);
 const q=norm(state.search);if(q)found=found.filter(p=>norm([p.content,p.hobby,p.location,authorName(p)].join(' ')).includes(q));
 return found.slice(0,HOME_FEED_MAX);
}
function isConfirmedEventOn(event,day){
 return Boolean(me()&&event.cancelled!==true&&event.attendees?.includes(me())&&viewerEventSchedule(event).date===day);
}
function conflictingEvents(event){
 if(!hasCalendarSchedule(event)||!me())return [];
 const start=eventTimeInstant(event),end=eventTimeInstant(event,eventEndTime(event));
 return state.events.filter(other=>{
   if(other.id===event.id||other.cancelled===true||!other.attendees?.includes(me())||!hasCalendarSchedule(other))return false;
   const otherStart=eventTimeInstant(other),otherEnd=eventTimeInstant(other,eventEndTime(other));
   return start===otherStart||(otherStart>start&&otherStart<end)||(start>otherStart&&start<otherEnd);
 });
}
function leaveEventConflict(){
 const conflict=state.eventConflict;
 state.eventConflict=null;
 if(conflict?.fromDetail)openModal('event-detail');
 else closeModal();
}
function renderEventReminders(day=tomorrow()) {
 const events=state.events.filter(event=>isConfirmedEventOn(event,day))
  .sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b)));
 if(!events.length)return '';
 return `<section class="card" style="padding:16px;margin-bottom:16px" aria-label="Lembretes dos seus eventos">
   <h2 style="font-size:16px;margin:0 0 8px">Seus eventos de amanhã</h2>
   <div class="form-stack">${events.map(event=>`<div>
     <strong>${esc(event.title)}</strong>
     <p class="mini">${eventTimeLabel(event)?`Às ${esc(eventTimeLabel(event))} · `:''}${eventFormat(event)==='online'?'Online':esc(eventLocationWithCity(event)||'Local a combinar')}</p>
     <button class="text-action" data-action="view-event" data-id="${esc(event.id)}">Abrir evento</button>
   </div>`).join('')}</div>
 </section>`;
}
function confirmedEventsToday(date=new Date()){
 const day=localDateKey(date);
 return state.events.filter(event=>isConfirmedEventOn(event,day))
   .sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b)));
}
function renderTodayEvents(date=new Date()){
 const events=confirmedEventsToday(date);
 if(!events.length)return '';
 const time=date.toTimeString().slice(0,5);
 const next=events.find(event=>viewerEventSchedule(event).time>=time);
 return `<section class="card form-stack" style="padding:16px;margin-bottom:16px" aria-label="Seus eventos de hoje">
 <h2 style="font-size:16px;margin:0">Seus eventos de hoje</h2>
 ${events.map(event=>`<article class="card form-stack" style="padding:12px">
 <div class="toggle-row" style="flex-wrap:wrap"><strong>${esc(event.title)}</strong>${event===next?'<span class="pill">Próximo encontro</span>':''}</div>
 <p class="mini">${eventTimeLabel(event)?`Às ${esc(eventTimeLabel(event))} · `:''}${eventFormat(event)==='online'?'Online':esc(event.location||'Local a combinar')}</p>
 <div class="toggle-row" style="flex-wrap:wrap"><button class="text-action" data-action="view-event" data-id="${esc(event.id)}">Ver evento</button>
 ${eventDirectionsLink(event)}${renderHomeEventRoom(event)}</div>
 </article>`).join('')}</section>`;
}
function weeklyEligibleGroups(){
 const uid=me();
 if(!uid||!state.profile||!state.groupsLoaded||!state.homeBlocksLoaded)return [];
 return state.groups.filter(group=>group&&typeof group.id==='string'&&group.id&&group.members?.includes(uid)&&!state.blockedIds.includes(group.createdBy)&&!state.mutedCommunityIds.has(group.id));
}
function weeklyCommunityActivities(now=new Date()){
 const current=now.getTime();
 const end=new Date(now);
 end.setDate(end.getDate()+7);
 const joined=new Map(weeklyEligibleGroups().map(group=>[group.id,group]));
 return state.events.flatMap(event=>{
   const group=joined.get(event.groupId);
   if(!group||!eventDiscoverable(event)||!hasCalendarSchedule(event))return [];
   const start=eventTimeInstant(event);
   return start>current&&start<end.getTime()?[{event,group,start}]:[];
 }).sort((a,b)=>a.start-b.start||a.event.id.localeCompare(b.event.id));
}
function weeklyCommunityActivity(now=new Date()){
 return weeklyCommunityActivities(now)[0]||null;
}
function renderWeeklyActivity(now=new Date()){
 if(!me()||!state.profile||!state.homeBlocksLoaded||!state.groupsLoaded||!state.eventsLoaded)return '';
 const activity=weeklyCommunityActivity(now);
 if(!activity){
   const canUseNow=state.user?.emailVerified===true&&weeklyEligibleGroups().length>0;
   return `<section class="card weekly-activity" aria-labelledby="weekly-activity-title">
   <div><h2 id="weekly-activity-title">Atividade da semana</h2><p class="mini muted">Nenhum encontro com horário marcado nas suas comunidades para os próximos sete dias.</p></div>
   <button type="button" class="btn btn-outline btn-small" data-action="${canUseNow?'now-home':'upcoming-events'}">${canUseNow?'Combinar pelo Now':'Ver próximos eventos'}</button></section>`;
 }
 const {event,group,start}=activity;
 const schedule=viewerEventSchedule(event);
 const label=event.attendees?.includes(me())?'Ver minha presença':event.waitlist?.includes(me())?'Ver lista de espera':'Participar do evento';
 return `<section class="card weekly-activity" aria-labelledby="weekly-activity-title">
 <div><h2 id="weekly-activity-title">Atividade da semana</h2>
 <p class="weekly-activity-name">${esc(event.title)}</p>
 <p class="mini muted">${esc(group.name)} · <time datetime="${new Date(start).toISOString()}">${esc(dateLabel(schedule.date))} · ${esc(eventTimeLabel(event,schedule))}</time>${event.timeZone?' (seu horário)':''}</p></div>
 <button type="button" class="btn btn-primary btn-small" data-action="view-event" data-id="${esc(event.id)}">${label}</button></section>`;
}
let enrollmentPilotRun=null;
function renderEnrollmentPilot(){
 if(!ageEntryPilot||!state.ageEntryRequired||!state.user?.emailVerified)return '';
 const run=enrollmentPilotRun;
 return `<section class="card form-stack email-preparation-notice" aria-label="Piloto de inscrição">
 <strong>Piloto de inscrição 18+</strong>
 <p class="mini muted">Ao iniciar, você registra sua participação no banco privado do piloto. O HobbyHub guarda o identificador da conta, a data de criação e os dados da inscrição, e consulta sua confirmação na k-ID. <a href="./seguranca-etaria.html#direitos">Ajuda e exclusão</a></p>
 <button class="btn btn-soft" type="button" data-action="run-enrollment-pilot" ${run?.busy?'disabled':''}>${run?'Conferir novamente':'Iniciar inscrição piloto'}</button>
 <p role="status">${esc(run?.message||'Participação voluntária.')}</p></section>`;
}
async function runEnrollmentPilot(){
 const user=auth?.currentUser;
 if(!ageEntryPilot||!state.ageEntryRequired||!user?.emailVerified||state.user!==user||enrollmentPilotRun?.busy)return;
 const run={busy:true,message:'Conferindo sua inscrição…'};
 enrollmentPilotRun=run;
 const current=()=>enrollmentPilotRun===run&&auth.currentUser===user&&state.user===user;
 render();
 try{
   const [token,appToken]=await Promise.all([user.getIdToken(),requestAppCheckToken()]);
   if(!current())return;
   if(!token||!appToken)throw Error();
   const response=await fetch('https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubEnrollmentPilot',{
     method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(35000),
     headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Firebase-AppCheck':appToken},
     body:JSON.stringify({action:'voluntary'})
   });
   if(!response.ok||(await response.json()).state!=='pilot_enrolled')throw Error();
   if(!current())return;
   run.message='Inscrição confirmada. Consultando a k-ID e o Firebase…';render();
   const result=await checkLiveAgeEntry(user,true);
   if(!current())return;
   if(result!=='verified_adult_live'){
     run.message='Inscrição salva. A confirmação da k-ID está pendente. Atualize a entrada ou solicite ajuda.';
     return;
   }
   const required=await ageRequirementState(user);
   if(!current())return;
   const allowed=required==='required'&&await ageRuleProbe(user,'ageAccessCheck');
   run.message=allowed?'Inscrição, maioridade e acesso confirmados.':'Inscrição salva. Aguardando autorização de acesso. Confira novamente em instantes.';
 }catch{
   run.message='Não foi possível confirmar a inscrição. Tente novamente ou consulte a ajuda.';
 }finally{
   if(current()){run.busy=false;render();}
 }
}
function renderEmailPreparationNotice(){
 const user=state.user;
 if(!user?.uid||!user.email||user.emailVerified!==false||emailPreparationDismissedUid===user.uid)return '';
 return `<section class="card form-stack email-preparation-notice" aria-label="Segurança da sua conta">
 <div class="email-preparation-copy"><strong>Proteja sua conta</strong><p class="mini muted">Confirme seu e-mail para ajudar a manter o acesso à sua conta. Esta orientação não muda as regras atuais do HobbyHub.</p></div>
 <div class="toggle-row email-preparation-actions"><button type="button" class="btn btn-soft btn-small" data-action="verify-account-email" ${state.changingEmailVerification?'disabled':''}>Enviar confirmação</button><button type="button" class="btn btn-outline btn-small" data-action="refresh-account-email" ${state.changingEmailVerification?'disabled':''}>Já confirmei</button><button type="button" class="text-action" data-action="dismiss-email-preparation">Agora não</button></div>
 </section>`;
}
// Local, explainable discovery: only already-loaded community metadata.
function homeDiscoverSuggestions(){
 const uid=me(),profile=state.profile;
 if(!uid||!profile||!state.groupsLoaded||!state.homeBlocksLoaded)return [];
 const interests=new Set((Array.isArray(profile.hobbies)?profile.hobbies:[]).filter(h=>typeof h==='string').map(norm).filter(Boolean));
 const blocked=new Set(state.blockedIds);
 const seen=new Set();
 return state.groups.filter(group=>{
   if(!group||typeof group.id!=='string'||!group.id||typeof group.name!=='string'||!group.name.trim()||!Array.isArray(group.members)||group.members.includes(uid)||blocked.has(group.createdBy)||state.mutedCommunityIds.has(group.id)||seen.has(group.id))return false;
   seen.add(group.id);return interests.has(norm(group.hobby));
 }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id)).slice(0,3);
}
const dailyConversationPrompts=Object.freeze([
 'Qual hobby você gostaria de experimentar pela primeira vez?',
 'O que você aprendeu recentemente fazendo algo que ama?',
 'Qual atividade ajuda você a desacelerar?',
 'Que dica daria a alguém começando seu hobby?',
 'Qual projeto criativo você gostaria de realizar?',
 'Que experiência você gostaria de compartilhar com outras pessoas?',
 'Qual pequeno progresso no seu hobby merece ser celebrado?',
 'Que livro, música ou atividade despertou sua curiosidade?',
 'Que habilidade você gostaria de ensinar a alguém?',
 'Qual hobby você gostaria de retomar?',
 'O que torna uma boa companhia para praticar seu hobby?',
 'Qual descoberta você fez esta semana?',
 'Que atividade você faria em uma tarde livre?',
 'Qual hobby mais surpreendeu você?'
]);
function dailyConversationPrompt(at=now()){
 const day=Math.floor((at-3*3600000)/86400000);
 return dailyConversationPrompts[((day%dailyConversationPrompts.length)+dailyConversationPrompts.length)%dailyConversationPrompts.length];
}
// Editorial challenges rotate by Brasília civil week. No enrollment, points or extra writes.
const weeklyChallenges=Object.freeze([
 'Experimente uma técnica nova no seu hobby e conte como foi.',
 'Crie algo simples com materiais ou recursos que você já tem.',
 'Revisite um projeto antigo e compartilhe uma descoberta.',
 'Reserve um momento para praticar seu hobby e reflita sobre a experiência.',
 'Compartilhe uma dica que teria ajudado você quando começou.',
 'Encontre uma inspiração e descreva o que gostaria de experimentar.',
 'Aprenda um pequeno detalhe novo e explique com suas palavras.',
 'Mostre um processo criativo ou conte sobre algo que você aprendeu.'
]);
function weeklyChallengePrompt(at=now()){
 const day=Math.floor((at-3*3600000)/86400000);
 const week=Math.floor((day+3)/7);
 return weeklyChallenges[((week%weeklyChallenges.length)+weeklyChallenges.length)%weeklyChallenges.length];
}
function renderWeeklyChallenge(){
 if(!me()||!state.profile)return '';
 return `<article class="card home-challenge-card" aria-labelledby="home-challenge-title"><div><span class="eyebrow">HOBBYHUB CHALLENGES</span><h3 id="home-challenge-title">Desafio criativo da semana</h3><p>${esc(weeklyChallengePrompt())}</p><p class="mini muted">Participe no seu ritmo. Se quiser, compartilhe uma publicação; não há ranking, prêmio ou obrigação.</p></div><button type="button" class="btn btn-soft btn-small" data-action="challenge-compose">Compartilhar experiência</button></article>`;
}
// Optional next steps derived only from existing session state; no completion tracking.
function missionSuggestions(){
 const uid=me();
 if(!uid||!state.profile)return [];
 const interests=Array.isArray(state.profile.hobbies)&&state.profile.hobbies.some(h=>typeof h==='string'&&norm(h));
 const group=state.groupsLoaded&&state.homeBlocksLoaded?state.groups.filter(g=>g&&typeof g.id==='string'&&g.id&&Array.isArray(g.members)&&g.members.includes(uid)&&!state.mutedCommunityIds.has(g.id)&&!state.blockedIds.includes(g.createdBy)).sort((a,b)=>a.id.localeCompare(b.id))[0]:null;
 const first=group?{key:'community',target:group.id,title:'Converse com sua comunidade',description:'Abra um grupo do qual você já faz parte e participe quando quiser.',label:'Abrir meu grupo'}:!interests?{key:'interests',title:'Descubra seus interesses',description:'Escolha os hobbies que deseja incluir no seu perfil.',label:'Escolher hobbies'}:{key:'discover',title:'Conheça uma comunidade',description:'Explore grupos e encontre um espaço que combine com você.',label:'Descobrir grupos'};
 return [first,{key:'read',title:'Inspire-se com outras pessoas',description:'Leia publicações e, se desejar, compartilhe uma ideia ou comentário.',label:'Explorar publicações'}];
}
function renderMissions(){
 const missions=missionSuggestions();if(!missions.length)return '';
 return `<article class="card home-missions-card" aria-labelledby="home-missions-title"><span class="eyebrow">HOBBYHUB MISSIONS</span><h3 id="home-missions-title">Pequenos passos, novas conexões</h3><p class="mini muted">Sugestões opcionais para aproveitar a HobbyHub. Não registramos a conclusão destas atividades.</p><details><summary>Ver sugestões de participação</summary><div class="home-missions-list">${missions.map(m=>`<div class="home-mission-row"><div><strong>${esc(m.title)}</strong><p class="mini muted">${esc(m.description)}</p></div><button type="button" class="btn btn-outline btn-small" data-action="mission-open" data-value="${esc(m.key)}" data-id="${esc(m.target||'')}">${esc(m.label)}</button></div>`).join('')}</div></details></article>`;
}
let homeLocalRequest=null;
function homeLocalCityKey(value){
 const label=typeof value==='string'?value.trim():'';
 const key=cityKey(label);
 return label&&validProfileCity(label)&&key&&!['brasil','online','a combinar','a definir','nao informado','nao informada','remoto','virtual'].includes(key)?key:'';
}
async function openHomeLocalAgenda(){
 const user=state.user,uid=me();
 if(!uid||!state.profile||state.tab!=='home'||state.modal||homeLocalRequest)return;
 const request={user};homeLocalRequest=request;
 const current=()=>homeLocalRequest===request&&state.user===user&&me()===uid&&state.tab==='home'&&!state.modal;
 try{
   const snapshot=await firebase.getDoc(privateProfileCityRef(uid));
   if(!current())return;
   const city=homeLocalCityKey(snapshot.data()?.location);
   if(!city){showToast('Informe sua cidade em Editar perfil para usar a agenda local.',true);return;}
   state.eventFilter='upcoming';state.eventSearch='';state.eventHobby='';state.eventCommunity='';state.eventFormat='in-person';state.eventCityFilter='city:'+city;state.eventFiltersOpen=true;state.eventAgendaView='list';setTab('events');
 }catch{if(current())showToast('Não foi possível consultar sua cidade. Tente novamente.',true);}
 finally{if(homeLocalRequest===request)homeLocalRequest=null;}
}
// Informational program preview: no badge, count, enrolment or new data collection.
function renderFoundersInfo(){
 if(!me()||!state.profile)return '';
 return modalWrap('HobbyHub Founders',`<div class="form-stack founders-info"><span class="eyebrow">MEMBROS FUNDADORES</span><h2>Faça parte da história.</h2><p>Estamos preparando um programa de reconhecimento para até 50 membros fundadores convidados. A seleção e a concessão do reconhecimento ainda serão validadas pela equipe.</p><section class="founders-benefits" aria-label="Proposta do programa"><h3>O que estamos preparando</h3><ul><li>Reconhecimento opcional no perfil.</li><li>Convites voluntários para testar novidades.</li><li>Um espaço para compartilhar ideias e construir a comunidade.</li></ul></section><p class="mini">Não há inscrição automática, recompensa financeira, participação societária ou privilégios de moderação. Você pode usar a HobbyHub normalmente sem participar.</p><button type="button" class="btn btn-soft" data-action="send-feedback">Enviar uma ideia à equipe</button><button type="button" class="btn btn-ghost" data-action="close">Fechar</button></div>`);
}
function renderFoundersHome(){
 if(!me()||!state.profile)return '';
 return '<article class="card founders-home"><div><span class="eyebrow">HOBBYHUB FOUNDERS</span><h3>Uma comunidade construída por pessoas.</h3><p class="mini">Conheça a proposta para os membros fundadores e ajude a construir a HobbyHub.</p></div><button type="button" class="btn btn-outline btn-small" data-action="founders-info">Conhecer o programa</button></article>';
}
// Weekly is an on-demand summary of existing session data, never a scheduled delivery.
function weeklyDigest(date=new Date()){
 if(!me()||!state.profile)return null;
 const ready=state.groupsLoaded&&state.homeBlocksLoaded;
 const eventsReady=ready&&state.eventsLoaded;
 const newsReady=ready&&state.groupNewsReadsLoaded;
 const groups=new Set(weeklyEligibleGroups().map(g=>g.id));
 const current=date.getTime(),blocked=new Set(state.blockedIds);
 const news=new Set();
 if(newsReady)for(const post of state.posts){
   if(post&&typeof post.id==='string'&&post.id&&groups.has(post.groupId)&&post.createdAt>=current-7*86400000&&isUnseenGroupPost(post,me(),blocked,current))news.add(post.id);
 }
 return {events:eventsReady?weeklyCommunityActivities(date).slice(0,3):null,news:newsReady?news.size:null,challenge:weeklyChallengePrompt(current)};
}
function renderWeeklyDigest(date=new Date()){
 if(state.tab!=='home')return '';
 const digest=weeklyDigest(date);if(!digest)return '';
 return modalWrap('HobbyHub Weekly',`<div class="form-stack weekly-digest"><span class="eyebrow">SUA SEMANA NA HOBBYHUB</span><h3>Encontros, ideias e novidades</h3><p class="mini muted">Resumo dos dados disponíveis nesta sessão, não uma lista completa. Consulte quando quiser.</p>
 <section class="card weekly-digest-item"><h4>Próximos sete dias</h4>${digest.events===null?'<p class="mini">Agenda indisponível nesta sessão.</p>':digest.events.length?digest.events.map(({event,group,start})=>`<div class="weekly-digest-row"><div><strong>${esc(event.title)}</strong><p class="mini">${esc(group.name)} · <time datetime="${new Date(start).toISOString()}">${esc(dateLabel(viewerEventSchedule(event).date))} · ${esc(eventTimeLabel(event))}</time></p></div><button type="button" class="btn btn-outline btn-small" data-action="weekly-open-event" data-id="${esc(event.id)}" aria-label="Abrir encontro: ${esc(event.title)}">Ver encontro</button></div>`).join(''):'<p class="mini">Nenhum encontro com horário marcado nas comunidades disponíveis.</p>'}<button type="button" class="btn btn-outline btn-small" data-action="weekly-agenda">Abrir agenda</button></section>
 <section class="card weekly-digest-item"><h4>Novidades das suas comunidades</h4><p class="mini">${digest.news===null?'Novidades indisponíveis nesta sessão.':digest.news===0?'Nenhuma publicação recente não vista identificada.':digest.news+' '+(digest.news===1?'publicação recente não vista':'publicações recentes não vistas')+' nos últimos sete dias.'}</p><button type="button" class="btn btn-outline btn-small" data-action="weekly-news">Ver novidades</button></section>
 <section class="card weekly-digest-item"><h4>Desafio criativo da semana</h4><p>${esc(digest.challenge)}</p><button type="button" class="btn btn-soft btn-small" data-action="weekly-challenge">Escrever sobre o desafio</button></section>
 <p class="mini muted">Participação opcional. Abrir este resumo não marca novidades como vistas e não envia notificações.</p></div>`);
}
// The optional discovery panel is in memory only and belongs to the current account.
let homeDiscoveryOwner='';
function homeDiscoveryExpanded(){return Boolean(me()&&homeDiscoveryOwner===me());}
function renderHomeDiscovery(){
 if(!me()||!state.profile)return '';
 const expanded=homeDiscoveryExpanded();
 return `<section class="card home-discover-section home-discovery-hub" aria-labelledby="home-discover-title">
 <div class="section-head"><h2 id="home-discover-title">Descubra algo novo</h2></div>
 <p class="mini muted">Encontre comunidades, ideias e atividades no seu ritmo.</p>
 <div class="home-discovery-shortcuts"><button type="button" class="btn btn-outline btn-small" data-action="home-discover">Explorar comunidades</button><button type="button" class="btn btn-outline btn-small" data-action="weekly-digest">Resumo da semana</button><button type="button" class="btn btn-soft btn-small" data-action="home-discovery-toggle" aria-expanded="${expanded}" aria-controls="home-discovery-details">${expanded?'Recolher opções':'Mais opções de descoberta'}</button></div>
 <div id="home-discovery-details" ${expanded?'':'hidden'}>${expanded?renderHomeDiscoveryDetails():''}</div></section>`;
}
function renderHomeDiscoveryDetails(){
 const suggestions=homeDiscoverSuggestions();
 const hasInterests=Array.isArray(state.profile.hobbies)&&state.profile.hobbies.some(h=>typeof h==='string'&&norm(h));
 return `<div class="home-discover-grid">
 <article class="card home-daily-card"><span class="eyebrow">HobbyHub Daily · Ideia do dia</span><h3>${esc(dailyConversationPrompt())}</h3><p class="mini">Compartilhe sua experiência, se quiser. Uma conversa pode começar com uma ideia.</p><button type="button" class="btn btn-soft btn-small" data-action="daily-compose">Responder à ideia do dia</button></article>
 <article class="card home-discover-card"><span class="eyebrow">HobbyHub Discover</span><h3>Seus interesses, novas possibilidades</h3>
 ${suggestions.length?`<div class="home-discover-list">${suggestions.map(group=>`<div class="home-discover-row"><div><strong>${esc(group.name)}</strong><p class="mini muted">Hobby em comum: ${esc(group.hobby)}</p></div><button type="button" class="btn btn-outline btn-small" data-action="home-discover-preview" data-id="${esc(group.id)}" data-preview="true" aria-label="Ver prévia de ${esc(group.name)}">Ver prévia</button></div>`).join('')}</div>`:!hasInterests?`<p class="mini">Adicione interesses ao perfil para receber sugestões relacionadas aos seus hobbies.</p><button type="button" class="btn btn-outline btn-small" data-action="edit-profile">Editar interesses</button>`:!state.groupsLoaded||!state.homeBlocksLoaded?`<p class="mini muted">Sugestões ainda indisponíveis. Você pode explorar as comunidades.</p>`:`<p class="mini muted">Ainda não encontramos novas comunidades com seus interesses. Explore outros hobbies ou crie uma comunidade.</p><button type="button" class="btn btn-outline btn-small" data-action="group">Criar comunidade</button>`}
 </article></div>
 ${renderWeeklyChallenge()}
 ${renderMissions()}
 <div class="home-community-links"><button type="button" class="btn btn-outline btn-small" data-action="home-recommended-events">Encontrar eventos ${icon('arrow')}</button><button type="button" class="btn btn-ghost btn-small" data-action="send-feedback">Ajude a construir a HobbyHub</button></div>
 <article class="card home-local-card"><div><span class="eyebrow">HobbyHub Local</span><h3>Explore sua cidade</h3><p class="mini">Encontre encontros presenciais usando a cidade privada que você informou no perfil, somente quando solicitar. Sem GPS.</p><button type="button" class="text-action" data-action="edit-profile">Editar cidade no perfil</button></div><button type="button" class="btn btn-outline btn-small" data-action="home-local-events">Ver agenda local</button></article>
 ${renderFoundersHome()}`;
}

function renderHomeFeed(feed=filteredPosts()){
 const shown=feed.slice(0,homeFeedLimit());
 return `<div id="home-feed-posts" class="home-feed-posts">${shown.map(postCard).join('')}</div>${feed.length? `<div class="home-feed-pagination"><p id="home-feed-status" role="status" tabindex="-1" class="mini muted">Exibindo ${shown.length} de ${feed.length} publicações disponíveis no feed.</p>${shown.length<feed.length?'<button type="button" class="btn btn-outline" data-action="home-feed-more" aria-controls="home-feed-posts">Mostrar mais publicações</button>':''}</div>`:''}`;
}
function renderHome() {
 const feed=filteredPosts();
 return `${renderEnrollmentPilot()}${renderEmailPreparationNotice()}${renderQuickStart()}${renderTodayEvents()}${renderWeeklyActivity()}${renderEventReminders()}<section class="home-illustrated">
 <div class="home-illustrated-copy"><h2>Compartilhe o que você ama fazer.</h2><p>Encontre companhia para seu próximo hobby.</p><button class="btn btn-outline btn-small" data-action="explore" data-value="communities">Explorar comunidades ${icon('arrow')}</button></div>
 <img src="./brand/HH-PASSIONS-01.webp" alt="Pessoas compartilham música, fotografia e pintura." width="1448" height="1086" decoding="async">
 </section>
 <div class="card composer-bar home-composer">${avatar(state.profile)}<button class="composer-prompt" data-action="compose">O que você quer compartilhar?</button>
 <div class="home-composer-actions"><button class="circle-btn home-publish" data-action="compose" aria-label="Publicar" title="Criar publicação">${icon('plus')}</button>
 ${state.user?.emailVerified?`<button type="button" class="circle-btn now-home-shortcut" data-action="now-home" aria-label="Abrir HobbyHub Now" title="HobbyHub Now"><img src="./brand/now-neon.png" alt="" width="256" height="128"></button>`:''}</div>
 </div>
 <div class="section-head"><h2>Explore seus interesses</h2><button class="text-action" data-action="quiz">Me surpreenda ${icon('spark')}</button></div>
 ${topicButtons(state.topic)}
 ${renderHomeDiscovery()}
 ${renderGroupNews(true)}
 <div class="section-head"><h2>Da nossa comunidade</h2><span class="pill">${feed.length} publicações</span></div>
 <div class="feed-tabs">${[['all','Para você'],['local',`Na minha cidade`],['following','Seguindo']].map(([v,label])=>`<button class="feed-tab ${state.feed===v?'active':''}" data-action="feed" data-value="${v}">${label}</button>`).join('')}</div>
 ${feed.length?renderHomeFeed(feed):empty('🌱','Nenhuma publicação por aqui',state.feed==='local'?'Compartilhe algo com pessoas da sua cidade.':state.feed==='following'?'Siga pessoas para ver suas publicações aqui.':'Compartilhe uma foto ou conte o que você anda fazendo.',state.feed==='following'?'Encontrar pessoas':'Criar publicação',state.feed==='following'?'explore':'compose')}`;
}
// Match is an informational entry point until the independent adult opt-in pilot is approved.
function renderMatchIntro(){
 if(!me()||!state.profile)return '';
 return '<section class="card match-intro" aria-label="HobbyHub Match"><div><span class="eyebrow">HOBBYHUB MATCH · EM PREPARAÇÃO</span><h3>Interesses em comum, novas amizades.</h3><p class="mini">Estamos preparando uma descoberta de pessoas por hobbies, com participação voluntária e proteção de privacidade.</p></div><button type="button" class="btn btn-outline btn-small" data-action="match-info">Conhecer o Match</button></section>';
}
function renderMatchInfo(){
 if(!me()||!state.profile)return '';
 return modalWrap('HobbyHub Match',`<div class="form-stack match-info"><span class="eyebrow">PRÉVIA DO CONCEITO</span><h2>Uma conversa pode começar por um hobby.</h2><p>O Match será uma forma de conhecer pessoas que também escolheram participar e selecionaram interesses em comum. Não é um aplicativo de namoro.</p><div class="match-example"><strong>Exemplo ilustrativo</strong><p>Interesses compartilhados: Arte e Fotografia.</p><small>Uma sugestão explica o hobby em comum, sem porcentagens de compatibilidade, localização precisa ou avaliação pessoal.</small></div><p class="mini">Ainda não disponível: o piloto proposto exige contas adultas confirmadas, consentimento dos participantes e verificação de bloqueios. Nenhum perfil foi selecionado e o Match não coletou novos dados.</p><button type="button" class="btn btn-soft" data-action="send-feedback">Enviar uma sugestão à equipe</button><button type="button" class="btn btn-ghost" data-action="close">Fechar</button></div>`);
}
function personCard(p) {
 const followed=state.followingIds.includes(p.uid);
 const shared=(p.hobbies||[]).find(h=>(state.profile?.hobbies||[]).some(mine=>norm(mine)===norm(h)));
 return `<article class="card person-card">${avatar(p)}<div class="person-data"><h3><button class="text-action" data-action="person" data-id="${esc(p.uid)}">${esc(p.name)}</button></h3><p>${icon('map')} ${esc(p.location || 'Brasil')}</p><p>${esc(short(p.bio||'Uma pessoa apaixonada por hobbies.',60))}</p>${shared?`<p>Também gosta de ${esc(shared)}</p>`:''}${locate(p.location)?'<p>Da sua cidade</p>':''}</div><div class="person-card-actions"><button class="btn btn-small ${followed?'btn-outline':'btn-soft'}" data-action="follow" data-id="${esc(p.uid)}">${followed?'Seguindo':'+ Seguir'}</button><button class="btn btn-small btn-ghost" data-action="open-dm" data-id="${esc(p.uid)}">${icon('chat')} Conversar</button></div></article>`;
}
function searchOptions(values,selected,priority){
 return [...values].sort((a,b)=>(priority?.(a[0],b[0])||0)||a[1].localeCompare(b[1],'pt-BR'))
   .map(([key,label])=>`<option value="${esc(key)}" ${selected===key?'selected':''}>${esc(label)}</option>`).join('');
}
function searchPublications(query,hobby='',groupId=''){
 const words=norm(query).trim().split(/\s+/).filter(Boolean);
 const groupNames=new Map(state.groups.map(group=>[group.id,group.name]));
 return state.posts.filter(post=>{
   if((hobby&&norm(post.hobby)!==hobby)||(groupId&&post.groupId!==groupId))return false;
   if(!words.length)return true;
   const searchable=norm([post.content,post.hobby,authorName(post),groupNames.get(post.groupId)].join(' '));
   return words.every(word=>searchable.includes(word));
 });
}
const exploreViews=Object.freeze({people:'Pessoas',communities:'Comunidades',posts:'Publicações'});
const exploreFilterKeys=Object.freeze({
 'explore-hobby':'exploreHobby',
 'explore-city':'exploreCity',
 'explore-community-hobby':'exploreCommunityHobby',
 'post-search-hobby':'postSearchHobby',
 'post-search-group':'postSearchGroup'
});
function renderExploreFilters(filters){
 const selectedFilters=[];
 const fields=filters.map(([id,label,any,values])=>{
   const selected=state[exploreFilterKeys[id]];
   const selectedLabel=values.get(selected)||`${label} selecionado`;
   if(selected)selectedFilters.push(`<button type="button" class="filter active" data-action="remove-explore-filter" data-id="${id}" aria-label="Remover filtro de ${esc(label)}: ${esc(selectedLabel)}">${esc(selectedLabel)} <span aria-hidden="true">×</span></button>`);
   const missingOption=selected&&!values.has(selected)?`<option value="${esc(selected)}" selected>${esc(selectedLabel)}</option>`:'';
   return `<label class="field">${label}<select class="select" id="${id}"><option value="">${any}</option>${missingOption}${searchOptions(values,selected)}</select></label>`;
 });
 return `<div class="explore-filters"><div class="field-grid">${fields.join('')}</div>
 ${selectedFilters.length?`<div class="explore-active-filters" role="group" aria-label="Filtros ativos">${selectedFilters.join('')}</div>`:''}</div>`;
}
// Local discovery, never a moderation decision or an editorial endorsement.
function spotlightSuggestions(at=now()){
 const uid=me(),p=state.profile;
 if(!uid||!p||!state.homeBlocksLoaded||state.tab!=='explore'||state.exploreView!=='posts'||norm(state.search)||state.postSearchHobby||state.postSearchGroup)return [];
 const interests=new Set((Array.isArray(p.hobbies)?p.hobbies:[]).filter(h=>typeof h==='string').map(norm).filter(Boolean));
 const blocked=new Set(state.blockedIds);
 const candidates=state.posts.filter(post=>post&&typeof post.id==='string'&&post.id&&typeof post.userId==='string'&&post.userId&&post.userId!==uid&&!blocked.has(post.userId)
   &&!Object.hasOwn(post,'groupId')&&!Object.hasOwn(post,'eventRecapId')&&!Object.hasOwn(post,'groupIntroduction')
   &&typeof post.hobby==='string'&&norm(post.hobby)&&typeof post.content==='string'&&post.content.trim()
   &&Number.isFinite(post.createdAt)&&post.createdAt<=at&&post.createdAt>=at-14*86400000)
   .map(post=>({post,shared:interests.has(norm(post.hobby))}))
   .sort((a,b)=>Number(b.shared)-Number(a.shared)||b.post.createdAt-a.post.createdAt||a.post.id.localeCompare(b.post.id));
 const authors=new Set(),ids=new Set(),selected=[];
 for(const item of candidates){
   if(authors.has(item.post.userId)||ids.has(item.post.id))continue;
   authors.add(item.post.userId);ids.add(item.post.id);selected.push(item);
   if(selected.length===3)break;
 }
 return selected;
}
function renderSpotlight(){
 const items=spotlightSuggestions();if(!items.length)return '';
 return `<section class="card spotlight-section" aria-labelledby="spotlight-title"><span class="eyebrow">HOBBYHUB SPOTLIGHT</span><h3 id="spotlight-title">Ideias para descobrir</h3><p class="mini muted">Sugestões automáticas de publicações recentes do feed geral, priorizando seus hobbies e autores diferentes. Não são uma seleção revisada pela equipe.</p><div class="spotlight-grid">${items.map(({post,shared})=>`<article class="spotlight-item"><span class="mini spotlight-reason">${shared?'Hobby em comum':'Publicação recente'}</span><strong>${esc(short(post.hobby,60))}</strong><p class="mini">${esc(short(post.content.trim(),140))}</p><p class="mini muted">Por ${esc(short(authorName(post),60))}</p><button type="button" class="btn btn-outline btn-small" data-action="spotlight-open" data-id="${esc(post.id)}" aria-label="Abrir sugestão de ${esc(short(authorName(post),60))}">Abrir publicação</button></article>`).join('')}</div></section>`;
}
function renderPublicationSearch(){
 const hobbies=new Map(state.posts.filter(post=>typeof post.hobby==='string'&&norm(post.hobby)).map(post=>[norm(post.hobby),post.hobby]));
 const groups=new Map(state.groups.map(group=>[group.id,String(group.name||'Comunidade')]));
 const posts=searchPublications(state.search,state.postSearchHobby,state.postSearchGroup);
 const shown=posts.slice(0,state.postSearchLimit);
 return `${renderExploreFilters([['post-search-hobby','Hobby','Todos os hobbies',hobbies],['post-search-group','Comunidade','Comunidades e feed geral',groups]])}
 ${renderSpotlight()}
 <div class="section-head"><h2>Publicações</h2><span role="status" class="pill">${posts.length} ${posts.length===1?'resultado':'resultados'}</span></div>
 ${shown.length?shown.map(postCard).join(''):empty('🔎','Nenhuma publicação encontrada','Tente outras palavras ou ajuste os filtros.')}
 ${posts.length>shown.length?'<button id="post-search-more" class="btn btn-outline" data-action="more-post-results">Mostrar mais publicações</button>':''}`;
}
function exploreCommunityRecommendations(query){
 const uid=me(), hobbies=new Set((state.profile?.hobbies||[]).map(norm));
 const candidates=state.groups.filter(group=>query
   ?norm([group.name,group.hobby,group.location,group.description].join(' ')).includes(query)
   :!(group.members||[]).includes(uid));
 const latest=latestDiscoverableGroupPosts(new Set(candidates.map(group=>group.id)));
 return candidates.map(group=>{
   const post=latest.get(group.id), matchesHobby=hobbies.has(norm(group.hobby));
   const reason=matchesHobby?`Você gosta de ${group.hobby}`:query?'Resultado da sua busca':'Comunidade aberta';
   return {group,post,matchesHobby,reason};
 }).sort((a,b)=>Number(b.matchesHobby)-Number(a.matchesHobby)
   ||(b.post?.createdAt||0)-(a.post?.createdAt||0)
   ||a.group.name.localeCompare(b.group.name,'pt-BR'));
}
function renderExplore() {
 const q=norm(state.search).trim();
 const header=`<label class="card explore-search" for="explore-search">${icon('search')}<input id="explore-search" type="search" aria-label="Buscar no Explorar" placeholder="Buscar no HobbyHub" data-live-search="true" value="${esc(state.search)}"></label>
 <div class="explore-views" role="group" aria-label="O que explorar">
 ${Object.entries(exploreViews).map(([view,label])=>`<button type="button" id="explore-view-${view}" aria-pressed="${state.exploreView===view}" data-action="explore-view" data-value="${view}">${label}</button>`).join('')}
 </div>`;
 if(state.exploreView==='posts')return header+renderPublicationSearch();
 if(state.exploreView==='communities')return header+renderExploreCommunities(q);
 const candidates=state.homeBlocksLoaded?state.members.filter(p=>p.uid&&p.uid!==me()&&!state.blockedIds.includes(p.uid)):[];
 const hobbies=new Map(candidates.flatMap(p=>(Array.isArray(p.hobbies)?p.hobbies:[]).filter(h=>typeof h==='string'&&norm(h)).map(h=>[norm(h),h])));
 const cities=new Map(candidates.filter(p=>typeof p.location==='string'&&cityKey(p.location)).map(p=>[cityKey(p.location),p.location]));
 const people=candidates.filter(p=>(!state.exploreCity||cityKey(p.location)===state.exploreCity)
  && (!state.exploreHobby||(p.hobbies||[]).some(h=>norm(h)===state.exploreHobby))
  && (!q||norm([p.name,p.location,p.bio,(p.hobbies||[]).join(' ')].join(' ')).includes(q)));
 return `${header}
 ${!q&&!state.exploreCity&&!state.exploreHobby?renderMatchIntro():''}
 ${renderExploreFilters([['explore-hobby','Hobby','Todos os hobbies',hobbies],['explore-city','Cidade','Todas as cidades',cities]])}
 <div class="section-head"><h2>Pessoas</h2>${state.homeBlocksLoaded?`<span class="pill" role="status">${people.length} ${people.length===1?'perfil':'perfis'}</span>`:''}</div>
 ${!state.homeBlocksLoaded?'<p class="tip" role="status">Lista de pessoas temporariamente indisponível enquanto suas preferências de bloqueio são verificadas.</p>':''}
 ${!state.homeBlocksLoaded?'':people.length?`<div class="explore-people">${people.slice(0,20).map(personCard).join('')}</div>`:empty('👋','Nenhum perfil encontrado','Tente buscar por outro nome, hobby ou cidade.')}`;
}
function renderExploreCommunities(query){
 const interests=new Map(state.groups.filter(group=>typeof group.hobby==='string'&&norm(group.hobby)).map(group=>[norm(group.hobby),group.hobby]));
 const interest=state.exploreCommunityHobby;
 const groups=exploreCommunityRecommendations(query).filter(({group})=>!interest||norm(group.hobby)===interest);
 return `${!query&&!interest?`<section class="home-illustrated discovery-illustrated"><div class="home-illustrated-copy">
 <h2>Descubra seu próximo hobby.</h2><p>Encontre uma comunidade para praticar o que você gosta ou experimentar algo novo.</p></div>
 <img src="./brand/HH-DISCOVERY-01.webp" alt="Uma viajante contempla uma trilha nas montanhas." width="1448" height="1086" decoding="async"></section>`:''}
 ${interests.size||interest?renderExploreFilters([['explore-community-hobby','Hobby','Todos os hobbies',interests]]):''}
 <div class="section-head"><h2>Comunidades para explorar</h2><button class="text-action" data-action="discover-groups">Ver todas</button></div>
 ${groups.length?`<div class="grid-two">${groups.slice(0,20).map(({group,post,reason})=>groupCard(group,undefined,0,post?.createdAt||0,{post,reason})).join('')}</div>`:query||interest?empty('🪴','Nenhum grupo encontrado','Tente outro termo de busca ou remova o filtro.'):empty('🪴','Nenhuma comunidade nova para sugerir','Veja todas as comunidades ou crie uma para reunir pessoas com seu interesse.','Criar grupo','group')}`;
}
function comparePinnedGroups(first,second){
 return Number(state.pinnedGroupIds.has(second))-Number(state.pinnedGroupIds.has(first));
}
function isUnseenGroupPost(post,uid,blocked,currentTime){
 return state.groupNewsReadsLoaded&&post.groupId&&post.userId!==uid&&!blocked.has(post.userId)
   &&Number.isFinite(post.createdAt)&&post.createdAt<=currentTime
   &&post.createdAt>(state.groupNewsReads.get(post.groupId)||0);
}
function groupUnreadNews(){
 const unread=new Map();
 if(!state.groupNewsReadsLoaded)return unread;
 const uid=me(),blocked=new Set(state.blockedIds),currentTime=now();
 for(const post of state.posts){
   if(!isUnseenGroupPost(post,uid,blocked,currentTime))continue;
   const entry=unread.get(post.groupId)||{count:0,latest:0};
   entry.count++;
   entry.latest=Math.max(entry.latest,post.createdAt);
   unread.set(post.groupId,entry);
 }
 return unread;
}
function groupNewsReadControls(group,count){
 if(!count)return '';
 return `<div class="toggle-row" style="flex-wrap:wrap"><span class="pill">${count} ${count===1?'nova publicação':'novas publicações'}</span>
 <button type="button" class="text-action" data-action="mark-group-news" data-id="${esc(group.id)}" aria-label="Marcar novidades de ${esc(group.name)} como vistas" ${state.markingGroupNews?'disabled':''}>Marcar como vistas</button></div>`;
}
function groupCard(g, activity,unreadCount=0,lastPublished,recommendation){
 const joined=(g.members||[]).includes(me());
 const pinAction=state.pinnedGroupIds.has(g.id)?'Desafixar':'Fixar';
 return `<article class="card community-card"><div class="community-card-intro"><div class="cover community-mark ${topicColor(g.hobby)}" aria-hidden="true"><span>${emoji(g.hobby)}</span></div>
 <div><span class="eyebrow">${esc(g.hobby||'Comunidade')}</span><h3 style="margin:6px 0"><button data-action="view-group" data-id="${esc(g.id)}" ${lastPublished!==undefined?`data-preview="true" aria-label="Ver prévia de ${esc(g.name)}"`:''} style="font-weight:800;text-align:left">${esc(g.name)} ${icon('arrow')}</button></h3><p class="card-desc">${esc(g.description||'Um espaço para compartilhar esse interesse.')}</p></div>
 </div>${recommendation?`<p class="mini muted">${esc(recommendation.reason)}</p>${recommendation.post?`<p class="mini">${esc(short(groupPreviewPostText(recommendation.post),100))}</p>`:''}`:''}
 ${joined&&state.groupRoles.get(g.id)==='pending'?'<span class="pill">Convite para moderar</span>':''}
 ${joined&&state.pinnedGroupsLoaded?`<button type="button" class="text-action" data-action="toggle-pinned-group" data-id="${esc(g.id)}" aria-label="${pinAction} ${esc(g.name)}" ${state.changingPinnedGroup?'disabled':''}>${pinAction} grupo</button>`:''}
 ${joined?groupNewsReadControls(g,unreadCount):''}
 ${lastPublished===undefined?'':`<p class="mini muted">${lastPublished?`Última publicação: <time datetime="${localDateKey(new Date(lastPublished))}">${new Date(lastPublished).toLocaleDateString('pt-BR')}</time>`:'Sem publicações disponíveis'}</p>`}
 ${activity?.post?`<div><small class="muted">Publicação mais recente</small><br><button class="text-action" data-action="comments" data-id="${esc(activity.post.id)}">${esc(short(activity.post.content,75))}</button></div>`:''}
 ${activity?.event?`<div><small class="muted">Próximo evento · ${dateLabel(activity.event.date)} ${esc(activity.event.time||'')}</small><br><button class="text-action" data-action="view-event" data-id="${esc(activity.event.id)}">${esc(activity.event.title)}</button></div>`:''}
 <div class="card-bottom"><span class="card-meta">${icon('users')} ${(g.members||[]).length} membros<br>${esc(g.location||'Online')}</span>
 <button type="button" class="btn btn-small ${joined?'btn-outline':'btn-primary'}" data-action="${joined?'view-group':'join-group'}" data-id="${esc(g.id)}" ${!joined&&state.updatingGroup?'disabled':''}>${joined?'Abrir comunidade':'Participar'}</button></div></article>`;
}
function latestDiscoverableGroupPosts(groupIds){
 const latest=new Map(),blocked=new Set(state.blockedIds),current=now();
 for(const post of state.posts){
   const date=post.createdAt;
   if(groupIds.has(post.groupId)&&!blocked.has(post.userId)&&Number.isFinite(date)&&date<=current&&date>(latest.get(post.groupId)?.createdAt||0))latest.set(post.groupId,post);
 }
 return latest;
}
function saveDiscoveryGroupButton(group){
 if(!state.savedDiscoveryGroupsLoaded)return '';
 const saved=state.savedDiscoveryGroupIds.has(group.id);
 return `<button type="button" class="btn btn-outline btn-small" data-action="toggle-saved-discovery-group" data-id="${esc(group.id)}" ${state.changingSavedDiscoveryGroup?'disabled':''}>${saved?'Remover dos grupos guardados':'Guardar grupo'}</button>`;
}
function groupPreviewPostText(post){
 return post?.content?.trim()||[post?.photoUrl?'Foto':'',post?.videoUrl?'Vídeo':''].filter(Boolean).join(' e ')||'Publicação na comunidade';
}
function groupConversationEmpty(group,joined){
 return `<section class="card empty group-conversation-empty" aria-label="Conversas da comunidade">
 <h3>Ainda não há publicações para mostrar</h3>
 <p>${joined?'Compartilhe algo sobre o hobby ou faça uma pergunta para a comunidade.':'Participe da comunidade para publicar e conversar com os membros.'}</p>
 ${me()?`<button type="button" class="btn btn-primary btn-small" data-action="${joined?'group-post':'join-group'}" data-id="${esc(group.id)}" ${!joined&&state.updatingGroup?'disabled':''}>${joined?'Criar publicação':'Participar da comunidade'}</button>`:''}
 </section>`;
}
// Editorial weekly activities; no tracking, automatic publishing or new database reads.
const communityWeeklyPrompts=Object.freeze([
 'Compartilhe algo que você aprendeu praticando seu hobby.',
 'Mostre um projeto, uma ideia ou uma inspiração que você gostaria de experimentar.',
 'Qual dica você daria a alguém que está começando neste hobby?',
 'Conte uma pequena descoberta ou conquista que fez esta semana.',
 'Que atividade você gostaria de organizar com a comunidade?',
 'Compartilhe uma pergunta que gostaria de conversar com o grupo.',
 'Recomende uma atividade simples para experimentar neste fim de semana.',
 'O que você mais gosta de fazer quando tem um tempo livre?'
]);
function communityWeekPrompt(at=now()){
 const day=Math.floor((at-3*3600000)/86400000);
 const week=Math.floor((day+3)/7); // Monday, Brasília civil date
 return communityWeeklyPrompts[((week%communityWeeklyPrompts.length)+communityWeeklyPrompts.length)%communityWeeklyPrompts.length];
}
function communityWeekEvents(group,date=new Date()){
 const start=localDateKey(date),time=date.toTimeString().slice(0,5),end=new Date(date);
 end.setDate(end.getDate()+6);
 const last=localDateKey(end);
 return state.events.filter(event=>{
   if(event.groupId!==group.id||!eventDiscoverable(event)||!event.date)return false;
   const schedule=viewerEventSchedule(event);
   return schedule.date>=start&&schedule.date<=last&&(schedule.date!==start||!schedule.time||schedule.time>=time);
 }).sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b))||String(a.id).localeCompare(String(b.id))).slice(0,3);
}
function renderCommunityWeek(group,date=new Date()){
 if(!me()||!state.profile||!group?.members?.includes(me())||!state.homeBlocksLoaded||state.mutedCommunityIds.has(group.id))return '';
 const id=esc(group.id),events=communityWeekEvents(group,date);
 const question=state.posts.find(post=>post.groupId===group.id&&post.id===group.weeklyQuestionPostId&&!state.blockedIds.includes(post.userId));
 const moderator=canManageGroup(group);
 return `<section class="card community-week" aria-labelledby="community-week-title"><span class="eyebrow">HOBBYHUB COMMUNITIES</span><h3 id="community-week-title">Sua semana na comunidade</h3>
 <p class="mini">Participe no seu ritmo. Escolha uma atividade que faça sentido para você.</p>
 <div class="community-week-prompt"><strong>Inspiração da semana</strong><p>${esc(communityWeekPrompt(date.getTime()))}</p><button type="button" class="btn btn-soft btn-small" data-action="group-post" data-id="${id}">Compartilhar com o grupo</button></div>
 <div class="community-week-actions">${question?`<button type="button" class="btn btn-outline btn-small" data-action="comments" data-id="${esc(question.id)}">Responder à pergunta da semana</button>`:''}<button type="button" class="btn btn-outline btn-small" data-action="group-polls" data-id="${id}">Ver enquetes</button><button type="button" class="btn btn-outline btn-small" data-action="introduce-group" data-id="${id}">Apresentar-me</button></div>
 <div><h4>Próximos 7 dias</h4>${events.length?`<div class="community-week-events">${events.map(event=>{const schedule=viewerEventSchedule(event);return `<div><button type="button" class="text-action" data-action="view-event" data-id="${esc(event.id)}">${esc(event.title)}</button><p class="mini">${esc(dateLabel(schedule.date))} ${esc(eventTimeLabel(event,schedule))}</p></div>`;}).join('')}</div>`:state.eventsLoaded?'<p class="mini">Nenhum encontro disponível nos próximos 7 dias.</p>':'<p class="mini" role="status">Agenda ainda indisponível.</p>'}<button type="button" class="text-action" data-action="browse-group-activities" data-id="${id}">Ver todas as atividades</button></div>
 ${moderator?`<details class="community-week-guide"><summary>Guia para organizar a semana</summary><p class="mini">Convide os membros para conversar, escolha uma pergunta para destacar, faça uma enquete e organize um encontro se houver interesse. Não há metas obrigatórias.</p><div class="community-week-actions"><button type="button" class="btn btn-outline btn-small" data-action="group-post" data-id="${id}">Criar uma conversa</button><button type="button" class="btn btn-outline btn-small" data-action="group-event" data-id="${id}">Organizar encontro</button></div></details>`:''}</section>`;
}
function renderGroupPreview(group,date=new Date()){
 const post=latestDiscoverableGroupPosts(new Set([group.id])).get(group.id);
 const current=`${localDateKey(date)} ${date.toTimeString().slice(0,5)}`;
 const next=state.events.filter(event=>event.groupId===group.id&&eventDiscoverable(event)&&event.date&&eventScheduleKey(event)>=current)
   .sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b)))[0];
 const schedule=next?viewerEventSchedule(next):null;
 const summary=groupPreviewPostText(post);
 return modalWrap(group.name,`<div class="form-stack">
   <img class="community-invite-art" src="./brand/HH-COMMUNITY-01.webp" alt="Um grupo se encontra em um parque." width="1448" height="1086" decoding="async">
   <p class="eyebrow">${esc(group.hobby)} · ${esc(group.location||'Online')}</p>
   <p class="post-copy">${esc(group.description||'Encontre pessoas que amam esse hobby.')}</p>
   <div class="toggle-row" style="flex-wrap:wrap"><span class="pill">${icon('users')} ${(group.members||[]).length} membros</span>
   ${post?`<button type="button" class="btn btn-primary btn-small" data-action="join-group" data-id="${esc(group.id)}" ${state.updatingGroup?'disabled':''}>Participar da comunidade</button>`:''}${saveDiscoveryGroupButton(group)}</div>
   ${post?`<section class="card" style="padding:14px"><h3>Última publicação</h3>
   <p class="post-copy">${esc(short(summary,240))}</p></section>`:groupConversationEmpty(group,false)}
   <section class="card" style="padding:14px"><h3>Próximo evento</h3>
   ${next?`<button type="button" class="text-action" data-action="view-event" data-id="${esc(next.id)}">${esc(next.title)}</button><p class="mini muted">${dateLabel(schedule.date)} ${esc(eventTimeLabel(next,schedule))}</p>`:'<p class="mini muted">Nenhum encontro marcado ainda.</p>'}</section>
   ${state.invitedGroupId===group.id?'<div><button type="button" class="text-action" data-action="back-first-visit">Voltar às boas-vindas</button></div>':''}
 </div>`);
}
function canWelcomeGroupPost(post){
 const uid=me();
 return Boolean(uid&&post.groupIntroduction===true&&post.userId!==uid&&!state.blockedIds.includes(post.userId)
   &&state.groups.some(group=>group.id===post.groupId&&group.members?.includes(uid)));
}
function groupWelcomeControls(post){
 if(post.groupIntroduction!==true)return '';
 const welcomes=Array.isArray(post.welcomedBy)?post.welcomedBy:[];
 const count=welcomes.length,welcomed=welcomes.includes(me());
 return `<div class="toggle-row" style="flex-wrap:wrap;margin:8px 0">
 ${canWelcomeGroupPost(post)?`<button type="button" class="btn btn-outline btn-small" data-action="toggle-group-welcome" data-id="${esc(post.id)}" aria-pressed="${welcomed}" ${state.changingGroupWelcome?'disabled':''}>${welcomed?'Desfazer boas-vindas':'Dar boas-vindas 👋'}</button>`:''}
 <span class="mini muted">${count} ${count===1?'pessoa deu boas-vindas':'pessoas deram boas-vindas'}</span></div>`;
}
async function changeWeeklyQuestion(groupId,postId,clear=false){
 const groupRef=ref('groups',groupId);
 await firebase.runTransaction(db,async transaction=>{
   const group=(await transaction.get(groupRef)).data();
   const previous=group?.weeklyQuestionPostId;
   if(!group||(clear?previous!==postId:previous===postId))return;
   if(previous)transaction.set(ref('groups',groupId,'weeklyQuestionHistory',previous),{
     highlightedAt:group.weeklyQuestionChangedAt||null
   });
   transaction.update(groupRef,clear?{weeklyQuestionPostId:''}:{
     weeklyQuestionPostId:postId,weeklyQuestionChangedAt:firebase.serverTimestamp()
   });
 });
}
async function openWeeklyQuestionHistory(id){
 const group=state.groups.find(item=>item.id===id);
 if(!group||(!group.members?.includes(me())&&!canManageGroup(group)))return;
 const history={groupId:id,entries:null,error:false};
 state.weeklyQuestionHistory=history;
 state.selectedGroup=id;
 openModal('weekly-question-history');
 try{
   const snapshot=await firebase.getDocs(col('groups',id,'weeklyQuestionHistory'));
   history.entries=snapshot.docs.map(doc=>({...doc.data(),postId:doc.id}));
 }catch(error){
   history.error=true;
   console.error('HobbyHub: histórico de perguntas',error);
 }
 if(state.modal==='weekly-question-history'&&state.weeklyQuestionHistory===history)render();
}
function renderWeeklyQuestionHistory(){
 const history=state.weeklyQuestionHistory;
 const group=state.groups.find(item=>item.id===history?.groupId);
 if(!group)return modalWrap('Histórico de perguntas','<p>Esta comunidade não está mais disponível.</p>');
 const posts=new Map(state.posts.filter(post=>post.groupId===group.id&&!state.blockedIds.includes(post.userId)).map(post=>[post.id,post]));
 const entries=(history.entries||[]).filter(entry=>entry.postId!==group.weeklyQuestionPostId&&posts.has(entry.postId))
   .sort((a,b)=>(b.highlightedAt?.toMillis?.()||0)-(a.highlightedAt?.toMillis?.()||0));
 let content='<p class="tip">Ainda não há perguntas anteriores disponíveis.</p>';
 if(history.error)content=`<p class="tip" role="status">Não foi possível carregar o histórico.</p><button type="button" class="text-action" data-action="open-weekly-question-history" data-id="${esc(group.id)}">Tentar novamente</button>`;
 else if(!history.entries)content='<p class="tip" role="status">Carregando perguntas anteriores…</p>';
 else if(entries.length)content=entries.map(entry=>{
   const post=posts.get(entry.postId),date=entry.highlightedAt?.toMillis?.();
   return `<article class="card" style="padding:12px"><p class="post-copy">${esc(short(post.content?.trim()||'Abra a publicação para ver a pergunta.',240))}</p>
   <p class="mini muted">${Number.isFinite(date)?'Destacada em '+new Date(date).toLocaleDateString('pt-BR'):'Data do destaque indisponível'}</p>
   <button type="button" class="text-action" data-action="comments" data-id="${esc(post.id)}">Abrir conversa</button></article>`;
 }).join('');
 return modalWrap('Histórico de perguntas',`<div class="form-stack"><div><button type="button" class="text-action" data-action="view-group" data-id="${esc(group.id)}">Voltar ao grupo</button></div>${content}</div>`);
}
function groupHighlights(groups, now=new Date()) {
 const activity=new Map(groups.map(group=>[group.id,{}]));
 for(const post of state.posts){
   const entry=activity.get(post.groupId);
   if(entry&&(!entry.post||(post.createdAt||0)>(entry.post.createdAt||0)))entry.post=post;
 }
 const moment=`${localDateKey(now)} ${now.toTimeString().slice(0,5)}`;
 for(const event of state.events){
   const entry=activity.get(event.groupId);
   const schedule=`${event.date||''} ${event.time||''}`;
   if(!entry||event.cancelled===true||schedule<moment)continue;
   if(!entry.event||schedule<`${entry.event.date} ${entry.event.time||''}`)entry.event=event;
 }
 return activity;
}
const favoriteGroupNews='favorites/all';
function groupNewsFilter(groups,compact){
 const filter=state.groupNewsGroup;
 return !compact&&(filter===favoriteGroupNews||groups.has(filter))?filter:'';
}
function groupNewsMatches(groupId,filter){
 return !filter||(filter===favoriteGroupNews?state.pinnedGroupIds.has(groupId):filter===groupId);
}
function groupNewsListReads(groups,filter,unread){
 return [...unread].filter(([id])=>groups.has(id)&&groupNewsMatches(id,filter));
}
async function markGroupNewsSeen(uid,entries){
 // Each group write checks membership in Firestore rules. Keep batches below the rules access limit.
 for(let start=0;start<entries.length&&me()===uid;start+=10){
   const batch=entries.slice(start,start+10).map(([id,entry])=>({
     target:ref('members',uid,'groupNewsReads',id),latest:entry.latest
   }));
   await firebase.runTransaction(db,async transaction=>{
     const current=await Promise.all(batch.map(item=>transaction.get(item.target)));
     batch.forEach(({target,latest},index)=>{
       if(latest>(current[index].data()?.seenThrough||0))transaction.set(target,{seenThrough:latest});
     });
   });
 }
}
function activeWeeklyQuestions(groups,blocked){
 const questions=groups.filter(group=>group.weeklyQuestionPostId);
 if(!questions.length)return [];
 const posts=new Map(state.posts.map(post=>[post.id,post]));
 return questions.flatMap(group=>{
   const post=posts.get(group.weeklyQuestionPostId);
   if(!post||post.groupId!==group.id||blocked.has(post.userId))return [];
   return [{group,post,time:group.weeklyQuestionChangedAt?.toMillis?.()||post.createdAt||0}];
 }).sort((a,b)=>comparePinnedGroups(a.group.id,b.group.id)||b.time-a.time);
}
function myActiveWeeklyQuestions(){
 return activeWeeklyQuestions(state.groups.filter(group=>group.members?.includes(me())),new Set(state.blockedIds));
}
async function refreshWeeklyAnswers(force=false){
 const uid=me();
 if(!uid||state.modal!=='all-weekly-questions'||!['unanswered','answered'].includes(state.weeklyAnswerFilter))return;
 const ids=myActiveWeeklyQuestions().map(({post})=>post.id).sort(),key=JSON.stringify(ids);
 if(!force&&state.weeklyAnswers?.key===key)return;
 const result={key,unanswered:null,error:false};
 state.weeklyAnswers=result;
 try{
   const checks=await Promise.all(ids.map(async id=>{
     const query=firebase.query(col('posts',id,'comments'),firebase.where('userId','==',uid),firebase.limit(1));
     return (await firebase.getDocsFromServer(query)).empty?id:null;
   }));
   result.unanswered=new Set(checks.filter(Boolean));
 }catch(error){
   result.error=true;
   console.error('HobbyHub: respostas às perguntas da semana',error);
 }
 if(me()===uid&&state.modal==='all-weekly-questions'&&state.weeklyAnswers===result)render();
}
function renderWeeklyQuestionCards(entries,showFollow=false){
 return entries.map(({group,post})=>`<article class="card" style="padding:12px;min-width:0;overflow-wrap:anywhere">
 <strong class="mini">${esc(group.name)}</strong>
 <p class="post-copy">${esc(short(post.content?.trim()||'Abra a publicação para ver a pergunta.',140))}</p>
 <button type="button" class="text-action" data-action="comments" data-id="${esc(post.id)}" aria-label="Abrir conversa da pergunta da semana em ${esc(group.name)}">Abrir conversa</button>
 ${showFollow?`<button type="button" class="text-action" data-action="toggle-followed-weekly-question" data-id="${esc(post.id)}" ${state.busy?'disabled':''}>${state.followedPosts.has(post.id)?'Parar de acompanhar':'Acompanhar conversa'}</button>`:''}
 </article>`).join('');
}
function renderHomeWeeklyQuestions(groups,blocked){
 const entries=activeWeeklyQuestions(groups,blocked);
 if(!entries.length)return '';
 return `<section class="form-stack" aria-label="Perguntas da semana">
 <div class="toggle-row" style="justify-content:space-between;flex-wrap:wrap">
 <h3 style="font-size:14px;margin:0">Perguntas da semana</h3>
 <button type="button" class="text-action" data-action="open-all-weekly-questions">Ver todas as perguntas da semana</button></div>
 ${renderWeeklyQuestionCards(entries.slice(0,3))}</section>`;
}
function renderGroupNews(compact=false){
 const groups=new Map(state.groups.filter(group=>group.members?.includes(me())).map(group=>[group.id,group]));
 const filter=groupNewsFilter(groups,compact);
 const favoritesOnly=filter===favoriteGroupNews;
 const unseenOnly=!compact&&state.groupNewsUnseenOnly;
 const query=compact?'':norm(state.groupNewsSearch);
 const selected=favoritesOnly?'':filter;
 const blocked=new Set(state.blockedIds),uid=me(),currentTime=now();
 const posts=state.posts.filter(post=>groups.has(post.groupId)&&groupNewsMatches(post.groupId,filter)&&!blocked.has(post.userId)
   &&(!unseenOnly||isUnseenGroupPost(post,uid,blocked,currentTime))
   &&(!query||[post.content,authorName(post),groups.get(post.groupId).name].some(value=>norm(value).includes(query))))
   .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
 const weeklyQuestions=compact?renderHomeWeeklyQuestions([...groups.values()],blocked):'';
 if(compact&&!posts.length&&!weeklyQuestions)return '';
 const limit=compact?3:state.groupNewsLimit;
 const unread=compact?null:groupUnreadNews();
 const unreadCount=compact?0:groupNewsListReads(groups,filter,unread).reduce((sum,[,entry])=>sum+entry.count,0);
 let emptyMessage=selected?'Ainda não há publicações para mostrar neste grupo.':'As publicações das comunidades de que você participa vão aparecer aqui.';
 if(favoritesOnly&&!posts.length){
   const hasFavorites=[...groups.keys()].some(id=>state.pinnedGroupIds.has(id));
   if(!state.pinnedGroupsLoaded)emptyMessage='Carregando seus grupos favoritos…';
   else if(hasFavorites)emptyMessage=unseenOnly?'Nenhuma publicação não vista nos seus favoritos.':'Ainda não há publicações nos seus grupos favoritos.';
   else emptyMessage='Para ver novidades aqui, fixe um grupo em Minhas comunidades.';
 }
 if(unseenOnly&&!posts.length){
   if(!state.groupNewsReadsLoaded)emptyMessage='Carregando as novidades não vistas…';
   else if(!favoritesOnly)emptyMessage=selected?'Nenhuma publicação não vista neste grupo.':'Nenhuma publicação não vista nos seus grupos.';
 }
 if(query&&!posts.length&&(!unseenOnly||state.groupNewsReadsLoaded))emptyMessage='Nenhuma publicação corresponde à busca e aos filtros atuais.';
 const canClearFilters=!compact&&Boolean(filter||unseenOnly||query);
 return `<section class="card form-stack" style="padding:16px;margin-bottom:16px" aria-label="Novidades dos meus grupos">
 <div class="toggle-row" style="justify-content:space-between;flex-wrap:wrap"><h2 ${compact?'':'id="group-news-heading" tabindex="-1"'} style="font-size:16px;margin:0">Novidades dos meus grupos</h2>
 ${compact?'<button type="button" class="text-action" data-action="open-group-news">Ver todas</button>':''}</div>
 ${!compact&&(groups.size||favoritesOnly)?`<label class="field" for="group-news-group">Por grupo<select class="select" id="group-news-group">
 <option value="">Todos os meus grupos</option><option value="${favoriteGroupNews}" ${favoritesOnly?'selected':''}>Só favoritos</option>${searchOptions(new Map([...groups].map(([id,group])=>{
   const count=unread.get(id)?.count;
   return [id,count?`${group.name} (${count} ${count===1?'nova':'novas'})`:group.name];
 })),selected,comparePinnedGroups)}</select></label>`:''}
 ${!compact&&groups.size?`<div><button type="button" class="filter ${unseenOnly?'active':''}" data-action="toggle-group-news-unseen" aria-pressed="${unseenOnly}">Só não vistas</button></div>`:''}
 ${!compact&&groups.size?`<label class="field" for="group-news-search">Buscar nas novidades<input id="group-news-search" class="input" type="search" maxlength="200" placeholder="Texto, autor ou grupo" value="${esc(state.groupNewsSearch)}"></label>`:''}
 ${unreadCount&&query?'<p class="mini muted">Limpe a busca para marcar a lista como vista.</p>':''}
 ${unreadCount&&!query?`<div><button type="button" class="btn btn-outline btn-small" data-action="mark-group-news-list" aria-label="Marcar lista como vista, ${unreadCount} ${unreadCount===1?'publicação':'publicações'}" ${state.markingGroupNews?'disabled':''}>Marcar lista como vista (${unreadCount})</button></div>`:''}
 ${weeklyQuestions}
 ${posts.length?posts.slice(0,limit).map(post=>{
   const group=groups.get(post.groupId),author=authorName(post);
   const saved=state.savedIds.includes(post.id);
   const summary=post.content?.trim()||[post.photoUrl?'Foto':'',post.videoUrl?'Vídeo':''].filter(Boolean).join(' e ')||'Publicação na comunidade';
   return `<article class="card" style="padding:12px;min-width:0;overflow-wrap:anywhere">
     <button type="button" class="text-action" data-action="view-group" data-id="${esc(group.id)}">${esc(group.name)}</button>
     <p class="muted mini">${esc(author)}</p>
     <p class="post-copy">${esc(short(summary,140))}</p>
     <button type="button" class="text-action" data-action="comments" data-id="${esc(post.id)}" aria-label="Abrir conversa de ${esc(author)} em ${esc(group.name)}">Abrir conversa</button>
     ${!compact?`<button type="button" class="text-action" data-action="save" data-id="${esc(post.id)}" aria-label="${saved?'Remover dos salvos':'Salvar para ler depois'} a publicação de ${esc(author)} em ${esc(group.name)}">${saved?'Remover dos salvos':'Salvar para ler depois'}</button>`:''}
   </article>`;
 }).join(''):`<p class="tip" role="status">${emptyMessage}</p>
 ${canClearFilters?'<div><button type="button" class="btn btn-outline btn-small" data-action="clear-group-news-filters">Limpar filtros</button></div>':''}`}
 ${!compact&&posts.length>limit?'<button type="button" class="btn btn-outline btn-small" data-action="more-group-news">Ver mais publicações</button>':''}
 </section>`;
}
function renderGroups(){
 const header=`<div class="card communities-head"><div><h2>${state.groupView==='discover'?'Encontre sua comunidade':'Suas comunidades'}</h2><p>Abra um grupo para acompanhar conversas e atividades.</p></div><button class="btn btn-primary btn-small" data-action="group">${icon('plus')} Criar grupo</button></div>
 <div class="filters">${[['mine','Minhas comunidades'],['discover','Descobrir'],['news','Novidades']].map(([view,label])=>`<button class="filter ${state.groupView===view?'active':''}" data-action="group-view" data-value="${view}" aria-pressed="${state.groupView===view}">${label}</button>`).join('')}</div>`;
 if(state.groupView==='news')return header+renderGroupNews();
 const discovering=state.groupView==='discover',query=norm(state.search);
 const savedOnly=discovering&&state.savedDiscoveryOnly;
 const groups=state.groups.filter(group=>savedOnly?state.savedDiscoveryGroupIds.has(group.id):Boolean(group.members?.includes(me()))!==discovering);
 const hobbies=[...new Set(groups.map(group=>group.hobby).filter(hobby=>typeof hobby==='string'&&hobby))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const cities=new Map(groups.filter(group=>typeof group.location==='string'&&cityKey(group.location)).map(group=>[cityKey(group.location),group.location]));
 const hobby=hobbies.includes(state.groupHobby)?state.groupHobby:'';
 const city=cities.has(state.groupCity)?state.groupCity:'';
 const myHobbies=new Set((state.profile?.hobbies||[]).map(norm).filter(Boolean));
 const myInterests=discovering&&state.groupMyInterests;
 const list=groups.filter(group=>(!query||norm([group.name,group.hobby,group.description,group.location].join(' ')).includes(query))
   && (!discovering||((!hobby||group.hobby===hobby)&&(!city||cityKey(group.location)===city)&&(!myInterests||myHobbies.has(norm(group.hobby))))));
 if(!discovering)list.sort((a,b)=>comparePinnedGroups(a.id,b.id));
 const latest=discovering?latestDiscoverableGroupPosts(new Set(list.map(group=>group.id))):null;
 if(discovering){
   if(state.groupDiscoveryOrder==='active')list.sort((a,b)=>(latest.get(b.id)?.createdAt||0)-(latest.get(a.id)?.createdAt||0));
 }
 const activity=discovering?null:groupHighlights(list);
 const unread=discovering?null:groupUnreadNews();
 const discoveryEmpty=myInterests&&!myHobbies.size
   ?empty('🧩','Adicione seus interesses','Escolha seus hobbies no perfil para encontrar grupos relacionados.','Editar perfil','edit-profile')
   :savedOnly
     ?'<p class="tip" role="status">'+(!state.savedDiscoveryGroupsLoaded?'Carregando grupos guardados…':groups.length?'Nenhum grupo guardado corresponde aos filtros.':'Guarde um grupo na prévia para reencontrá-lo aqui.')+'</p>'
     :empty('🧩','Nenhuma comunidade encontrada','Ajuste os filtros ou crie uma comunidade.','Criar uma comunidade','group');
 return header+` ${discovering?`<div class="card field-grid" style="padding:16px;margin-bottom:16px"><label class="field">Hobby<select class="select" id="group-hobby"><option value="">Todos os hobbies</option>${hobbies.map(hobby=>`<option value="${esc(hobby)}" ${state.groupHobby===hobby?'selected':''}>${esc(hobby)}</option>`).join('')}</select></label><label class="field">Cidade<select class="select" id="group-city"><option value="">Todas as cidades</option>${[...cities].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([key,label])=>`<option value="${esc(key)}" ${state.groupCity===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label></div>`:''}
 ${discovering?`<div class="filters"><button type="button" class="filter ${myInterests?'active':''}" data-action="toggle-group-my-interests" aria-pressed="${myInterests}">Meus interesses</button>
 <button type="button" class="filter ${savedOnly?'active':''}" data-action="toggle-saved-discovery-filter" aria-pressed="${savedOnly}">Grupos guardados</button>
 <label class="field">Ordenar grupos<select class="select" id="group-discovery-order"><option value="default" ${state.groupDiscoveryOrder==='default'?'selected':''}>Ordem padrão</option><option value="active" ${state.groupDiscoveryOrder==='active'?'selected':''}>Mais ativos recentemente</option></select></label></div>`:''}
 <div class="section-head"><h2>${discovering?'Descubra comunidades':'Seus grupos'}</h2><span class="pill">${list.length} ${list.length===1?'grupo':'grupos'}</span></div>
 ${list.length?`<div class="grid-two">${list.map(group=>groupCard(group,activity?.get(group.id),unread?.get(group.id)?.count,discovering?latest.get(group.id)?.createdAt||null:undefined)).join('')}</div>`:discovering?discoveryEmpty:empty('🧩',query?'Nenhuma comunidade encontrada':'Encontre seu primeiro grupo',query?'Mude os termos da busca.':'Descubra comunidades para participar.','Descobrir comunidades','discover-groups')}`;
}
const EVENT_OFFER_MS=3600000;
function eventSeatOffer(event,uid=me()){
 const start=event.offerAt?.toMillis?.();
 return event.cancelled!==true&&viewerEventSchedule(event).date>=today()&&event.waitlist?.[0]===uid
   && Number.isFinite(start)&&now()<start+EVENT_OFFER_MS?start+EVENT_OFFER_MS:null;
}
function scheduleEventOffers(){
 clearTimeout(state.eventOfferTimer);
 const uid=me();
 const offers=state.events.filter(event=>event.cancelled!==true&&viewerEventSchedule(event).date>=today()&&event.waitlist?.includes(uid)&&event.offerAt);
 if(!offers.length)return;
 const deadline=Math.min(...offers.map(event=>event.offerAt.toMillis()+EVENT_OFFER_MS));
 state.eventOfferTimer=setTimeout(async()=>{
   if(me()!==uid)return;
   const expired=offers.filter(event=>event.offerAt.toMillis()+EVENT_OFFER_MS<=now());
   await Promise.allSettled(expired.map(event=>changeEventSeat(event.id,'expire',uid)));
   if(me()===uid)render();
 },Math.max(2000,deadline-now()+1200));
}
async function changeEventSeat(id,intent,uid,confirmedConflict=false){
 const target=ref('events',id);
 return firebase.runTransaction(db,async transaction=>{
   const current=(await transaction.get(target)).data();
   if(!current||current.cancelled===true||viewerEventSchedule(current).date<today()||me()!==uid)return '';
   let {attendees,waitlist,capacity,offerAt}=current;
   const head=waitlist[0];
   const expired=offerAt&&offerAt.toMillis()+EVENT_OFFER_MS<=now();
   const changes={};
   let status='';
   if(expired&&intent!=='leave'&&intent!=='leave-queue'){
     waitlist=waitlist.slice(1);status='expired';
   }else if(intent==='expire')return '';
   else if(intent==='leave'&&attendees.includes(uid)){
     attendees=attendees.filter(person=>person!==uid);status='left';
   }else if(intent==='leave-queue'&&waitlist.includes(uid)){
     waitlist=waitlist.filter(person=>person!==uid);status='left-queue';
   }else if(intent==='join'&&!attendees.includes(uid)){
     if(attendees.length<capacity&&(!head||head===uid)){
       if(!confirmedConflict&&conflictingEvents({...current,id}).length)return 'conflict';
       attendees=[...attendees,uid];waitlist=waitlist.filter(person=>person!==uid);status='confirmed';
     }else if(confirmedConflict){
       return 'unavailable';
     }else if(!waitlist.includes(uid)){
       if(waitlist.length>=100)throw new Error('A lista de espera está cheia.');
       waitlist=[...waitlist,uid];status='queued';
     }
   }
   if(!status)return '';
   changes.attendees=attendees;changes.waitlist=waitlist;
   changes.offerAt=attendees.length<capacity&&waitlist.length
     ?(offerAt&&waitlist[0]===head?offerAt:firebase.serverTimestamp()):null;
   transaction.update(target,changes);
   return status;
 });
}
function eventFormat(event){
 if(event.format==='online'||event.format==='in-person')return event.format;
 const label=norm(event.location);
 return !label||/^(?:(?:evento|encontro) )?(?:on[- ]?line|virtual|remot[oa]|a distancia)\b/.test(label)||
   /^(?:zoom|google meet|microsoft teams|discord)(?:$|\s*[:–—-])/.test(label)||/https?:\/\/|^www\./i.test(label)?'online':'in-person';
}
function eventFormatOptions(format){
 return [['in-person','Presencial'],['online','Online']].map(([value,label])=>
   `<option value="${value}" ${format===value?'selected':''}>${label}</option>`).join('');
}
const eventTimeZones={
 'America/Sao_Paulo':'Brasília',
 'America/Manaus':'Manaus',
 'America/Rio_Branco':'Rio Branco',
 'America/Noronha':'Fernando de Noronha',
 UTC:'UTC'
};
const eventZoneFormatters=new Map();
function defaultEventTimeZone(){
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 return Object.hasOwn(eventTimeZones,zone)?zone:'America/Sao_Paulo';
}
function eventZoneToday(zone){
 return Object.hasOwn(eventTimeZones,zone)?new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format():today();
}
function eventFormatFields(format,location,roomUrl='',timeZone='',city=''){
 const online=format==='online';
 return `<label class="field">Formato<select class="select" name="format" required>${eventFormatOptions(format)}</select></label>
 <div data-format-field="in-person" ${online?'hidden':''}><label class="field">Local presencial<input class="input" name="location" maxlength="120" value="${esc(location)}" placeholder="Ex.: Praça central" ${online?'disabled':'required'}></label><label class="field">Cidade (opcional)<input class="input" name="city" maxlength="90" value="${esc(city)}" placeholder="Ex.: Nova Friburgo, RJ" ${online?'disabled':''}></label></div>
 <div data-format-field="online" ${online?'':'hidden'}><label class="field">Fuso horário do evento<select class="select" name="timeZone" ${online?'required':'disabled'}>${Object.entries(eventTimeZones).map(([zone,label])=>`<option value="${zone}" ${(timeZone||defaultEventTimeZone())===zone?'selected':''}>${label}</option>`).join('')}</select></label><label class="field">Link da sala online<input class="input" type="url" name="roomUrl" maxlength="2048" placeholder="https://" value="${esc(roomUrl)}" ${online?'required':'disabled'}></label><p class="tip">O link da sala fica disponível para quem confirmar presença.</p></div>`;
}
function syncEventFormatFields(form){
 form.querySelectorAll('[data-format-field]').forEach(section=>{
   const active=section.dataset.formatField===form.elements.format.value;
   section.hidden=!active;
   section.querySelectorAll('input,select').forEach(input=>{input.disabled=!active;input.required=active&&input.name!=='city';});
 });
 const zone=form.elements.format.value==='online'?form.elements.timeZone.value:'';
 form.elements.date.min=eventZoneToday(zone);
}
function validEventRoomUrl(value){
 if(!/^https:\/\/[^\s]+$/.test(value)||value.length>2048)return false;
 try{const url=new URL(value);return Boolean(url.hostname&&!url.username&&!url.password);}
 catch{return false;}
}
function canReadEventRoom(event,uid=me()){
 return Boolean(uid&&event?.format==='online'&&event.cancelled!==true&&
   (event.createdBy===uid||event.attendees?.includes(uid)));
}
async function getEventRoomUrl(id){
 const snapshot=await firebase.getDoc(ref('events',id,'private','room'));
 const url=snapshot.data()?.url||'';
 return validEventRoomUrl(url)?url:'';
}
function loadHomeEventRooms(){
 if(state.tab!=='home')return;
 const uid=me(),rooms=state.homeEventRooms;
 const events=confirmedEventsToday().filter(event=>canReadEventRoom(event,uid));
 const active=new Set(events.map(event=>event.id));
 for(const id of rooms.keys())if(!active.has(id))rooms.delete(id);
 for(const event of events){
   const current=rooms.get(event.id);
   if(current&&current.revision===event.revision)continue;
   const room={revision:event.revision,url:''};
   rooms.set(event.id,room);
   void getEventRoomUrl(event.id).then(url=>{
     if(me()!==uid||rooms.get(event.id)!==room)return;
     room.url=url;
     if(state.tab==='home')render();
   }).catch(()=>{if(rooms.get(event.id)===room)rooms.delete(event.id);});
 }
}
function renderHomeEventRoom(event){
 const room=state.homeEventRooms.get(event.id);
 return canReadEventRoom(event)&&room&&room.revision===event.revision?eventRoomLink(room.url):'';
}
async function loadEventRoom(force=false){
 const uid=me(),event=state.events.find(item=>item.id===state.selectedEvent);
 if(!['event-detail','event-edit'].includes(state.modal)||!canReadEventRoom(event,uid)){
   state.eventRoom=null;return;
 }
 if(!force&&state.eventRoom?.id===event.id&&state.eventRoom.revision===event.revision)return;
 const room={id:event.id,revision:event.revision,url:'',loading:true,error:false};
 state.eventRoom=room;render();
 try{
   const url=await getEventRoomUrl(event.id);
   if(state.eventRoom!==room||me()!==uid)return;
   room.url=url;
   if(state.modal==='event-edit'&&state.drafts.get('event-edit-form')?.roomUrl===''){
     state.drafts.get('event-edit-form').roomUrl=room.url;
     const input=document.querySelector('#event-edit-form [name="roomUrl"]');
     if(input&&!input.value)input.value=room.url;
   }
 }catch{room.error=true;}
 finally{
   room.loading=false;
   if(state.eventRoom===room&&state.selectedEvent===room.id&&['event-detail','event-edit'].includes(state.modal))render();
 }
}
function eventRoomLink(url){
 return url?`<a class="btn btn-primary btn-small" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Entrar no encontro</a>`:'';
}
function renderEventRoom(event){
 if(!canReadEventRoom(event)||!event.attendees?.includes(me()))return '';
 const room=state.eventRoom?.id===event.id?state.eventRoom:null;
 if(room?.url)return eventRoomLink(room.url);
 if(room?.error)return '<p class="tip">Não foi possível abrir o link da sala. <button class="text-action" data-action="retry-event-room">Tentar novamente</button></p>';
 return room?.loading?'<p class="tip">Carregando link da sala…</p>':'';
}
function eventDirectionsLink(event){
 const location=String(event.location??'').trim();
 const label=norm(location);
 if(event.cancelled===true||eventFormat(event)==='online'||!/[\p{L}\d]/u.test(location)||
   /^(?:(?:evento|encontro|local|endereco) )?(?:on[- ]?line|virtual|remot[oa]|a distancia|a combinar|a definir|a confirmar|nao informado|indefinido|em breve)\b/.test(label)||
   /^(?:zoom|google meet|microsoft teams|discord)(?:$|\s*[:–—-])/.test(label)||
   /https?:\/\/|^www\./i.test(location))return '';
 const url=new URL('https://www.google.com/maps/dir/');
 url.searchParams.set('api','1');
 url.searchParams.set('destination',eventLocationWithCity(event));
 return `<a class="text-action" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Como chegar</a>`;
}
function eventCard(event, inGroup=false, detail=false) {
 const attendees=event.attendees||[],waitlist=event.waitlist||[];
 const attending=attendees.includes(me());
 const saved=state.savedEventDates.has(event.id);
 const schedule=viewerEventSchedule(event),future=schedule.date>=today();
 const limited=Number.isInteger(event.capacity),position=limited?waitlist.indexOf(me()):-1;
 const offer=limited?eventSeatOffer(event):null;
 const waiting=limited&&(attendees.length>=event.capacity||waitlist.length>0);
 const group=state.groups.find(item=>item.id===event.groupId);
 const canJoin=!event.groupId||group?.members?.includes(me());
 const format=eventFormat(event)==='online'?'Online':'Presencial';
 const time=`${dateLabel(schedule.date)} · ${esc(eventTimeLabel(event,schedule))}${event.timeZone?' (seu horário)':''}`;
 const place=format==='Online'?'Evento online':esc(eventLocationWithCity(event)||'Local a combinar');
 const attendance=limited?`${attendees.length} de ${event.capacity} vagas ocupadas`:`${attendees.length} interessados`;
 const confirming=limited||event.groupId;
 const status=event.cancelled===true?'Evento cancelado':attending?(confirming?'Presença confirmada':'Interesse registrado'):!future?'Evento encerrado':offer&&canJoin?'Vaga reservada':position>=0?'Na lista de espera':waiting?'Lista de espera disponível':limited?'Vagas disponíveis':'';
 const groupLink=group&&!inGroup?`<button class="text-action" data-action="view-group" data-id="${esc(group.id)}">${esc(group.name)}</button>`:'';
 const rsvpLabel=event.cancelled===true?'Cancelado':attending?(confirming?'Cancelar presença':'Remover interesse'):!future?'Encerrado':offer&&canJoin?'Confirmar vaga':position>=0?'Sair da lista de espera':!canJoin?'Só para membros':limited&&waiting?'Entrar na lista de espera':confirming?'Confirmar presença':'Tenho interesse';
 const rsvp=attending&&!detail&&event.cancelled!==true?`<button type="button" data-action="view-event" data-id="${esc(event.id)}" class="btn btn-outline btn-small">${confirming?'Ver minha presença':'Ver meu interesse'}</button>`:
   `<button type="button" data-action="rsvp" data-id="${esc(event.id)}" class="btn btn-small ${attending?'btn-outline':'btn-primary'}" ${state.busy||event.cancelled===true||(!attending&&(!future||(!canJoin&&position<0)))?'disabled':''}>${rsvpLabel}</button>`;
 return `<article class="card event-card ${detail?'event-card-detail':''}">
 <div class="event-card-heading"><span class="event-format-label">${format}</span><span class="post-category">${emoji(event.hobby)} ${esc(event.hobby||'Outros')}</span></div>
 ${detail?`${groupLink}<dl class="event-details-facts"><div><dt>Data e horário</dt><dd>${time}</dd></div>
 <div><dt>Local</dt><dd>${place} ${eventDirectionsLink(event)}</dd></div>
 <div><dt>Disponibilidade</dt><dd>${attendance}</dd></div></dl>`:`
 <h3><button class="text-action" data-action="view-event" data-id="${esc(event.id)}">${esc(event.title)}</button></h3>
 <div class="event-card-heading"><span class="event-day">${time}</span>${groupLink}</div>
 <div class="card-meta event-place">${icon('map')} ${place} ${eventDirectionsLink(event)}</div>`}
 <p>${esc(detail?event.description:short(event.description||'Encontre pessoas com os mesmos interesses.',115))}</p>
 ${status?`<p class="event-card-status">${status}</p>`:''}
 <div class="card-bottom">${detail?'':`<span class="card-meta">${icon('users')} ${attendance}</span>`}${rsvp}</div>
 ${offer&&canJoin?`<p class="tip">Sua vaga está reservada até ${esc(new Date(offer).toLocaleString('pt-BR'))}.</p><button class="text-action" data-action="release-event-seat" data-id="${esc(event.id)}" ${state.busy?'disabled':''}>Liberar vaga</button>`:position>=0&&future&&event.cancelled!==true?`<p class="tip">Você está na posição ${position+1} da lista de espera.</p>`:''}
 ${!event.cancelled&&event.revision>0?'<p class="pill">Evento atualizado</p>':''}
 <div class="event-card-tools">
 <button class="text-action" data-action="save-event" data-id="${esc(event.id)}" data-value="${saved?'remove':'save'}" aria-pressed="${saved}">${icon('bookmark')} ${saved?'Remover dos salvos':'Salvar evento'}</button>
 ${!detail&&event.cancelled!==true?`<button class="text-action" data-action="share-event" data-id="${esc(event.id)}">Compartilhar evento</button>`:''}
 ${!detail&&canRepeatEvent(event)?`<button type="button" class="btn btn-outline btn-small" data-action="repeat-event" data-id="${esc(event.id)}">Criar nova edição</button>`:''}
 ${detail?'':eventCalendarButton(event)}
 ${hasPersonalCheckin(event)?'<p class="pill">Presença registrada</p>':''}
 ${!detail&&feedbackAvailable(event)&&(canReviewEvent(event)||event.createdBy===me())?`<button class="text-action" data-action="view-event" data-id="${esc(event.id)}">${event.createdBy===me()?'Ver avaliações':'Avaliar encontro'}</button>`:''}
 </div></article>`;
}
function canReadEventBulletins(event){
 return Boolean(me()&&(event.createdBy===me()||event.attendees?.includes(me())));
}
function watchEventBulletins(){
 const uid=me();
 const available=new Set(state.events.filter(canReadEventBulletins).map(event=>event.id));
 for(const [id,watch] of state.eventBulletins){
   if(available.has(id))continue;
   watch.unsubscribe();state.eventBulletins.delete(id);
 }
 for(const id of available){
   if(state.eventBulletins.has(id)&&!state.eventBulletins.get(id).error)continue;
   const watch={entries:null,error:''};
   state.eventBulletins.set(id,watch);
   const latest=firebase.query(col('events',id,'bulletins'),firebase.orderBy('createdAt','desc'),firebase.limit(10));
   watch.unsubscribe=firebase.onSnapshot(latest,snapshot=>{
     if(me()!==uid||state.eventBulletins.get(id)!==watch)return;
     watch.entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));render();
   },error=>{
     if(me()!==uid||state.eventBulletins.get(id)!==watch)return;
     watch.error='Não foi possível carregar os recados.';render();
     console.error('HobbyHub event bulletins:',error);
   });
 }
}
function renderEventBulletins(event){
 if(!canReadEventBulletins(event))return '';
 const watch=state.eventBulletins.get(event.id);
 const entries=watch?.entries;
 const items=entries?.map(item=>`<article class="card" id="event-bulletin-${esc(item.id)}" tabindex="-1" style="padding:12px">
 <small class="muted">${when(item.createdAt?.toMillis?.())}</small><p class="post-copy" style="margin:6px 0">${esc(item.text)}</p></article>`).join('');
 return `<section class="form-stack" style="margin:16px 0" aria-label="Recados do organizador">
 <h3>Recados do organizador</h3>
 ${watch?.error?`<p class="tip">${watch.error}</p>`:entries?items||'<p class="tip">Ainda não há recados para este evento.</p>':'<p class="tip">Carregando recados…</p>'}
 ${event.createdBy===me()&&event.cancelled!==true?`<form id="event-bulletin-form" data-draft="true" data-draft-key="${esc('event-bulletin:'+event.id)}" class="form-stack">
 <label class="field">Recado para os confirmados<textarea class="textarea" name="text" required minlength="3" maxlength="500"></textarea></label>
 <button class="btn btn-primary btn-small" type="submit" ${state.busy?'disabled':''}>Publicar recado</button></form>`:''}
 </section>`;
}
const eventCheckinDay=()=>new Date(now()-3*60*60*1000).toISOString().slice(0,10);
function canCheckInEvent(event){
 return Boolean(me()&&event?.createdBy===me()&&event.cancelled!==true&&event.date===eventCheckinDay());
}
async function loadEventCheckins(eventId){
 const uid=me(),data={eventId,present:null,error:''};
 state.eventCheckins=data;
 try{
   const result=await firebase.getDocs(col('events',eventId,'checkins'));
   data.present=new Set(result.docs.map(doc=>doc.id));
 }catch(error){data.error=friendlyError(error);}
 if(me()===uid&&state.eventCheckins===data&&state.modal==='event-detail'&&state.selectedEvent===eventId)render();
}
function canComposeEventRecap(event){
 return Boolean(me()&&event?.createdBy===me()&&event.groupId&&pollMember(event.groupId)&&feedbackAvailable(event));
}
function renderEventOrganizerPanel(event){
 if(!me()||event.createdBy!==me())return '';
 const attendees=[...new Set(event.attendees||[])];
 const limited=Number.isInteger(event.capacity);
 const active=event.cancelled!==true&&event.date>=today();
 const reserved=active&&limited&&eventSeatOffer(event,event.waitlist?.[0])?1:0;
 const free=limited?Math.max(0,event.capacity-attendees.length-reserved):0;
 const waiting=(event.waitlist?.length||0)-reserved;
 const checkins=state.eventCheckins?.eventId===event.id?state.eventCheckins:null;
 const present=checkins?.present;
 const finished=feedbackAvailable(event);
 const editable=Boolean(present)&&canCheckInEvent(event);
 const names=[...new Set([...attendees,...(present||[])])].map(uid=>({uid,name:member(uid)?.name||'Perfil indisponível'}))
   .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 return `<section class="card form-stack" style="padding:14px;margin:16px 0" aria-label="Painel do organizador">
 <h3>Painel do organizador</h3>
 ${finished?'<h4>Resumo pós-evento</h4>':''}
 <dl class="grid-two" style="margin:0">
 <div><dt>${finished?'Confirmações registradas':limited?'Vagas ocupadas':'Presenças confirmadas'}</dt><dd><strong>${attendees.length}${limited&&!finished?' de '+event.capacity:''}</strong></dd></div>
 ${finished?`<div><dt>Check-ins registrados</dt><dd><strong>${present?present.size:'—'}</strong></dd></div>`:''}
 ${active&&limited?`<div><dt>Vagas livres</dt><dd><strong>${free}</strong></dd></div>
 <div><dt>Reservas pendentes</dt><dd><strong>${reserved}</strong></dd></div>
 <div><dt>Pessoas aguardando na fila</dt><dd><strong>${waiting}</strong></dd></div>`:''}
 </dl>
 <h4>Participantes confirmados e check-in</h4>
 ${!finished||!present?`<p class="tip">${checkins?.error?esc(checkins.error):present?`${present.size} ${present.size===1?'pessoa presente':'pessoas presentes'}`:'Carregando check-ins…'}</p>`:''}
 ${!editable&&event.cancelled!==true&&event.date>eventCheckinDay()?'<p class="tip">O check-in fica disponível no dia do encontro.</p>':''}
 ${names.length?`<ul class="form-stack" style="padding-left:20px;margin:0">${names.map(({uid,name})=>{
   const checked=present?.has(uid),confirmed=attendees.includes(uid);
   return `<li><div class="toggle-row" style="flex-wrap:wrap"><span>${esc(name)}${uid===me()?' (organizador)':''}${checked?' <strong>· Presente</strong>':''}${confirmed?'':' · Confirmação retirada'}</span>
   ${editable&&(checked||confirmed)?`<button class="text-action" data-action="${checked?'undo-event-checkin':'record-event-checkin'}" data-id="${esc(uid)}" ${state.busy?'disabled':''}>${checked?'Desfazer check-in':'Marcar chegada'}</button>`:''}</div></li>`;
 }).join('')}</ul>`:'<p class="tip">Nenhuma presença confirmada.</p>'}
 ${finished?renderEventFeedback(event):''}
 ${canComposeEventRecap(event)?`<button class="btn btn-outline btn-small" data-action="compose-event-recap" data-id="${esc(event.id)}">Publicar relato do encontro</button>`:''}
 </section>`;
}
function historyKey(event){return `${event.id}:${event.date}:${event.revision||0}`;}
function hasPersonalCheckin(event){
 return Boolean(event&&state.personalHistory.records.get(historyKey(event)));
}
function canReviewEvent(event,uid=me()){
 return Boolean(uid&&(event?.attendees?.includes(uid)||(uid===me()&&hasPersonalCheckin(event))));
}
async function loadPersonalHistory(){
 const uid=me(),history=state.personalHistory;
 if(!uid||history.loading||state.eventFilter!=='history'||state.tab!=='events')return;
 const missing=state.events.filter(event=>feedbackAvailable(event)&&!history.records.has(historyKey(event))).reverse();
 if(!missing.length)return;
 history.loading=true;history.error=false;render();
 for(let offset=0;offset<missing.length;offset+=8){
   const results=await Promise.allSettled(missing.slice(offset,offset+8).map(async event=>{
     const record=await firebase.getDocFromServer(ref('events',event.id,'checkins',uid));
     return [historyKey(event),record.exists()];
   }));
   if(me()!==uid||state.personalHistory!==history)return;
   for(const result of results){
     if(result.status==='fulfilled')history.records.set(...result.value);
     else history.error=true;
   }
   if(state.tab==='events'&&state.eventFilter==='history')render();
   else break;
 }
 history.loading=false;
 if(state.tab==='events'&&state.eventFilter==='history')render();
}
function eventWeek(date,offset){
 const monday=new Date(date.getFullYear(),date.getMonth(),date.getDate()-(date.getDay()+6)%7+offset*7,12);
 return Array.from({length:7},(_,i)=>new Date(monday.getFullYear(),monday.getMonth(),monday.getDate()+i,12));
}
function exportableWeekEvents(days){
 const first=localDateKey(days[0]),last=localDateKey(days[6]);
 return state.events.filter(event=>{
   const {date}=viewerEventSchedule(event);
   return event.cancelled!==true&&event.attendees?.includes(me())&&date>=first&&date<=last&&hasCalendarSchedule(event);
 }).sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b)));
}
function renderUpcomingEventsByDay(events,date){
 const todayKey=localDateKey(date),tomorrowKey=tomorrow(date);
 const days=new Map();
 for(const event of events){
   const key=viewerEventSchedule(event).date;
   if(!days.has(key))days.set(key,[]);
   days.get(key).push(event);
 }
 return `<div class="form-stack">${[...days].map(([day,entries])=>{
   const weekday=new Date(day+'T12:00:00');
   const fullDate=Number.isFinite(weekday.getTime())?weekday.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'}):'Data a combinar';
   const title=day===todayKey?'Hoje':day===tomorrowKey?'Amanhã':fullDate.charAt(0).toUpperCase()+fullDate.slice(1);
   return `<section class="form-stack" aria-labelledby="upcoming-day-${esc(day)}">
   <h2 id="upcoming-day-${esc(day)}" style="font-size:16px;margin:0">${esc(title)}</h2>
   <div class="grid-two">${entries.map(event=>eventCard(event)).join('')}</div>
   </section>`;
 }).join('')}</div>`;
}
function renderEventWeek(days,events){
 const sections=days.map(day=>{
   const entries=events.filter(event=>viewerEventSchedule(event).date===localDateKey(day));
   return entries.length?`<section class="form-stack"><h3>${day.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})}</h3>
   <div class="grid-two">${entries.map(event=>{
     const conflict=isConfirmedEventOn(event,localDateKey(day))&&conflictingEvents(event).length;
     return `<div>${conflict?'<p class="tip">Conflito: outro encontro confirmado coincide com este horário.</p>':''}${eventCard(event)}</div>`;
   }).join('')}</div></section>`:'';
 }).join('');
 const label=day=>day.toLocaleDateString('pt-BR');
 return `<div class="form-stack"><div class="toggle-row" style="flex-wrap:wrap">
 <button id="event-week-previous" class="btn btn-outline btn-small" data-action="event-week" data-value="previous">Semana anterior</button>
 <strong role="status">${label(days[0])} a ${label(days[6])}</strong>
 <button id="event-week-next" class="btn btn-outline btn-small" data-action="event-week" data-value="next">Próxima semana</button>
 <button id="event-week-current" class="text-action" data-action="event-week" data-value="current">Semana atual</button></div>
 ${exportableWeekEvents(days).length?`<div><button class="btn btn-outline btn-small" data-action="export-event-week">Exportar semana</button>
 <p class="tip">O arquivo inclui os encontros confirmados da semana. Consulte o HobbyHub para ver alterações posteriores.</p></div>`:''}
 ${sections||'<p class="tip">Nenhum encontro confirmado nesta semana com os filtros atuais.</p>'}</div>`;
}
async function loadEventInvitations(sent=state.eventFilter==='sent-invites'){
 const uid=me();
 if(!uid)return;
 const key=sent?'sentEventInvites':'receivedEventInvites';
 const previous=state[key];
 const inbox={entries:[],limit:25,loading:true,partial:false,query:previous?.query||'',status:previous?.status||'all'};
 state[key]=inbox;
 render();
 const active=()=>me()===uid&&state[key]===inbox;
 const threads=state.threads.filter(thread=>thread.participants?.includes(uid));
 for(let index=0;index<threads.length&&active();index+=6){
   await Promise.all(threads.slice(index,index+6).map(async thread=>{
     const peer=thread.participants.find(id=>id!==uid);
     if(!peer||thread.id!==threadId(uid,peer))return;
     try{
       const snapshot=await firebase.getDocs(eventInvitationMessageQuery(thread.id));
       if(!active())return;
       for(const doc of snapshot.docs){
         const message=doc.data();
         const invitation=message.senderId===(sent?uid:peer)&&!message.deletedAt&&directEventInvitation(message.text);
         if(invitation)inbox.entries.push({invitation,peer,thread,id:doc.id,createdAt:message.createdAt});
       }
     }catch{inbox.partial=true;}
   }));
 }
 if(!active())return;
 inbox.loading=false;
 render();
}
function receivedInviteMarkerId(entry){
 return entry.thread.id+':'+entry.id;
}
async function updateDismissedEventInvite(id,peer,dismiss){
 const uid=me(),inbox=state.receivedEventInvites;
 if(!uid||state.tab!=='events'||state.eventFilter!=='invites'||!inbox)return;
 const entry=inbox.entries.find(item=>item.id===id&&item.peer===peer);
 if(!entry)return;
 const markerId=receivedInviteMarkerId(entry);
 if(state.dismissedEventInviteIds.has(markerId)===dismiss)return;
 await attempt(async()=>{
   const marker=ref('members',uid,'dismissedEventInvites',markerId);
   if(dismiss)await firebase.setDoc(marker,{threadId:entry.thread.id,messageId:id});
   else await firebase.deleteDoc(marker);
   if(me()===uid)showToast(dismiss?'Convite dispensado.':'Convite restaurado.');
 },'updatingDismissedEventInvite');
}
const eventInviteStatusFilters=[['all','Todos'],['pending','Sem resposta'],['confirmed','Confirmados'],['waitlist','Lista de espera']];
function renderReceivedEventInvitations(){
 const inbox=state.receivedEventInvites;
 if(!inbox||inbox.loading)return '<p class="tip" role="status">Carregando convites recebidos…</p>';
 const uid=me(),day=today(),events=new Map(state.events.map(event=>[event.id,event]));
 const dismissed=state.showDismissedEventInvites;
 const query=norm(inbox.query),statusFilter=inbox.status||'all';
 const entries=inbox.entries.filter(entry=>state.dismissedEventInviteIds.has(receivedInviteMarkerId(entry))===dismissed).map(entry=>{
   const event=events.get(entry.invitation.id);
   const schedule=event&&viewerEventSchedule(event);
   const pending=Boolean(event&&!event.cancelled&&schedule.date>=day&&
     !event.attendees?.includes(uid)&&!event.waitlist?.includes(uid));
   const status=pending?'pending':!event||event.cancelled?'other':event.attendees?.includes(uid)?'confirmed':
     schedule.date>=day&&event.waitlist?.includes(uid)?'waitlist':'other';
   const sender=member(entry.peer)?.name||entry.thread.names?.[entry.peer]||'Pessoa';
   return {...entry,event,pending,status,sender,date:schedule?.date||'',time:schedule?.time||''};
 }).filter(entry=>(statusFilter==='all'||entry.status===statusFilter)&&(!query||
   norm(entry.event?.title||entry.invitation.title).includes(query)||norm(entry.sender).includes(query)))
 .sort((a,b)=>Number(b.pending)-Number(a.pending)||
   (a.pending?(a.date+a.time).localeCompare(b.date+b.time):0)||(b.createdAt||0)-(a.createdAt||0));
 return `<section class="form-stack" aria-label="Convites recebidos">
 <div class="toggle-row" style="flex-wrap:wrap" role="group" aria-label="Mostrar convites">
 <button type="button" class="btn btn-small ${dismissed?'btn-outline':'btn-soft'}" data-action="filter-dismissed-event-invites" data-value="active" aria-pressed="${!dismissed}">Recebidos</button>
 <button type="button" class="btn btn-small ${dismissed?'btn-soft':'btn-outline'}" data-action="filter-dismissed-event-invites" data-value="dismissed" aria-pressed="${dismissed}">Dispensados</button>
 <button type="button" class="btn btn-outline btn-small" data-action="refresh-event-invitations">Atualizar convites</button>
 </div>
 <label class="field">Buscar convites<input id="received-event-invite-search" class="input" type="search" maxlength="100" placeholder="Nome do evento ou de quem enviou" value="${esc(inbox.query||'')}"></label>
 <div class="filters" role="group" aria-label="Situação do convite">${eventInviteStatusFilters.map(([value,label])=>`<button type="button" class="filter ${statusFilter===value?'active':''}" data-action="filter-event-invite-status" data-value="${value}" aria-pressed="${statusFilter===value}">${label}</button>`).join('')}</div>
 ${inbox.partial?'<p class="tip" role="status">Algumas conversas não puderam ser consultadas.</p>':''}
 ${!entries.length&&!inbox.partial?`<p class="tip" role="status">${query||statusFilter!=='all'?'Nenhum convite encontrado.':dismissed?'Nenhum convite dispensado.':'Nenhum convite recebido pelo chat.'}</p>`:''}
 ${entries.slice(0,inbox.limit).map(entry=>`<article class="card form-stack" style="padding:14px;overflow-wrap:anywhere">
 <p class="mini muted">Enviado por ${esc(entry.sender)}</p>
 ${renderEventInvitation(entry.invitation,entry.event,!dismissed,true)}
 <button type="button" class="btn btn-outline btn-small" data-action="open-event-invitation-chat" data-id="${esc(entry.id)}" data-value="${esc(entry.peer)}">Abrir conversa original</button>
 <button type="button" class="btn btn-outline btn-small" data-action="${dismissed?'restore-event-invite':'dismiss-event-invite'}" data-id="${esc(entry.id)}" data-value="${esc(entry.peer)}" ${state.updatingDismissedEventInvite?'disabled':''}>${dismissed?'Restaurar convite':'Dispensar convite'}</button>
 </article>`).join('')}
 ${entries.length>inbox.limit?'<button type="button" class="btn btn-soft" data-action="more-event-invitations">Ver mais convites</button>':''}
 </section>`;
}
function renderSentEventInvitations(){
 const outbox=state.sentEventInvites;
 if(!outbox||outbox.loading)return '<p class="tip" role="status">Carregando convites enviados…</p>';
 const events=new Map(state.events.map(event=>[event.id,event])),query=norm(outbox.query);
 const entries=outbox.entries.map(entry=>({...entry,event:events.get(entry.invitation.id),
   recipient:member(entry.peer)?.name||entry.thread.names?.[entry.peer]||'Pessoa'
 })).filter(entry=>!query||norm(entry.event?.title||entry.invitation.title).includes(query)||norm(entry.recipient).includes(query))
 .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
 return `<section class="form-stack" aria-label="Convites enviados">
 <label class="field">Buscar convites<input id="sent-event-invite-search" class="input" type="search" maxlength="100" placeholder="Nome do evento ou da pessoa convidada" value="${esc(outbox.query)}"></label>
 <div><button type="button" class="btn btn-outline btn-small" data-action="refresh-event-invitations">Atualizar convites</button></div>
 ${outbox.partial?'<p class="tip" role="status">Algumas conversas não puderam ser consultadas.</p>':''}
 ${!entries.length&&!outbox.partial?`<p class="tip" role="status">${query?'Nenhum convite encontrado.':'Nenhum convite enviado pelo chat.'}</p>`:''}
 ${entries.slice(0,outbox.limit).map(entry=>`<article class="card form-stack" style="padding:14px;overflow-wrap:anywhere">
 <p class="mini muted">Enviado para ${esc(entry.recipient)}${entry.createdAt?' · '+esc(new Date(entry.createdAt).toLocaleString('pt-BR')):''}</p>
 ${renderEventInvitation(entry.invitation,entry.event)}
 <button type="button" class="btn btn-outline btn-small" data-action="open-event-invitation-chat" data-id="${esc(entry.id)}" data-value="${esc(entry.peer)}">Abrir conversa original</button>
 </article>`).join('')}
 ${entries.length>outbox.limit?'<button type="button" class="btn btn-soft" data-action="more-event-invitations">Ver mais convites</button>':''}
 </section>`;
}
function activeEventInvitationList(){
 return state.eventFilter==='sent-invites'?state.sentEventInvites:state.eventFilter==='invites'?state.receivedEventInvites:null;
}
function currentEventSearch(){
 return {query:state.eventSearch.trim(),hobby:state.eventHobby,community:state.eventCommunity,
   format:state.eventFormat,city:state.eventCityFilter};
}
function eventMatchesSearch(event,search,group){
 if(search.hobby&&event.hobby!==search.hobby)return false;
 if(search.community&&event.groupId!==search.community)return false;
 if(search.format&&eventFormat(event)!==search.format)return false;
 const city=search.city==='mine'?cityKey(myLocation()):search.city.slice(5);
 if(search.city&&!eventMatchesCity(event,city,group))return false;
 return !search.query||norm([event.title,event.description,event.location,event.city,group?.name,group?.location].join(' ')).includes(search.query);
}
function newEventAlertTime(event,day){
 if(event.cancelled||event.createdBy===me()||event.attendees?.includes(me())||
    state.blockedIds.includes(event.createdBy)||state.mutedCommunityIds.has(event.groupId)||
    viewerEventSchedule(event).date<day)return NaN;
 return typeof event.createdAt==='number'?event.createdAt:event.createdAt?.toMillis?.();
}
function savedSearchAlert(search){
 return {...search,query:norm(search.query),since:search.alertSince.toMillis(),
   reviewedAt:search.reviewedAt?.toMillis?.()??-Infinity};
}
function matchesSavedSearchAlert(event,search,created,group){
 return created>=search.since&&created>search.reviewedAt&&eventMatchesSearch(event,search,group);
}
function savedEventSearchNews(search){
 if(!search?.alertSince)return [];
 const alert=savedSearchAlert(search),day=today();
 return state.events.filter(event=>matchesSavedSearchAlert(event,alert,newEventAlertTime(event,day),
   state.groups.find(group=>group.id===event.groupId)));
}
function renderSavedEventSearchNews(){
 const panel=state.savedEventSearchNews;
 const search=state.savedEventSearches.get(panel?.id);
 const events=savedEventSearchNews(search).sort((a,b)=>eventScheduleKey(a).localeCompare(eventScheduleKey(b)));
 return modalWrap('Novidades da busca',`<div class="form-stack">
 <button type="button" class="text-action" data-action="back-saved-event-search-news">${panel?.previous==='notifications'?'Voltar às notificações':'Voltar a Minhas buscas'}</button>
 ${search?`<h3>${esc(search.name)}</h3>`:''}
 ${events.length?`<button type="button" class="btn btn-outline btn-small" data-action="review-saved-event-search-news" ${state.busy?'disabled':''}>Marcar novidades como vistas</button>`:''}
 ${!events.length?'<p class="tip" role="status">Nenhum evento novo nesta busca.</p>':''}
 ${events.slice(0,panel?.limit||25).map(event=>`<article class="card form-stack" style="padding:12px">
 <strong>${esc(event.title)}</strong>
 <p class="mini muted">${esc(dateLabel(viewerEventSchedule(event).date))} ${esc(eventTimeLabel(event))}</p>
 <button type="button" class="btn btn-soft btn-small" data-action="view-event" data-id="${esc(event.id)}">Ver evento</button>
 </article>`).join('')}
 ${events.length>(panel?.limit||25)?'<button type="button" class="btn btn-outline" data-action="more-saved-event-search-news">Ver mais eventos</button>':''}
 </div>`);
}
function renderSavedEventSearches(){
 const entries=[...state.savedEventSearches.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const canSave=Object.values(currentEventSearch()).some(Boolean);
 return modalWrap('Minhas buscas',`<div class="form-stack">
 ${!state.savedEventSearchesLoaded?'<p class="tip" role="status">Carregando buscas salvas…</p>':`
 ${entries.map(entry=>{
 const count=savedEventSearchNews(entry).length;
 return `<div class="card toggle-row" style="padding:10px;flex-wrap:wrap;justify-content:space-between">
 <button type="button" class="btn btn-soft btn-small" data-action="apply-event-search" data-id="${esc(entry.id)}">${esc(entry.name)}</button>
 <button type="button" class="btn btn-outline btn-small" data-action="toggle-event-search-alert" data-id="${esc(entry.id)}" aria-pressed="${Boolean(entry.alertSince)}" ${state.busy?'disabled':''}>${entry.alertSince?'Aviso ligado':'Avisar sobre novos eventos'}</button>
 <button type="button" class="btn btn-outline btn-small" data-action="delete-event-search" data-id="${esc(entry.id)}" aria-label="Remover busca ${esc(entry.name)}" ${state.busy?'disabled':''}>Remover</button>
 ${entry.alertSince?`<div class="toggle-row" style="flex-wrap:wrap"><small>${count} ${count===1?'evento novo':'eventos novos'}</small>
 <button type="button" class="text-action" data-action="view-saved-event-search-news" data-id="${esc(entry.id)}">Ver novidades</button></div>`:''}
 </div>`;
 }).join('')}
 ${!entries.length?'<p class="mini muted">Nenhuma busca salva.</p>':''}`}
 ${canSave?`<form id="save-event-search-form" class="form-stack" data-draft="true" data-draft-key="save-event-search-form">
 <label class="field">Nome para a busca atual<input class="input" name="name" maxlength="60" required placeholder="Ex.: Fotografia em Petrópolis"></label>
 <button type="submit" class="btn btn-primary" ${state.busy||!state.savedEventSearchesLoaded?'disabled':''}>Salvar busca atual</button>
 </form>`:'<p class="mini muted">Selecione filtros na agenda para salvar uma busca.</p>'}
 </div>`);
}
// Discovery only: do not hide cancellations from members' personal history.
function eventDiscoverable(event){
 return event.cancelled!==true&&!state.blockedIds.includes(event.createdBy)&&!state.mutedCommunityIds.has(event.groupId);
}
function renderEvents(now=new Date()) {
 const day=localDateKey(now);
 const time=now.toTimeString().slice(0,5);
 const eventFilter=state.eventFilter;
 const filters=`<div class="filters event-agenda-tabs" id="event-agenda-tabs" role="group" aria-label="Agenda de eventos">${[['upcoming','Próximos'],['invites','Convites recebidos'],['sent-invites','Convites enviados'],['recommended','Para você'],['mine','Meus eventos'],['saved','Salvos'],['history','Histórico'],['waitlist','Lista de espera'],['past','Encerrados'],['all','Todos']].map(([id,title])=>`<button id="event-filter-${id}" class="filter ${eventFilter===id?'active':''}" aria-pressed="${eventFilter===id}" data-action="event-filter" data-value="${id}">${title}</button>`).join('')}</div>`;
 const alerts=`<div class="toggle-row event-agenda-actions">
 <button type="button" class="btn btn-primary btn-small event-mobile-create" data-action="event">${icon('plus')} Criar evento</button>
 <button type="button" class="btn btn-outline btn-small" data-action="event-hobby-alerts">Alertas por hobby</button></div>`;
 if(eventFilter==='invites')return filters+alerts+renderReceivedEventInvitations();
 if(eventFilter==='sent-invites')return filters+alerts+renderSentEventInvitations();
 const weekly=eventFilter==='mine'&&state.eventAgendaView==='week';
 const days=weekly?eventWeek(now,state.eventWeekOffset):[];
 const query=norm(state.eventSearch);
 const communities=new Map(state.groups.map(group=>[group.id,group]));
 const interests=new Set((state.profile?.hobbies||[]).map(hobby=>norm(hobby).trim()).filter(Boolean));
 const agendaSource=['upcoming','recommended'].includes(eventFilter)?state.events.filter(eventDiscoverable):state.events;
 const hobbies=[...new Set(agendaSource.map(event=>event.hobby).filter(hobby=>typeof hobby==='string'&&hobby))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const eventGroups=[...new Set(agendaSource.map(event=>event.groupId))].map(id=>communities.get(id)).filter(Boolean)
   .sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
 const cityFilter=state.eventCityFilter;
 const search={...currentEventSearch(),query};
 const city=cityFilter==='mine'?cityKey(myLocation()):cityFilter.slice(5);
 const cityOptions=new Map();
 for(const event of agendaSource){
   if(eventFormat(event)==='online')continue;
   const label=String(event.city||communities.get(event.groupId)?.location||'').trim();
   const key=cityKey(label);
   if(!key||['brasil','online','a combinar','a definir'].includes(key))continue;
   if(!cityOptions.has(key)||event.city)cityOptions.set(key,label);
 }
 const sortedCities=[...cityOptions].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
 const filterCount=[state.eventHobby,state.eventCommunity,state.eventFormat,cityFilter].filter(Boolean).length;
 const filtering=Boolean(query||filterCount);
 const events=agendaSource.filter(event=>{
   const schedule=viewerEventSchedule(event);
   const group=communities.get(event.groupId);
   if(!eventMatchesSearch(event,search,group))return false;
   if(eventFilter==='all')return true;
   if(eventFilter==='mine')return event.attendees?.includes(me())&&(!weekly||(schedule.date>=localDateKey(days[0])&&schedule.date<=localDateKey(days[6])));
   if(eventFilter==='saved')return state.savedEventDates.has(event.id);
   if(eventFilter==='history')return feedbackAvailable(event)&&canReviewEvent(event);
   if(eventFilter==='waitlist')return schedule.date>=day&&event.cancelled!==true&&event.waitlist?.includes(me());
   if(eventFilter==='past')return schedule.date&&schedule.date<day;
   if(eventFilter==='recommended')return event.cancelled!==true
     && (schedule.date>day||(schedule.date===day&&(!schedule.time||schedule.time>=time)))
     && (interests.has(norm(event.hobby).trim())||group?.members?.includes(me()));
   return schedule.date>=day;
 }).sort((a,b)=>{
   const order=eventScheduleKey(a).localeCompare(eventScheduleKey(b));
   return eventFilter==='past'||eventFilter==='history'?-order:order;
 });
 const emptyAgenda=filtering?empty('🗓️','Nenhum evento encontrado','Mude a busca ou ajuste os filtros.')
   :eventFilter==='recommended'?empty('🗓️','Nenhum encontro recomendado por enquanto','As sugestões aparecem quando há eventos dos seus hobbies ou das comunidades de que você participa.','Ver próximos eventos','upcoming-events')
   :eventFilter==='mine'?empty('🗓️','Você ainda não confirmou nenhum evento','Confira os próximos encontros para encontrar um evento de que queira participar.','Ver próximos eventos','upcoming-events')
   :eventFilter==='history'?empty('🗓️','Nenhum evento no seu histórico','Os encontros encerrados que você confirmou ou em que fez check-in aparecem por aqui.')
   :eventFilter==='saved'?empty('🔖','Você ainda não salvou nenhum evento','Salve um encontro para voltar aos detalhes mais tarde.','Ver próximos eventos','upcoming-events')
   :eventFilter==='waitlist'?empty('🗓️','Você não está em nenhuma lista de espera','Ao entrar na fila de um evento lotado, acompanhe sua posição por aqui.','Ver próximos eventos','upcoming-events')
   :empty('🗓️','Nada marcado ainda','Seja a primeira pessoa a transformar uma conversa em um encontro.','Criar evento','event');
 return `<section class="home-illustrated event-agenda-hero"><div class="home-illustrated-copy"><h2>Encontros para viver juntos.</h2><p>Veja o que as comunidades estão organizando e encontre um evento que combine com você.</p><button class="btn btn-outline btn-small" data-action="event">${icon('plus')} Criar evento</button></div>
 <img src="./brand/HH-COMMUNITY-01.webp" alt="Um grupo se encontra em um parque." width="1448" height="1086" decoding="async"></section>
 ${filters}${alerts}
 ${eventFilter==='mine'?`<div class="filters" role="group" aria-label="Visualização dos meus eventos">${[['list','Lista'],['week','Semana']].map(([id,label])=>`<button id="event-agenda-${id}" class="filter ${state.eventAgendaView===id?'active':''}" data-action="event-agenda-view" data-value="${id}" aria-pressed="${state.eventAgendaView===id}">${label}</button>`).join('')}</div>`:''}
 <div class="card form-stack event-agenda-search">
 <label class="field">Buscar eventos<input type="search" class="input" id="event-search" maxlength="150" placeholder="Nome, local ou cidade da comunidade" value="${esc(state.eventSearch)}"></label>
 <div class="toggle-row event-agenda-actions">
 <button type="button" class="btn btn-outline btn-small" data-action="saved-event-searches">Minhas buscas</button>
 <button type="button" class="btn btn-outline btn-small event-mobile-filter-toggle" data-action="toggle-event-filters" aria-expanded="${state.eventFiltersOpen}" aria-controls="event-extra-filters">Filtros${filterCount?' ('+filterCount+')':''}</button>
 </div>
 <div id="event-extra-filters" class="form-stack event-extra-filters ${state.eventFiltersOpen?'is-open':''}">
 <div class="field-grid"><label class="field">Hobby<select class="select" id="event-hobby"><option value="">Todos os hobbies</option>${state.eventHobby&&!hobbies.includes(state.eventHobby)?`<option value="${esc(state.eventHobby)}" selected>${esc(state.eventHobby)}</option>`:''}${hobbies.map(hobby=>`<option value="${esc(hobby)}" ${state.eventHobby===hobby?'selected':''}>${esc(hobby)}</option>`).join('')}</select></label>
 <label class="field">Comunidade<select class="select" id="event-community"><option value="">Todas as comunidades</option>${state.eventCommunity&&!eventGroups.some(group=>group.id===state.eventCommunity)?`<option value="${esc(state.eventCommunity)}" selected>${esc(communities.get(state.eventCommunity)?.name||'Comunidade indisponível')}</option>`:''}${eventGroups.map(group=>`<option value="${esc(group.id)}" ${state.eventCommunity===group.id?'selected':''}>${esc(group.name)}</option>`).join('')}</select></label></div>
 <label class="field">Formato<select class="select" id="event-format-filter"><option value="">Todos os formatos</option>${eventFormatOptions(state.eventFormat)}</select></label>
 <label class="field">Cidade<select id="event-city-filter" class="select">
 <option value="">Todas as cidades</option><option value="mine" ${cityFilter==='mine'?'selected':''}>Minha cidade</option>
 ${cityFilter.startsWith('city:')&&!cityOptions.has(city)?`<option value="${esc(cityFilter)}" selected>${esc(city)}</option>`:''}
 ${sortedCities.map(([key,label])=>`<option value="city:${esc(key)}" ${cityFilter==='city:'+key?'selected':''}>${esc(label)}</option>`).join('')}
 </select></label>
 </div>
 <div class="toggle-row"><span class="mini muted">${events.length} ${events.length===1?'evento encontrado':'eventos encontrados'}</span>${filtering?'<button type="button" class="text-action" data-action="clear-event-filters">Limpar filtros</button>':''}</div>
 </div>
 ${eventFilter==='history'&&state.personalHistory.loading?'<p class="tip" role="status">Conferindo seus registros de presença…</p>':''}
 ${eventFilter==='history'&&state.personalHistory.error?'<p class="tip">Alguns check-ins não puderam ser carregados. <button class="text-action" data-action="refresh-event-history">Tentar novamente</button></p>':''}
 ${weekly?renderEventWeek(days,events):events.length?(eventFilter==='upcoming'?renderUpcomingEventsByDay(events,now):`<div class="grid-two">${events.map(event=>eventCard(event)).join('')}</div>`):eventFilter==='history'&&state.personalHistory.loading?'':emptyAgenda}
 <p class="tip" style="margin-top:18px">Dica de segurança: combine encontros públicos, avise alguém de confiança e evite divulgar endereços residenciais na rede.</p>`;
}
function unreadFollowedComments(postId){
 const watch=state.followedPostWatches.get(postId);
 if(!watch)return [];
 const directReads=new Set(state.notifications.filter(item=>item.postId===postId&&
   ['comment','comment-reply'].includes(item.type)&&state.notificationReads.has(item.id+':'+
     (typeof item.createdAt==='number'?item.createdAt:item.createdAt?.toMillis?.()))).map(item=>item.commentId));
 return watch.entries.filter(comment=>comment.userId!==me()&&!state.blockedIds.includes(comment.userId)&&
   !state.notificationReads.has(followedCommentReadKey(postId,comment.id))&&!directReads.has(comment.id));
}
function savedPostMatches(post,query,includeNote=false){
 if(!query)return true;
 if(!post)return false;
 const community=state.groups.find(group=>group.id===post.groupId);
 const text=norm(post.content),author=norm(authorName(post)),group=norm(community?.name);
 const note=includeNote?norm(state.savedNotes.get(post.id)):'';
 return query.split(' ').every(term=>text.includes(term)||author.includes(term)||group.includes(term)||note.includes(term));
}
function renderFollowedPosts(query){
 const posts=new Map(state.posts.map(post=>[post.id,post]));
 const entries=[...state.followedPosts].sort((a,b)=>(b[1]||0)-(a[1]||0)).map(([id])=>{
   const post=posts.get(id);
   return {id,post,unread:post?unreadFollowedComments(id).length:0};
 });
 const filter=state.followedPostsFilter;
 const filters=`<div class="filters" role="group" aria-label="Filtrar publicações acompanhadas">${[['all','Todas'],['unread','Com novidades']].map(([value,label])=>
   `<button class="filter ${filter===value?'active':''}" data-action="followed-posts-filter" data-value="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')}</div>`;
 if(!entries.length)return filters+empty('🔔','Você ainda não acompanha publicações','Use o menu de uma publicação para acompanhar novos comentários.','Explorar publicações','explore-posts');
 const visible=entries.filter(entry=>(filter!=='unread'||entry.unread>0)&&savedPostMatches(entry.post,query));
 if(!visible.length&&query)return filters+'<p class="tip" role="status">Nenhuma publicação encontrada com esta busca.</p>';
 if(!visible.length)return filters+'<p class="tip">Nenhuma publicação com comentários novos.</p>';
 return filters+`<div class="form-stack">${visible.map(({id,post,unread})=>{
   return `<article class="card form-stack" style="padding:16px">
   <div class="toggle-row" style="flex-wrap:wrap"><strong>${post?esc(authorName(post)):'Publicação indisponível'}</strong>
   ${unread?`<span class="pill">${unread} ${unread===1?'comentário novo':'comentários novos'}</span>`:''}</div>
   ${post?`<p class="post-copy" style="margin:0">${esc(short(post.content,220))}</p>`:''}
   <div class="toggle-row" style="flex-wrap:wrap">
   ${post?`<button class="btn btn-outline btn-small" data-action="open-followed-conversation" data-id="${esc(id)}">Abrir conversa</button>`:''}
   ${unread?`<button class="text-action" data-action="read-followed-comments" data-id="${esc(id)}">Marcar comentários como lidos</button>`:''}
   <button class="text-action" data-action="stop-followed-post" data-id="${esc(id)}" ${state.busy?'disabled':''}>Parar de acompanhar</button></div>
   </article>`;
 }).join('')}</div>`;
}
function renderSavedComments(query){
 const entries=[...state.savedComments].sort((a,b)=>(b[1].savedAt?.toMillis?.()||0)-(a[1].savedAt?.toMillis?.()||0));
 if(!entries.length)return '<p class="tip">Você ainda não salvou comentários. Use o menu ⋯ de um comentário para guardá-lo.</p>';
 const posts=new Map(state.posts.map(post=>[post.id,post])),groups=new Map(state.groups.map(group=>[group.id,group.name]));
 const visible=query?entries.filter(([key,{postId}])=>{
   const comment=state.savedCommentWatches.get(key)?.comment;
   if(!comment)return false;
   const fields=[comment.text,authorName(comment),groups.get(posts.get(postId)?.groupId)].map(norm);
   return query.split(' ').every(term=>fields.some(field=>field.includes(term)));
 }):entries;
 if(!visible.length)return [...state.savedCommentWatches.values()].some(watch=>watch.loading)
   ?'<p class="tip" role="status">Carregando comentários…</p>'
   :'<p class="tip" role="status">Nenhum comentário encontrado com esta busca.</p>';
 return `<div class="form-stack">${visible.map(([key,{postId}])=>{
   const watch=state.savedCommentWatches.get(key),comment=watch?.comment;
   return `<article class="card form-stack" style="padding:16px">
   ${comment?`<strong>${esc(authorName(comment))}</strong><p class="post-copy" style="margin:0">${esc(short(comment.text,240))}</p>`
   :`<p class="tip">${watch?.loading?'Carregando comentário…':'Comentário indisponível.'}</p>`}
   <div class="toggle-row" style="flex-wrap:wrap">
   ${comment&&state.posts.some(post=>post.id===postId)?`<button class="btn btn-outline btn-small" data-action="open-saved-comment" data-id="${esc(key)}">Abrir comentário</button>`:''}
   <button class="text-action" data-action="remove-saved-comment" data-id="${esc(key)}" ${state.busy?'disabled':''}>Remover dos salvos</button></div></article>`;
 }).join('')}</div>`;
}
function myPostDrafts(){
 const uid=me();
 if(!uid)return [];
 const prefix=postDraftPrefix(uid);
 try{
   const drafts=[];
   for(let index=0;index<localStorage.length;index++){
     const key=localStorage.key(index);
     if(!key?.startsWith(prefix))continue;
     const scope=key.slice(prefix.length),match=/^(intro|group):([^:]+)$/.exec(scope);
     if(scope!=='feed'&&!match)continue;
     let groupId='';
     try{groupId=match?decodeURIComponent(match[2]):'';}catch{continue;}
     const draft=readPostDraft(key);
     if(!draft)continue;
     const group=state.groups.find(item=>item.id===groupId);
     drafts.push({key,draft,groupId,introduction:match?.[1]==='intro',name:group?.name||(groupId?'Grupo indisponível':'Feed'),
       available:!groupId||Boolean(group?.members?.includes(uid))});
   }
   return drafts.sort((a,b)=>(b.draft.updatedAt||0)-(a.draft.updatedAt||0)||a.name.localeCompare(b.name,'pt-BR'));
 }catch{return [];}
}
function renderMyPostDrafts(){
 const drafts=myPostDrafts();
 return `<section class="form-stack" aria-label="Meus rascunhos">
 <p class="mini muted">Rascunhos guardados neste aparelho.</p>
 ${drafts.map(({key,draft,introduction,name,available})=>`<article class="card" style="padding:14px;overflow-wrap:anywhere">
 <strong>${esc(name)}</strong><p class="mini muted">${introduction?'Apresentação':'Publicação'}</p>
 <p class="post-copy">${esc(short(draft.content.trim()||'Rascunho com mídia',160))}</p>
 ${draft.updatedAt?`<p class="mini muted">Última edição: <time datetime="${new Date(draft.updatedAt).toISOString()}">${new Date(draft.updatedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</time></p>`:''}
 ${!available?'<p class="mini muted">Este grupo está indisponível para publicar.</p>':''}
 <div class="toggle-row" style="flex-wrap:wrap">${available?`<button type="button" class="btn btn-primary btn-small" data-action="resume-local-post-draft" data-id="${esc(key)}">Continuar</button>`:''}
 <button type="button" class="text-action" data-action="discard-local-post-draft" data-id="${esc(key)}">Descartar</button></div></article>`).join('')||'<p class="tip">Você ainda não tem rascunhos neste aparelho.</p>'}</section>`;
}
const savedViews=Object.freeze({saved:'Publicações',comments:'Comentários',events:'Eventos',drafts:'Rascunhos',following:'Acompanhando'});
function renderSavedEventList(){
 const events=state.events.filter(event=>state.savedEventDates.has(event.id))
   .sort((first,second)=>eventScheduleKey(first).localeCompare(eventScheduleKey(second)));
 return events.length?`<div class="grid-two">${events.map(event=>eventCard(event)).join('')}</div>`:
   !state.eventsLoaded?'<p class="tip" role="status">Carregando eventos…</p>':
   empty('🗓️','Nenhum evento salvo','Salve um encontro para voltar aos detalhes mais tarde.','Ver próximos eventos','upcoming-events');
}
function renderSaved() {
 const query=norm(state.savedSearch);
 const filters=`<div class="saved-views" role="group" aria-label="Tipo de item salvo">${Object.entries(savedViews).map(([view,label])=>
   `<button type="button" id="saved-view-${view}" class="filter ${state.savedView===view?'active':''}" data-action="saved-view" data-value="${view}" aria-pressed="${state.savedView===view}">${label}</button>`).join('')}</div>`;
 const search=`<div class="form-stack saved-search"><label class="field">${state.savedView==='comments'?'Buscar comentários':'Buscar publicações'}<input class="input" id="saved-search" type="search" placeholder="${state.savedView==='saved'?'Texto, autor, comunidade ou nota':'Texto, autor ou comunidade'}" value="${esc(state.savedSearch)}"></label>
 ${query?'<button class="text-action" data-action="clear-saved-search">Limpar busca</button>':''}</div>`;
 if(state.savedView==='drafts')return filters+renderMyPostDrafts();
 if(state.savedView==='events')return filters+renderSavedEventList();
 if(state.savedView==='following')return filters+search+renderFollowedPosts(query);
 if(state.savedView==='comments')return filters+search+renderSavedComments(query);
 const selected=state.selectedSavedCollection;
 const collection=state.savedCollections.find(item=>item.id===selected);
 const selection=state.savedSelection;
 const collectionIds=savedPostIdsForCollection(collection?.id);
 const savedIds=savedPostIdsForCollection();
 const savedGroupIds=new Set(state.posts.filter(post=>savedIds.has(post.id)&&post.groupId).map(post=>post.groupId));
 const savedGroups=new Map(state.groups.filter(group=>savedGroupIds.has(group.id)).map(group=>[group.id,group.name]));
 const groupId=savedGroups.has(state.savedGroup)?state.savedGroup:'';
 const groupFilter=savedGroups.size?`<label class="field">Por grupo<select class="select" id="saved-group-filter">
 <option value="">Todos os grupos</option>${searchOptions(savedGroups,groupId)}</select></label>`:'';
 const collections=`<section class="card saved-collections" aria-label="Coleções"><label class="field">Coleção ativa<select class="select" id="saved-collection-filter">
 <option value="">Todos os salvos</option>${state.savedCollections.map(item=>`<option value="${esc(item.id)}" ${item.id===selected?'selected':''}>${esc(item.name)}</option>`).join('')}
 </select></label><div class="saved-collection-actions"><button class="btn btn-outline btn-small" data-action="create-saved-collection">Nova coleção</button>
 ${collection?`<button class="text-action" data-action="rename-saved-collection" data-id="${esc(collection.id)}">Renomear</button>
 <button class="text-action" data-action="delete-saved-collection" data-id="${esc(collection.id)}">Excluir coleção</button>`:''}
 ${collectionIds.size&&!selection?`<button class="text-action" data-action="export-saved-posts">${collection?'Exportar coleção e notas':'Exportar salvos e notas'}</button>`:''}</div></section>`;
 const posts=state.posts.filter(post=>collectionIds.has(post.id)&&(!groupId||post.groupId===groupId)
   &&(!state.savedReadingOnly||!state.readSavedPosts.has(post.id)));
 const results=posts.filter(post=>savedPostMatches(post,query,true)).sort((a,b)=>{
   const first=state.savedPostDates.get(a.id),second=state.savedPostDates.get(b.id);
   if(!Number.isFinite(first))return Number.isFinite(second)?1:0;
   if(!Number.isFinite(second))return -1;
   return state.savedPostOrder==='oldest'?first-second:second-first;
 });
 const ordering=`<label class="field">Ordenar por data em que salvou<select class="select" id="saved-post-order">
 <option value="recent" ${state.savedPostOrder==='recent'?'selected':''}>Salvas recentemente</option>
 <option value="oldest" ${state.savedPostOrder==='oldest'?'selected':''}>Salvas há mais tempo</option></select></label>`;
 const unreadSelected=selection?unreadSavedSelection(selection).length:0;
 const selectionControls=selection?`<div class="toggle-row" style="flex-wrap:wrap;margin-bottom:16px">
 <span role="status">${selection.size} ${selection.size===1?'selecionada':'selecionadas'}</span>
 <button class="btn btn-primary btn-small" data-action="choose-bulk-collection" ${!selection.size||state.busy?'disabled':''}>Adicionar à coleção</button>
 <button type="button" class="btn btn-outline btn-small" data-action="mark-selected-saved-read" ${!unreadSelected||state.busy?'disabled':''}>Marcar selecionadas como lidas (${unreadSelected})</button>
 ${collection?`<button class="btn btn-outline btn-small" data-action="remove-selected-from-collection" data-id="${esc(collection.id)}" ${!selection.size||state.busy?'disabled':''}>Retirar desta coleção</button>`:''}</div>`:'';
 const readingFilter=savedIds.size?`<div class="filters" style="margin-top:12px"><button type="button" class="filter ${state.savedReadingOnly?'active':''}" data-action="toggle-saved-reading-filter" aria-pressed="${state.savedReadingOnly}">Para ler</button></div>`:'';
 return filters+collections+search+`<div class="saved-post-filters">${groupFilter}${savedIds.size?ordering:''}</div>`+readingFilter+`<div class="section-head saved-results-heading"><h2>${collection?esc(collection.name):'Publicações salvas'}</h2><div class="toggle-row" style="flex-wrap:wrap"><span class="pill">${posts.length} ${posts.length===1?'salva':'salvas'}</span>
 ${posts.length||selection?`<button class="text-action" data-action="toggle-saved-selection" ${state.busy?'disabled':''}>${selection?'Cancelar seleção':'Selecionar'}</button>`:''}</div></div>${selectionControls}
 ${results.length?results.map(post=>renderSavedPostCard(post,selection)).join(''):query?'<p class="tip" role="status">Nenhuma publicação encontrada com esta busca.</p>':state.savedReadingOnly?'<p class="tip" role="status">Nenhuma publicação para ler com os filtros atuais.</p>':groupId?'<p class="tip" role="status">Nenhuma publicação salva deste grupo nesta lista.</p>':collection?'<p class="tip">Esta coleção ainda está vazia. Em Todos os salvos, abra os três pontinhos de uma publicação para adicioná-la.</p>':empty('🔖','Sua coleção começa aqui','Salve publicações que inspiram seus hobbies. Elas aparecem neste espaço.','Explorar publicações','explore-posts')}`;
}
function renderSavedPostCard(post,selection){
 const id=esc(post.id),note=state.savedNotes.get(post.id);
 const group=state.groups.find(item=>item.id===post.groupId);
 const read=state.readSavedPosts.has(post.id);
 const media=[(post.photoUrl||post.photoAsset)?'Foto':'',(post.videoUrl||post.videoAsset)?'Vídeo':''].filter(Boolean).join(' e ');
 const preview=short(post.content?.trim()||media||'Publicação salva',220);
 const selected=Boolean(selection?.has(post.id));
 return `<article class="card saved-post-card">
 <button type="button" class="saved-post-open" data-action="${selection?'select-saved-post':'comments'}" data-id="${id}" ${selection?`aria-pressed="${selected}" ${state.busy?'disabled':''}`:''}>
 <span class="saved-post-meta"><strong>${esc(authorName(post))}</strong>${group?`<small>${esc(group.name)}</small>`:''}</span>
 <span class="saved-post-preview">${esc(preview)}</span>
 <span class="saved-post-link">${selection?(selected?'Selecionada ✓':'Selecionar publicação'):'Abrir publicação'} ${selection?'':icon('arrow')}</span></button>
 ${selection?'':`<button type="button" class="circle-btn saved-post-options" data-action="saved-post-options" data-id="${id}" aria-haspopup="dialog" aria-label="Opções da publicação salva">⋯</button>
 ${note?`<aside class="saved-private-note"><strong>Nota privada</strong><p>${esc(note)}</p></aside>`:''}`}
 ${read?'<span class="pill saved-post-read">Lida</span>':''}</article>`;
}
function savedPostIdsForCollection(collectionId){
 return new Set(state.savedIds.filter(id=>!collectionId||state.savedMemberships.get(id)?.includes(collectionId)));
}
function savedPostsExport(collection){
 const ids=savedPostIdsForCollection(collection?.id);
 const posts=new Map(state.posts.map(post=>[post.id,post]));
 const orderedIds=[...state.posts.filter(post=>ids.has(post.id)).map(post=>post.id),
   ...[...ids].filter(id=>!posts.has(id))];
 const lines=[collection?collection.name:'Todos os salvos','HobbyHub · Exportação de salvos e notas'];
 for(const id of orderedIds){
   const post=posts.get(id),note=state.savedNotes.get(id);
   lines.push('',`Publicação: ${contentLink('post',id)}`,`Autor: ${post?authorName(post):'Publicação indisponível'}`);
   if(note)lines.push('Nota privada:',note);
 }
 return lines.join('\n')+'\n';
}
function renderSavedPostActions(post){
 const note=state.savedNotes.get(post.id),id=esc(post.id);
 const read=state.readSavedPosts.has(post.id);
 const liked=post.likes?.includes(me());
 return `<button class="btn btn-outline" data-action="manage-saved-collections" data-id="${id}">Organizar em coleções</button>
 <button class="btn btn-outline" data-action="edit-saved-note" data-id="${id}">${note?'Editar nota privada':'Adicionar nota privada'}</button>
 <button class="btn btn-outline" data-action="toggle-saved-reading-status" data-id="${id}" ${state.busy?'disabled':''}>${read?'Marcar para ler':'Marcar como lida'}</button>
 <button class="btn btn-outline" data-action="share-post" data-id="${id}">Compartilhar publicação</button>
 <button class="btn btn-outline" data-action="like" data-id="${id}" ${state.busy?'disabled':''}>${liked?'Descurtir':'Curtir'}</button>
 ${post.userId!==me()?`<button class="btn btn-outline" data-action="report-post" data-id="${id}">Denunciar publicação</button>`:''}
 <button class="btn btn-outline" data-action="save" data-id="${id}" ${state.busy?'disabled':''}>Remover dos salvos</button>`;
}
function unreadSavedSelection(selection){
 return [...selection].filter(id=>state.savedIds.includes(id)&&!state.readSavedPosts.has(id));
}
async function markSelectedSavedRead(){
 await attempt(async()=>{
   const uid=me(),selection=state.savedSelection;
   if(!uid||!selection?.size||state.tab!=='saved'||state.savedView!=='saved')return;
   const ids=unreadSavedSelection(selection);
   if(!ids.length)return;
   for(let offset=0;offset<ids.length;offset+=450){
     if(me()!==uid||state.savedSelection!==selection)return;
     const chunk=ids.slice(offset,offset+450),batch=firebase.writeBatch(db);
     for(const id of chunk)batch.update(ref('members',uid,'saved',id),{read:true});
     await batch.commit();
     for(const id of chunk)selection.delete(id);
   }
   if(me()!==uid||state.savedSelection!==selection)return;
   state.savedSelection=null;
   showToast(ids.length===1?'Publicação marcada como lida.':'Publicações marcadas como lidas.');
 });
}
async function updateSavedSelection(collectionId,remove){
 await attempt(async()=>{
   const uid=me(),selection=state.savedSelection;
   if(!uid||!selection?.size||state.tab!=='saved'||state.savedView!=='saved'||
      !state.savedCollections.some(item=>item.id===collectionId))return;
   if(remove?state.selectedSavedCollection!==collectionId||state.modal:state.modal!=='bulk-saved-collection')return;
   const ids=[...selection].filter(id=>state.savedIds.includes(id));
   const change=remove?firebase.arrayRemove(collectionId):firebase.arrayUnion(collectionId);
   for(let offset=0;offset<ids.length;offset+=450){
     if(me()!==uid||state.savedSelection!==selection)return;
     const chunk=ids.slice(offset,offset+450),batch=firebase.writeBatch(db);
     for(const id of chunk)batch.update(ref('members',uid,'saved',id),{collectionIds:change});
     await batch.commit();
     for(const id of chunk)selection.delete(id);
   }
   if(me()!==uid||state.savedSelection!==selection)return;
   state.savedSelection=null;
   if(state.modal==='bulk-saved-collection')closeModal();
   showToast(remove?'Publicações retiradas da coleção.':'Publicações adicionadas à coleção.');
 });
}
function mediaUrl(value) {
 try {
   const url=new URL(value);
   return url.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=1500?url.href:'';
 } catch {return '';}
}
const sharedMediaFieldsLimits={photoUrl:1500,videoUrl:1500,photoDescription:300,videoDescription:800,captionsUrl:1500};
const maxCaptionBytes=256*1024;
const pendingCaptionTracks=new WeakMap();

const uploadedMediaLimits={image:5*1024*1024,video:30*1024*1024};
const galleryTypes={image:/^image\/(jpeg|png|webp)$/,video:/^video\/(mp4|webm|quicktime)$/};
const galleryTypesByExtension={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',
 mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'};
const mediaIdentifier=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function galleryPilotAllowed(){
 return GALLERY_WEB&&Boolean(galleryPilotUid&&galleryPilotUid===me());
}
async function refreshGalleryPilot(uid){
 if(!GALLERY_WEB||!auth.currentUser||auth.currentUser.uid!==uid||!auth.currentUser.emailVerified)return;
 const user=auth.currentUser;
 try{
   const response=await fetch(galleryPilotOrigin+'/',{cache:'no-store',headers:await mediaRequestHeaders(user)});
   const permissions=response.ok?await response.json():null;
   if(permissions?.enabled===true&&(permissions.open===true||GALLERY_WEB_PILOT)&&auth.currentUser===user&&me()===uid){
     galleryPilotUid=uid;
     void retryInterruptedGalleryUploads();
     render();
   }
 }catch{ /* Os formulários existentes continuam disponíveis. */ }
}
function galleryEndpoint(path){
 const [,owner,scope,...parts]=path.split('/');
 return galleryPilotOrigin+'/'+scope+'/'+owner+'/'+(scope==='profile'?owner+'/':'')+parts.join('/');
}
async function galleryRequest(path,options={}){
 const headers=await mediaRequestHeaders(auth.currentUser,options.headers);
 return fetch(galleryEndpoint(path),{...options,cache:'no-store',headers});
}

function selectedMediaFile(data,name,kind){
 const file=data[name];
 if(!galleryPilotAllowed()||!file||typeof file==='string'||!file.name)return null;
 const extension=file.name.split('.').pop().toLowerCase();
 const type=file.type&&file.type!=='application/octet-stream'?file.type:galleryTypesByExtension[extension];
 if(!galleryTypes[kind].test(type)||!file.size||file.size>uploadedMediaLimits[kind]){
   throw new Error('Escolha um arquivo compatível de até '+uploadedMediaLimits[kind]/1024/1024+' MB.');
 }
 return {file,type};
}
async function uploadGalleryMedia(path,{file,type}){
 // Read the selected file before passing it to fetch. Mobile gallery providers can supply temporary files.
 let bytes;
 try{bytes=await file.arrayBuffer();}
 catch{throw new Error('Não foi possível ler o arquivo escolhido. Salve uma cópia no celular e selecione-a novamente.');}
 if(bytes.byteLength!==file.size)throw new Error('O arquivo mudou após a seleção. Escolha-o novamente.');
 const body=new Blob([bytes],{type});
 let response;
 try{
   response=await galleryRequest(path,{method:'POST',body,headers:{'content-type':type}});
 }catch(error){
   rememberInterruptedGalleryUpload(path);
   if(error?.name==='TypeError'){
     throw new Error('O envio foi interrompido. Confira sua conexão e tente enviar o arquivo novamente.');
   }
   throw error;
 }
 if(response.status>=500)rememberInterruptedGalleryUpload(path);
 if(!response.ok)throw new Error((await response.json()).message||'Não foi possível guardar o arquivo.');
}
const interruptedGalleryPrefix='hobbyhub-gallery-interrupted:';
let interruptedGalleryTimer;
function scheduleInterruptedGalleryCleanup(delay){
 clearTimeout(interruptedGalleryTimer);
 interruptedGalleryTimer=setTimeout(()=>void retryInterruptedGalleryUploads(),delay);
}
function rememberInterruptedGalleryUpload(path){
 // The failed upload never reaches the profile or post write. Give the upload request time to finish.
 const delay=120_000;
 try{localStorage.setItem(interruptedGalleryPrefix+path,String(Date.now()+delay));}catch{return;}
 void retryInterruptedGalleryUploads();
}
async function retryInterruptedGalleryUploads(){
 if(!galleryPilotAllowed())return;
 const uid=me(),prefix=interruptedGalleryPrefix+'gallery/'+uid+'/';
 const pending=[];
 try{
   for(let index=0;index<localStorage.length;index++){
     const key=localStorage.key(index);
     if(key?.startsWith(prefix))pending.push([key,Number(localStorage.getItem(key))]);
   }
 }catch{return;}
 let nextRetry=Infinity;
 for(const [key,retryAt] of pending){
   if(!galleryPilotAllowed()||me()!==uid)return;
   if(retryAt>Date.now()){
     nextRetry=Math.min(nextRetry,retryAt);
     continue;
   }
   try{
     const response=await galleryRequest(key.slice(interruptedGalleryPrefix.length),{method:'DELETE'});
     if(response.ok||response.status===409)localStorage.removeItem(key);
   }catch{ /* Retry when the pilot opens again or the connection returns. */ }
 }
 if(Number.isFinite(nextRetry))scheduleInterruptedGalleryCleanup(Math.max(0,nextRetry-Date.now()));
}
function galleryBase(owner,postId){
 return 'gallery/'+owner+'/'+(postId?'posts/'+postId:'profile');
}
function mediaPlayback(path,kind,label){
 return `<div data-uploaded-panel><button type="button" class="btn btn-outline btn-small"
 data-action="load-uploaded-media" data-path="${esc(path)}" data-kind="${esc(kind)}" data-label="${esc(label)}">${esc(label)}</button>
 <p class="mini muted" role="status" data-uploaded-status></p></div>`;
}
function uploadedMediaElement(blob,kind,label){
 const element=document.createElement({image:'img',video:'video',audio:'audio'}[kind]);
 const url=URL.createObjectURL(blob);
 privateMediaUrls.add(url);
 element.src=url;
 if(kind==='image')element.alt=label;
 else {element.controls=true;element.setAttribute('aria-label',label);}
 if(kind==='video')element.playsInline=true;
 return element;
}

async function loadGalleryMedia(button){
 const uid=me(),kind=button.dataset.kind,panel=button.closest('[data-uploaded-panel]');
 if(!galleryPilotAllowed()||!panel||!Object.hasOwn(uploadedMediaLimits,kind))return;
 const status=panel.querySelector('[data-uploaded-status]');
 button.disabled=true;
 status.textContent='Carregando arquivo…';
 try{
   const response=await galleryRequest(button.dataset.path);
   if(!response.ok)throw new Error('Mídia indisponível.');
   const blob=await response.blob();
   if(me()!==uid||!button.isConnected)return;
   panel.replaceChildren(uploadedMediaElement(blob,kind,button.dataset.label));
 }catch{
   if(button.isConnected){button.disabled=false;status.textContent='Não foi possível carregar o arquivo.';}
 }
}
const galleryAssetKinds=[['image','photoAsset'],['video','videoAsset']];
async function discardUnlinkedGalleryMedia(base, removed, kept={}){
 if(!galleryPilotAllowed())return;
 const paths=galleryAssetKinds.flatMap(([kind,field])=>{
   const asset=removed[field];
   return mediaIdentifier.test(asset||'')&&asset!==kept[field]?[base+'/'+kind+'/'+asset]:[];
 });
 await Promise.allSettled(paths.map(path=>galleryRequest(path,{method:'DELETE'})));
}
async function writeGalleryMedia(base,previous,media,write,update=false){
 try{
   await write();
 }catch(error){
   if(['permission-denied','invalid-argument'].includes(error.code)){
     await discardUnlinkedGalleryMedia(base,media,previous);
   }
   throw error;
 }
 if(update)await discardUnlinkedGalleryMedia(base,previous,{...previous,...media});
}
async function readGalleryMedia(data,value,previous,base){
 const photo=selectedMediaFile(data,'photoFile','image'),video=selectedMediaFile(data,'videoFile','video');
 const fields=readSharedMediaFields(value,{
   photo:photo||(!data.removePhotoAsset&&previous.photoAsset),
   video:video||(!data.removeVideoAsset&&previous.videoAsset)
 });
 try{
   for(const [kind,field,file,remove] of [['image','photoAsset',photo,data.removePhotoAsset],['video','videoAsset',video,data.removeVideoAsset]]){
     fields[field]=remove?'':previous[field]||'';
     if(file){
       const id=crypto.randomUUID();
       await uploadGalleryMedia(base+'/'+kind+'/'+id,file);
       fields[field]=id;
       fields[kind==='image'?'photoUrl':'videoUrl']='';
     }
   }
 }catch(error){
   await discardUnlinkedGalleryMedia(base,fields,previous);
   throw error;
 }
 return fields;
}


function renderSharedMedia(entry,context,preview=false){
 const photo=mediaUrl(entry.photoUrl),video=mediaUrl(entry.videoUrl);
 const captions=mediaUrl(entry.captionsUrl);
 const owner=entry.userId||entry.uid;
 const base=galleryPilotAllowed()&&owner?galleryBase(owner,entry.userId?entry.id:null):'';
 const photoFile=base&&mediaIdentifier.test(entry.photoAsset||'');
 const videoFile=base&&mediaIdentifier.test(entry.videoAsset||'');
 if(!photo&&!video&&!photoFile&&!videoFile)return '';
 const reportMedia=kind=>!preview&&me()&&owner&&owner!==me()
   ? reportButton(entry.userId?'post':'profile',entry.userId?entry.id:owner,mediaReportLabels[kind],kind):'';
 const photoDescription=(typeof entry.photoDescription==='string'&&entry.photoDescription.trim())||'Foto compartilhada '+context;
 return `<div class="profile-media">${photoFile?mediaPlayback(base+'/image/'+entry.photoAsset,'image',photoDescription):photo?`<img src="${esc(photo)}" alt="${esc(photoDescription)}" loading="${preview?'eager':'lazy'}" referrerpolicy="no-referrer" data-shared-media><p class="tip" data-media-error role="status" hidden></p>`:''}
 ${photo||photoFile?reportMedia('photo'):''}
 ${photo&&preview&&entry.photoDescription?`<p class="post-copy">Descrição da foto: ${esc(photoDescription)}</p>`:''}
 ${video||videoFile?`<div role="group" aria-label="Vídeo compartilhado ${context}" data-video-panel>
 ${videoFile?mediaPlayback(base+'/video/'+entry.videoAsset,'video','Reproduzir vídeo enviado'):`<video src="${esc(video)}" controls playsinline preload="${preview?'metadata':'none'}" aria-label="Reproduzir vídeo" data-shared-media></video><p class="tip" data-media-error role="status" hidden></p>`}
 ${entry.videoDescription?`<p class="post-copy">Resumo do vídeo: ${esc(entry.videoDescription)}</p>`:''}
 ${captions?`<button class="btn btn-outline btn-small" type="button" data-action="load-video-captions" data-url="${esc(captions)}">${preview?'Testar legendas':'Ativar legendas'}</button><p class="mini muted" data-caption-status role="status"></p>
 <button class="btn btn-outline btn-small" type="button" data-action="toggle-video-transcript" data-url="${esc(captions)}" aria-expanded="false">Ler transcrição</button>
 <p class="mini muted" data-transcript-status role="status"></p><div data-video-transcript hidden></div>`:''}
 ${video&&!videoFile?`<a href="${esc(video)}" target="_blank" rel="noopener noreferrer">Abrir vídeo</a>`:''}
 ${reportMedia('video')}</div>`:''}</div>`;
}
function renderProfileMedia(profile){
 return renderSharedMedia(profile,'no perfil');
}
function sharedMediaFields(entry={},includeGallery=true){
 return `${includeGallery&&galleryPilotAllowed()?`<label class="field">Foto da galeria<input class="input" type="file" name="photoFile" accept="image/jpeg,image/png,image/webp"></label>
 <label class="field">Vídeo da galeria<input class="input" type="file" name="videoFile" accept="video/mp4,video/webm,video/quicktime"></label>
 ${entry.photoAsset?'<label><input type="checkbox" name="removePhotoAsset"> Remover foto enviada</label>':''}
 ${entry.videoAsset?'<label><input type="checkbox" name="removeVideoAsset"> Remover vídeo enviado</label>':''}`:''}
 <label class="field">Link HTTPS da foto (opcional)<input class="input" type="url" name="photoUrl" maxlength="1500" value="${esc(entry.photoUrl||'')}" placeholder="https://…/foto.jpg"></label>
 <label class="field">Descrição da foto (opcional)<input class="input" name="photoDescription" maxlength="${sharedMediaFieldsLimits.photoDescription}" value="${esc(entry.photoDescription||'')}" placeholder="Descreva o que aparece para quem usa leitor de tela"></label>
 <label class="field">Link HTTPS do vídeo (opcional)<input class="input" type="url" name="videoUrl" maxlength="1500" value="${esc(entry.videoUrl||'')}" placeholder="https://…/video.mp4"></label>
 <label class="field">Resumo do vídeo (opcional)<textarea class="textarea" name="videoDescription" rows="2" maxlength="${sharedMediaFieldsLimits.videoDescription}" placeholder="Resuma o que aparece ou é dito">${esc(entry.videoDescription||'')}</textarea></label>
 <label class="field">Link das legendas do vídeo (opcional)<input class="input" type="url" name="captionsUrl" maxlength="${sharedMediaFieldsLimits.captionsUrl}" value="${esc(entry.captionsUrl||'')}" placeholder="https://…/legendas.vtt"><small class="muted">Use um link HTTPS direto para um arquivo .vtt que permita acesso pelo HobbyHub. Confira em Testar legendas na prévia.</small></label>
 <div><button class="btn btn-outline btn-small" type="button" data-action="preview-shared-media">${includeGallery?'Prévia de fotos e vídeos':'Prévia dos links'}</button>
 <p class="mini muted" data-media-preview-status role="status"></p><div data-media-preview></div></div>`;
}
const postGalleryFields=Object.freeze({
 photoFile:{kind:'image',label:'foto',previewLabel:'Prévia da foto',accept:'image/jpeg,image/png,image/webp'},
 videoFile:{kind:'video',label:'vídeo',previewLabel:'Prévia do vídeo',accept:'video/mp4,video/webm,video/quicktime'}
});
function renderPostGalleryFields(){
 if(!galleryPilotAllowed())return '';
 return `<section class="post-composer-gallery" aria-label="Fotos e vídeos">${Object.entries(postGalleryFields).map(([name,{label,accept}])=>{
   const file=postComposer?.files[name];
   return `<div class="card post-gallery-item"><div class="post-gallery-actions">
   <input type="file" name="${name}" accept="${accept}" hidden>
   <button type="button" class="btn btn-soft btn-small" data-action="choose-post-file" data-id="${name}" ${state.busy?'disabled':''}>${file?'Trocar':'Escolher'} ${label}</button>
   ${file?`<button type="button" class="btn btn-ghost btn-small" data-action="remove-post-file" data-id="${name}" ${state.busy?'disabled':''}>Remover ${label}</button>`:''}
   </div>${file?`<p class="mini muted post-gallery-name">${esc(file.name)}</p><div class="post-gallery-preview" data-post-file-preview="${name}"></div>`:''}</div>`;
 }).join('')}</section>`;
}
function previewSharedMedia(form){
 const status=form.querySelector('[data-media-preview-status]');
 const preview=form.querySelector('[data-media-preview]');
 for(const element of preview.querySelectorAll?.('[src^="blob:"]')||[]){
   URL.revokeObjectURL(element.src);
   privateMediaUrls.delete(element.src);
 }
 preview.replaceChildren();
 try {
   const isPost=form.id==='post-form';
   const files=isPost?postComposer?.files||{}:{photoFile:form.elements.photoFile?.files?.[0],videoFile:form.elements.videoFile?.files?.[0]};
   const photo=selectedMediaFile(files,'photoFile','image'),video=selectedMediaFile(files,'videoFile','video');
   const media=readSharedMediaFields(name=>form.elements[name]?.value.trim()||'',{photo,video});
   if(isPost&&photo)media.photoUrl='';
   if(isPost&&video)media.videoUrl='';
   if(isPost&&(photo||video)&&!media.photoUrl&&!media.videoUrl){
     status.textContent='A prévia dos arquivos escolhidos aparece acima.';
     return;
   }
   if(!media.photoUrl&&!media.videoUrl&&!photo&&!video){
     status.textContent=galleryPilotAllowed()?'Escolha uma foto ou um vídeo, ou adicione um link.':'Adicione o link de uma foto ou de um vídeo para ver a prévia.';
     return;
   }
   status.textContent='Prévia da mídia';
   preview.innerHTML=renderSharedMedia(media,'na prévia',true);
   if(!isPost&&photo)preview.append(uploadedMediaElement(photo.file,'image',media.photoDescription||'Prévia da foto'));
   if(!isPost&&video)preview.append(uploadedMediaElement(video.file,'video','Prévia do vídeo'));
 } catch(error) {
   status.textContent=error.message;
 }
}
function readSharedMediaFields(value,assets={}){
 const photoUrl=mediaUrl(value('photoUrl')),videoUrl=mediaUrl(value('videoUrl'));
 if((value('photoUrl')&&!photoUrl)||(value('videoUrl')&&!videoUrl))throw new Error('Use um link HTTPS válido para a foto ou o vídeo.');
 const photoDescription=photoUrl||assets.photo?value('photoDescription'):'',videoDescription=videoUrl||assets.video?value('videoDescription'):'';
 const captionsUrl=videoUrl||assets.video?mediaUrl(value('captionsUrl')):'';
 if((videoUrl||assets.video)&&value('captionsUrl')&&!captionsUrl)throw new Error('Use um link HTTPS válido para as legendas do vídeo.');
 if(photoDescription.length>sharedMediaFieldsLimits.photoDescription||videoDescription.length>sharedMediaFieldsLimits.videoDescription)throw new Error('A descrição da foto aceita até 300 caracteres e o resumo do vídeo até 800.');
 return {photoUrl,videoUrl,photoDescription,videoDescription,captionsUrl};
}
async function readVideoCaptions(url){
 const response=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
 if(!response.ok||!response.body)throw new Error('Erro ao buscar legendas.');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let text='',size=0;
 try{
   while(true){
     const {done,value}=await reader.read();
     if(done)break;
     size+=value.byteLength;
     if(size>maxCaptionBytes)throw new Error('Arquivo de legendas muito grande.');
     text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
 } finally {
   void reader.cancel().catch(()=>{});
 }
 if(!/^WEBVTT(?:[ \t][^\r\n]*)?(?:\r\n|[\r\n])/.test(text))throw new Error('Arquivo de legendas inválido.');
 return text;
}
async function attachCaptionTrack(video,url){
 let track,source;
 try{
   const captions=await readVideoCaptions(url);
   if(!video.isConnected)throw new Error('Player fechado.');
   source=URL.createObjectURL(new Blob([captions],{type:'text/vtt'}));
   track=document.createElement('track');
   track.kind='captions';
   track.label='Legendas';
   track.src=source;
   await new Promise((resolve,reject)=>{
     const timeout=setTimeout(reject,5000);
     track.addEventListener('load',()=>{clearTimeout(timeout);resolve();},{once:true});
     track.addEventListener('error',()=>{clearTimeout(timeout);reject();},{once:true});
     video.append(track);
     track.track.mode='hidden';
   });
   if(!track.track.cues?.length)throw new Error('Nenhuma legenda encontrada.');
   return track.track;
 } catch(error) {
   track?.remove();
   throw error;
 } finally {
   if(source)URL.revokeObjectURL(source);
 }
}
async function videoCaptionTrack(video,url){
 const pending=pendingCaptionTracks.get(video);
 if(pending)return pending;
 const loaded=video.querySelector('track')?.track;
 if(loaded){
   if(loaded.mode==='disabled')loaded.mode='hidden';
   return loaded;
 }
 const request=attachCaptionTrack(video,url);
 pendingCaptionTracks.set(video,request);
 try{return await request;}
 finally{pendingCaptionTracks.delete(video);}
}
async function loadVideoCaptions(button){
 const panel=button.parentElement,status=panel.querySelector('[data-caption-status]');
 const video=panel.querySelector('video');
 if(!video||video.error){
   status.textContent='Use um link de vídeo que carregue para testar as legendas.';
   return;
 }
 button.disabled=true;
 status.textContent='Carregando legendas…';
 try{
   const track=await videoCaptionTrack(video,button.dataset.url);
   track.mode='showing';
   status.textContent='Legendas ativadas. Use os controles do vídeo para desativá-las.';
 } catch {
   status.textContent='As legendas não carregaram. Confira se o link dá acesso direto a um arquivo .vtt de até 256 KB.';
 } finally {
   button.disabled=false;
 }
}
function transcriptTime(time){
 const seconds=Math.floor(time);
 const minutes=Math.floor(seconds/60);
 const tail=[minutes%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
 return minutes>=60?Math.floor(minutes/60)+':'+tail:tail;
}
function renderVideoTranscript(cues,canSeek){
 const lines=Array.from(cues||[],cue=>{
   const text=cue.getCueAsHTML().textContent.trim();
   if(!text||!Number.isFinite(cue.startTime)||cue.startTime<0)return '';
   const timestamp=transcriptTime(cue.startTime);
   const marker=canSeek
     ?`<button class="text-action" type="button" data-action="seek-video-transcript" data-time="${cue.startTime}" aria-label="Ir para ${timestamp} no vídeo">${timestamp}</button>`
     :`<span class="muted">${timestamp}</span>`;
   return `<li>${marker} <span class="post-copy">${esc(text)}</span></li>`;
 }).filter(Boolean);
 return lines.length?`<ol aria-label="Transcrição do vídeo">${lines.join('')}</ol>`:'';
}
async function toggleVideoTranscript(button){
 const panel=button.parentElement,transcript=panel.querySelector('[data-video-transcript]');
 const status=panel.querySelector('[data-transcript-status]'),video=panel.querySelector('video');
 if(!transcript.hidden){
   transcript.hidden=true;
   button.textContent='Ler transcrição';
   button.setAttribute('aria-expanded','false');
   status.textContent='';
   return;
 }
 button.disabled=true;
 status.textContent='Carregando a transcrição…';
 try{
   const track=await videoCaptionTrack(video,button.dataset.url);
   const html=renderVideoTranscript(track.cues,!video.error);
   if(!html)throw new Error('Nenhum trecho de texto encontrado.');
   transcript.innerHTML=html;
   transcript.hidden=false;
   button.textContent='Ocultar transcrição';
   button.setAttribute('aria-expanded','true');
   status.textContent='Transcrição disponível.';
 } catch {
   status.textContent='A transcrição não carregou. Confira o link do arquivo de legendas.';
 } finally {
   button.disabled=false;
 }
}
function seekVideoTranscript(button){
 const panel=button.closest('[data-video-panel]');
 const video=panel.querySelector('video'),time=Number(button.dataset.time);
 if(!video||video.error||!Number.isFinite(time)||time<0){
   panel.querySelector('[data-transcript-status]').textContent='O vídeo está indisponível para ir a este trecho.';
   return;
 }
 video.currentTime=time;
 video.focus();
}
function blockButton(uid) {
 if(!uid||uid===me())return '';
 const blocked=state.blockedIds.includes(uid);
 return `<button class="btn btn-outline btn-small" data-action="${blocked?'unblock-member':'block-member'}" data-id="${esc(uid)}" ${state.updatingBlock?'disabled':''}>${blocked?'Desbloquear':'Bloquear'}</button>`;
}
const mediaReportLabels=Object.freeze({photo:'foto',video:'vídeo',audio:'áudio'});
function reportButton(type, id, label, media='') {
 return `<button type="button" class="text-action" data-action="report-content" data-type="${type}" data-id="${esc(id)}" ${media?`data-media="${media}"`:''} aria-label="Denunciar ${label}">Denunciar${media?' '+label:''}</button>`;
}
function renderTestimonials(entries, owner=false) {
 if(!entries.length)return '<p class="tip">Ainda não há depoimentos.</p>';
 return `<div class="comment-list">${[...entries].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).map(entry=>`
  <div class="comment"><div class="comment-body"><strong>${esc(member(entry.id)?.name||'Pessoa do HobbyHub')}</strong>
  <p>${esc(entry.text)}</p>
  ${entry.id===me()?'':reportButton('testimonial',entry.id,'depoimento')}
  ${owner?`<small>${entry.approved?'Visível no perfil':'Aguardando sua aprovação'}</small>
    <div class="toggle-row"><button class="text-action" data-action="testimonial-visibility" data-id="${esc(entry.id)}">${entry.approved?'Ocultar':'Aprovar'}</button>
    <button class="text-action" data-action="testimonial-remove" data-id="${esc(entry.id)}">Remover</button></div>`:''}
  </div></div>`).join('')}</div>`;
}
const profileViews={posts:'Publicações',media:'Fotos e vídeos',testimonials:'Depoimentos'};
function profileNavigation(view,scope){
 return `<div class="profile-views" role="group" aria-label="Conteúdo do perfil">
 ${Object.entries(profileViews).map(([key,label])=>`<button type="button" class="filter" data-action="profile-view" data-scope="${scope}" data-value="${key}" aria-pressed="${view===key}" aria-controls="${scope}-profile-content">${label}</button>`).join('')}
 </div>`;
}
function profileInterests(person,viewer){
 const hobbies=(person.hobbies||[]).filter(hobby=>typeof hobby==='string'&&norm(hobby));
 const own=new Set((viewer?.hobbies||[]).map(norm));
 const shared=viewer?hobbies.filter(hobby=>own.has(norm(hobby))):[];
 const others=viewer?hobbies.filter(hobby=>!own.has(norm(hobby))):hobbies;
 return [[shared,'Interesses em comum'],[others,shared.length?'Outros interesses':'Interesses']].map(([list,label])=>list.length?`
 <section class="profile-interests"><h3>${label}</h3><div class="interest-row ${label==='Interesses em comum'?'shared-interests':''}">${list.map(hobby=>`<span class="pill">${emoji(hobby)} ${esc(hobby)}</span>`).join('')}</div></section>`:'').join('');
}
// Private reflection on current session data. Not an awarded or server-verified badge.
function achievementIndicators(){
 const uid=me(),p=state.profile;
 if(!uid||!p)return [];
 const groupReady=state.groupsLoaded&&state.homeBlocksLoaded;
 const eventReady=state.eventsLoaded&&state.homeBlocksLoaded;
 const interest=Array.isArray(p.hobbies)&&p.hobbies.some(h=>typeof h==='string'&&norm(h));
 const member=groupReady&&state.groups.some(g=>g&&Array.isArray(g.members)&&g.members.includes(uid)&&!state.mutedCommunityIds.has(g.id)&&!state.blockedIds.includes(g.createdBy));
 const host=eventReady&&state.events.some(e=>e&&e.createdBy===uid&&e.cancelled!==true&&eventDiscoverable(e));
 const status=(ready,found)=>!ready?'Indisponível nesta sessão':found?'Identificado nesta sessão':'Não identificado nesta sessão';
 return [
   {title:'Explorador',description:'Interesses escolhidos no perfil.',status:status(Array.isArray(p.hobbies),interest)},
   {title:'Conector',description:'Participação em uma comunidade disponível.',status:status(groupReady,member)},
   {title:'Anfitrião',description:'Encontro próprio não cancelado na agenda disponível.',status:status(eventReady,host)}
 ];
}
function renderAchievements(){
 const indicators=achievementIndicators();if(state.tab!=='profile'||!indicators.length)return '';
 return `<section class="card profile-achievements" aria-labelledby="achievements-title"><span class="eyebrow">HOBBYHUB ACHIEVEMENTS</span><h3 id="achievements-title">Sua jornada na HobbyHub</h3><p class="mini">Uma reflexão privada sobre sua participação. Os indicadores usam apenas os dados disponíveis nesta sessão, podem mudar e não são selos concedidos.</p><details><summary>Ver meus indicadores</summary><div class="achievement-list">${indicators.map(item=>`<article class="achievement-row"><div><strong>${esc(item.title)}</strong><p class="mini">${esc(item.description)}</p></div><span class="achievement-status">${esc(item.status)}</span></article>`).join('')}</div><p class="mini">Pioneiro, Criativo, Inspirador e Colaborador são propostas em estudo. Não há pontuação, ranking ou reconhecimento público nesta versão.</p></details></section>`;
}
// Editorial prompts for manual creation. No scheduling, metrics or new storage.
const creatorIdeas=Object.freeze([
 Object.freeze({id:'tutorial',title:'Ensine algo',description:'Uma dica prática, passo a passo ou explicação.',prompt:'O que você gostaria de ensinar? Explique o primeiro passo, uma dica e o que alguém pode experimentar.'}),
 Object.freeze({id:'project',title:'Mostre seu processo',description:'Um projeto, tentativa, bastidor ou resultado.',prompt:'Conte o que está criando, como começou e o que aprendeu durante o processo.'}),
 Object.freeze({id:'question',title:'Abra uma conversa',description:'Uma pergunta ou troca de experiências.',prompt:'Apresente uma dúvida sobre seu hobby e convide outras pessoas a compartilhar suas experiências.'})
]);
function creatorPrompt(value){return creatorIdeas.find(item=>item.prompt===value);}
function renderCreatorsEntry(){
 if(!me()||!state.profile||state.tab!=='profile')return '';
 return '<section class="card creators-entry" aria-labelledby="creators-title"><div><span class="eyebrow">HOBBYHUB CREATORS</span><h3 id="creators-title">Seu espaço de criação</h3><p class="mini">Ideias e um plano flexível para compartilhar o que você ama.</p></div><button type="button" class="btn btn-outline btn-small" data-action="creators-open">Abrir espaço do criador</button></section>';
}
function renderCreators(){
 if(!me()||!state.profile||state.tab!=='profile')return '';
 return modalWrap('HobbyHub Creators',`<div class="form-stack creators-studio"><span class="eyebrow">ESPAÇO DO CRIADOR</span><h3>O que você quer criar?</h3><p>Escolha uma inspiração. Você escreve, revisa e decide se quer publicar.</p><div class="creators-ideas">${creatorIdeas.map(item=>`<article class="card creator-idea"><h4>${esc(item.title)}</h4><p class="mini">${esc(item.description)}</p><button type="button" class="btn btn-outline btn-small" data-action="creator-compose" data-value="${esc(item.id)}">Criar: ${esc(item.title)}</button></article>`).join('')}</div><details class="creator-plan"><summary>Plano flexível de conteúdo</summary><p>Experimente, se desejar: uma dica, um bastidor e uma pergunta em dias de sua escolha. Você não precisa cumprir uma frequência.</p><h4>Antes de publicar</h4><ul><li>Use suas próprias palavras e atribua fontes.</li><li>Proteja dados pessoais e peça autorização antes de mostrar outras pessoas.</li><li>Descreva imagens e revise a clareza do texto.</li></ul><p class="mini">Este guia não agenda publicações nem registra seu progresso.</p></details></div>`);
}
function privacyCenterAvailable(){return Boolean(me()&&state.profile&&state.tab==='profile'&&!state.ageEntryRequired&&!state.ageProfileSetup);}
function renderPrivacyCenterEntry(){
 if(!privacyCenterAvailable())return '';
 return '<section class="card privacy-center-entry" aria-labelledby="privacy-center-heading"><div><span class="eyebrow">HOBBYHUB PRIVACY</span><h3 id="privacy-center-heading">Sua privacidade</h3><p class="mini">Encontre seus controles, informações e canais de atendimento.</p></div><button type="button" class="btn btn-outline btn-small" data-action="privacy-center-open">Abrir central de privacidade</button></section>';
}
function renderPrivacyCenter(){
 if(!privacyCenterAvailable()||state.modal!=='privacy-center')return '';
 const support='mailto:hobbyhubsuporte@gmail.com';
 const request=subject=>support+'?subject='+encodeURIComponent(subject);
 return modalWrap('Central de privacidade',`<div class="form-stack privacy-center">
 <p>Você decide o que compartilhar. Consulte os controles disponíveis e peça atendimento quando precisar.</p>
 <section class="card privacy-center-item"><h3>Perfil e dados pessoais</h3><p>Outros membros podem ver as informações que você publica no perfil. A cidade informada para a agenda local fica em registro privado. Não inclua dados que prefira manter reservados em publicações.</p><button type="button" class="btn btn-outline btn-small" data-action="privacy-center-go" data-value="profile">Revisar meu perfil</button></section>
 <section class="card privacy-center-item"><h3>Bloqueios e contatos</h3><p>O bloqueio impede novas mensagens privadas entre as contas; não apaga o histórico nem garante ocultação de todo conteúdo compartilhado.</p><p class="mini" role="status">${state.homeBlocksLoaded?state.blockedIds.length+' '+(state.blockedIds.length===1?'pessoa bloqueada':'pessoas bloqueadas'):'Lista de bloqueios ainda não confirmada.'}</p><button type="button" class="btn btn-outline btn-small" data-action="privacy-center-go" data-value="blocks">Ver pessoas bloqueadas</button>${contactPilot.enabled?'<button type="button" class="btn btn-outline btn-small" data-action="privacy-center-go" data-value="contacts">Gerenciar pedidos de contato</button>':''}</section>
 <section class="card privacy-center-item"><h3>Avisos e permissões</h3><p>Gerencie categorias de avisos e preferências do aparelho. As permissões de câmera, microfone e notificações também podem ser ajustadas no navegador ou dispositivo.</p><button type="button" class="btn btn-outline btn-small" data-action="privacy-center-go" data-value="notices">Configurar avisos</button></section>
 <section class="card privacy-center-item"><h3>Acesso, correção e outros direitos</h3><p>Solicite acesso aos dados, correção, informações sobre compartilhamento, portabilidade ou revogação de consentimento, quando aplicável. A equipe atende pelo canal de privacidade; não há exportação automática nesta central.</p><a class="btn btn-outline btn-small" href="${esc(request('Solicitação de acesso e dados pessoais'))}">Solicitar acesso aos meus dados</a><a href="${esc(request('Solicitação de privacidade'))}">Outras solicitações de privacidade</a><p class="mini">Informe o e-mail vinculado à conta e descreva o pedido. Não envie senha, documentos ou imagens de aferição no primeiro contato.</p></section>
 <section class="card privacy-center-item"><h3>Verificação de idade</h3><p>Consulte os métodos, a proteção dos dados e os canais de revisão da aferição.</p><a href="./seguranca-etaria.html">Informações sobre verificação de idade</a></section>
 <section class="card privacy-center-item"><h3>Exclusão de conta e retenção</h3><p>O pedido é analisado pela equipe após verificação da titularidade. Enviar o pedido não exclui imediatamente os dados. A conservação pode ser necessária em situações previstas na política.</p><button type="button" class="btn btn-outline btn-small" data-action="privacy-center-go" data-value="closure">Consultar ou solicitar exclusão</button></section>
 <nav class="privacy-center-legal" aria-label="Documentos e suporte de privacidade"><a href="./privacidade.html">Política de Privacidade</a><a href="./termos.html">Termos de Uso</a><a href="${support}">Canal de privacidade</a></nav>
 </div>`);
}
function renderTrustCenterEntry(){
 if(!privacyCenterAvailable())return '';
 return '<section class="card privacy-center-entry" aria-labelledby="trust-center-heading"><div><span class="eyebrow">HOBBYHUB TRUST</span><h3 id="trust-center-heading">Segurança e convivência</h3><p class="mini">Saiba como se proteger, denunciar situações de risco e buscar ajuda.</p></div><button type="button" class="btn btn-outline btn-small" data-action="trust-center-open">Abrir central de confiança</button></section>';
}
function renderTrustCenter(){
 if(!privacyCenterAvailable()||state.modal!=='trust-center')return '';
 return modalWrap('Central de confiança',`<div class="form-stack privacy-center trust-center">
 <p>Um espaço de convivência respeitosa começa com escolhas seguras. Conheça as regras, os recursos disponíveis e seus limites.</p>
 <section class="card privacy-center-item"><h3>Convivência e regras</h3><p>Assédio, ameaças, discriminação, golpes, spam, aliciamento, exploração e exposição indevida de dados de terceiros são proibidos. Respeite a autoria, a imagem e a privacidade das pessoas.</p><a href="./termos.html">Consultar regras nos Termos de Uso</a></section>
 <section class="card privacy-center-item"><h3>Denunciar e pedir revisão</h3><p>Use a opção Denunciar no conteúdo ou perfil, quando disponível. Para áudios e mídias de comunidades com acompanhamento disponível, consulte seus registros de denúncia. A equipe pode analisar o material e adotar medidas; não prometemos análise imediata.</p><button type="button" class="btn btn-outline btn-small" data-action="trust-center-go" data-value="reports">Acompanhar denúncias de áudio e mídia</button><a href="mailto:hobbyhubsuporte@gmail.com?subject=Revis%C3%A3o%20de%20modera%C3%A7%C3%A3o">Solicitar revisão ou relatar situação de risco</a><p class="mini">Não encaminhe material íntimo ou ilegal. Em caso de perigo imediato, procure os serviços de emergência da sua região.</p></section>
 <section class="card privacy-center-item"><h3>Proteja sua conta</h3><p>Use uma senha única, mantenha acesso ao seu e-mail e não compartilhe códigos de autenticação. Desconfie de links suspeitos, pedidos de dinheiro e promessas de benefícios.</p><p class="mini" role="status">${state.user.emailVerified===true?'Seu e-mail está confirmado nesta sessão.':'Seu e-mail ainda não está confirmado nesta sessão. Use as opções de confirmação no perfil.'}</p></section>
 <section class="card privacy-center-item"><h3>Interações e encontros</h3><p>Use bloqueio e silenciamento quando precisar limitar interações. Não divulgue endereço, rotinas ou informações financeiras. Para encontros presenciais, confira a organização, escolha locais seguros e avise alguém de confiança.</p><button type="button" class="btn btn-outline btn-small" data-action="trust-center-go" data-value="privacy">Consultar controles de privacidade</button></section>
 <section class="card privacy-center-item"><h3>Proteção etária</h3><p>A confirmação de maioridade está em implantação gradual. A exigência geral e a supervisão de responsáveis têm etapas próprias; consulte as informações oficiais da plataforma. Não envie documentos, imagens biométricas ou senhas ao suporte.</p><a href="./seguranca-etaria.html">Consultar central de verificação de idade</a></section>
 <section class="card privacy-center-item"><h3>Ajuda e transparência</h3><p>O suporte é o canal para dúvidas, situações de risco e revisão de decisões. Para sugestões de produto, use o formulário de feedback. Esta central não monitora conversas nem substitui atendimento de emergência.</p><a class="btn btn-outline btn-small" href="mailto:hobbyhubsuporte@gmail.com?subject=Seguran%C3%A7a%20e%20ajuda">Contatar o suporte</a><button type="button" class="btn btn-outline btn-small" data-action="trust-center-go" data-value="feedback">Enviar sugestão sobre o aplicativo</button></section>
 <nav class="privacy-center-legal" aria-label="Documentos de confiança"><a href="./termos.html">Termos de Uso</a><a href="./privacidade.html">Política de Privacidade</a></nav>
 </div>`);
}
function renderProfile() {
 const p=state.profile,posts=state.posts.filter(post=>post.userId===me());
 const groupCount=state.groups.filter(g=>(g.members||[]).includes(me())).length;
 const view=state.profileView;
 return `<div class="card profile-card"><div class="profile-cover"></div><div class="profile-info">${avatar(p,true)}<div class="profile-topline"><div><h2>${esc(p.name)}</h2><p>${icon('map')} ${esc(p.location)}</p></div></div>
 <p>${esc(p.bio||'Um mundo de hobbies para descobrir.')}</p>
 ${profileInterests(p)}
 <div class="toggle-row profile-actions"><button class="btn btn-primary btn-small" data-action="edit-profile">${icon('edit')} Editar perfil</button><button class="circle-btn" data-action="logout" title="Sair da conta" aria-label="Sair">${icon('logout')}</button></div>
 <div class="quick-start-actions"><button type="button" class="btn btn-outline btn-small" data-action="notification-settings">Configurar avisos e instalação</button>${state.user?.emailVerified?'<a class="btn btn-outline btn-small" href="./kai-live.html">Confirmar maioridade</a>':''}</div>
 <button type="button" class="text-action profile-closure" data-action="my-account-closure">Solicitar exclusão de conta</button>
 <div class="profile-stats"><div><strong>${posts.length}</strong><small>publicações</small></div><div><strong>${groupCount}</strong><small>comunidades</small></div><div><strong>${state.followingIds.length}</strong><small>seguindo</small></div></div></div></div>
 ${state.user?.email&&!state.user.emailVerified?`<section class="card" style="padding:16px;margin:14px 0" aria-label="Confirmação de e-mail"><strong>Confirme seu e-mail</strong><p class="mini muted">Abra o link de confirmação na sua caixa de entrada.</p><div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-soft btn-small" data-action="verify-account-email">Enviar confirmação</button><button type="button" class="btn btn-outline btn-small" data-action="refresh-account-email">Já confirmei</button></div></section>`:''}
 ${renderPrivacyCenterEntry()}
 ${renderTrustCenterEntry()}
 ${renderCreatorsEntry()}
 ${renderAchievements()}
 ${profileNavigation(view,'own')}
 <section id="own-profile-content" aria-label="${profileViews[view]}">${view==='media'?`<div class="card profile-content-card">${renderProfileMedia(p)||'<p class="tip">Nenhuma foto ou vídeo no perfil.</p>'}<button type="button" class="btn btn-outline btn-small" data-action="edit-profile">Editar mídia do perfil</button></div>`:view==='testimonials'?`
 <div class="section-head" id="received-testimonials" tabindex="-1"><h2>Depoimentos recebidos</h2></div>
 <div class="card profile-content-card">${renderTestimonials(state.receivedTestimonials,true)}</div>`:`
 <div class="section-head"><h2>Suas publicações</h2><div class="toggle-row" style="flex-wrap:wrap">
 <button class="text-action" data-action="my-comment-activity">Meus comentários</button>
 <button class="text-action" data-action="compose">Publicar algo ${icon('plus')}</button></div></div>
 ${posts.length?posts.map(postCard).join(''):empty('🎨','Conte sua primeira história','O que você está aprendendo, criando ou descobrindo?','Criar publicação','compose')}`}</section>
 <div class="section-head"><h2>Ajuda e feedback</h2><div class="toggle-row" style="flex-wrap:wrap"><button class="text-action" data-action="send-feedback">Enviar feedback</button><button class="text-action" data-action="my-product-feedback">Meus feedbacks</button><button class="text-action" data-action="my-audio-reports">Minhas denúncias</button><button class="text-action" data-action="product-news">Novidades</button>${state.feedbackAdmin?'<button class="text-action" data-action="product-feedback-admin">Painel de feedback</button>':hasFeedbackAdminRole()?'<button class="text-action" data-action="feedback-admin-verification">Ativar painel de feedback</button>':''}</div></div>
 <nav class="auth-legal" aria-label="Informações legais"><a href="./termos.html">Termos de Uso</a><a href="./privacidade.html">Política de Privacidade</a><a href="./seguranca-etaria.html">Verificação de idade</a></nav>
 <div class="section-head"><h2 id="privacy-blocks-heading" tabindex="-1">Pessoas bloqueadas</h2></div>
 <div class="card" style="padding:16px">${!state.homeBlocksLoaded?'<p class="tip" role="status">Lista de bloqueios ainda não confirmada.</p>':state.blockedIds.length?state.blockedIds.map(uid=>`<div class="toggle-row"><span>${esc(member(uid)?.name||'Perfil indisponível')}</span>${blockButton(uid)}</div>`).join(''):'<p class="tip">Nenhuma pessoa bloqueada.</p>'}</div>`;
}
function directSearchResults(messages,query){
 const term=norm(query);
 return term?messages.filter(message=>!message.deletedAt&&norm(message.text).includes(term)).reverse():[];
}
function communityMessageAuthor(message){
 return message.senderName||member(message.senderId)?.name||'Pessoa';
}
function communityMentionSlug(name){
 return norm(name).replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'');
}
function communityMentionHandles(uid){
 const profile=member(uid)||(uid===me()?state.profile:null);
 const slug=communityMentionSlug(profile?.name);
 if(!slug)return [];
 const first=slug.split('-')[0];
 const peers=state.members.filter(person=>person.uid!==uid).map(person=>communityMentionSlug(person.name));
 const handle=peers.includes(slug)?slug+'--'+uid.toLowerCase():slug;
 return first!==slug&&!peers.some(name=>name.split('-')[0]===first)?[handle,first]:[handle];
}
function communityAttentionEntries(unreadOnly=false){
 const uid=me(),handles=new Set(communityMentionHandles(uid));
 const entries=['global','community'].flatMap(mode=>{
   const messages=chatMessages(mode);
   const ownIds=new Set(messages.filter(message=>message.senderId===uid).map(message=>message.id));
   const position=readCommunityPosition(communityReadingKey(mode));
   return messages.flatMap(message=>{
     if(!message.id||message.senderId===uid||message.deletedAt)return [];
     const unread=!position||compareCommunityPositions(communityMessagePosition(message),position)>0;
     if(unreadOnly&&!unread)return [];
     const reply=ownIds.has(message.replyTo);
     const mentioned=[...String(message.text??'').matchAll(/(?:^|[^\p{L}\p{M}\p{N}_@.+-])@([\p{L}\p{M}\p{N}_-]+)/gu)]
       .some(([,token])=>handles.has(norm(token)));
     if(!reply&&!mentioned)return [];
     return [{message,mode,reply,mentioned,unread}];
   });
 });
 return unreadOnly?entries:entries.sort((a,b)=>compareCommunityPositions(communityMessagePosition(b.message),communityMessagePosition(a.message)));
}
function communityAttentionBadge(count){
 return count?`<span class="unread-count"><span aria-hidden="true">${count>99?'99+':count}</span><span class="sr-only">${count===1?'1 menção ou resposta nova':count+' menções ou respostas novas'}</span></span>`:'';
}
function renderCommunityAttentionShortcut(){
 const count=communityAttentionEntries(true).length;
 return `<button type="button" class="btn btn-soft btn-small" style="margin-top:8px" data-action="open-community-attention">Menções e respostas <span id="community-attention-count" aria-live="polite" data-count="${count}">${communityAttentionBadge(count)}</span></button>`;
}
function renderCommunityAttention(){
 const entries=communityAttentionEntries(),handle=communityMentionHandles(me())[0];
 return modalWrap('Menções e respostas', `<div class="form-stack">
 ${handle?`<p class="mini muted">Seu nome para menções é <strong>@${esc(handle)}</strong>.</p>`:''}
 ${entries.length?entries.slice(0,state.communityAttentionLimit).map(({message,mode,reply,mentioned,unread})=>`
 <button type="button" class="btn btn-outline" style="display:block;text-align:left;white-space:normal;overflow-wrap:anywhere" data-action="open-community-attention-message" data-id="${esc(message.id)}" data-value="${mode}">
 <strong>${esc(communityMessageAuthor(message))}</strong><br>${esc(short(message.text,180))}
 <small style="display:block">${mode==='global'?'Comunidade global':'Comunidade local'} · ${reply&&mentioned?'Menção e resposta':reply?'Resposta':'Menção'}${unread?' · Nova':''} · ${when(message.createdAt)}</small>
 </button>`).join(''):'<p class="tip">Suas menções e respostas aparecerão aqui.</p>'}
 ${entries.length>state.communityAttentionLimit?'<button type="button" class="btn btn-soft" data-action="more-community-attention">Ver mais</button>':''}
 </div>`);
}
function focusCommunityMessage(id){
 const target=document.getElementById('community-message-'+id);
 target?.focus({preventScroll:true});
 target?.scrollIntoView({block:'nearest'});
}
function communitySearchResults(messages,query){
 const term=norm(query);
 return term?messages.filter(message=>message.id&&!message.deletedAt&&
   (norm(message.text).includes(term)||norm(communityMessageAuthor(message)).includes(term))).reverse():[];
}
function renderChatSearch(query,count,community=false){
 const input=community?'community-search':'direct-search';
 return `<div class="form-stack" style="padding:12px">
 <label for="${input}">Buscar na conversa</label>
 <input id="${input}" class="input" ${community?'type="search" placeholder="Palavra ou nome"':''} value="${esc(query)}" maxlength="150" autocomplete="off">
 <p class="mini muted" role="status">${norm(query)?(count?`${count} ${count===1?'mensagem encontrada':'mensagens encontradas'}`:'Nenhuma mensagem encontrada.'):community?'Digite uma palavra ou nome.':'Digite uma palavra ou frase.'}</p>
 </div>`;
}
function stopDirectSavedMessages(){
 state.directSavedUnsub?.();
 state.directSavedUnsub=null;
 state.directSavedIds=null;
 state.directSavedLimit=0;
}
async function toggleSavedDirectMessage(id){
 const uid=me(),peer=state.chatTarget?.uid,saved=state.directSavedIds;
 if(!uid||!peer||!saved||state.chatMode!=='direct'||!state.directMessages.some(message=>message.id===id))return;
 const removing=saved.has(id);
 await attempt(async()=>{
   const marker=ref('members',uid,'privateSaved',threadId(uid,peer),'messages',id);
   if(removing)await firebase.deleteDoc(marker);
   else await firebase.setDoc(marker,{saved:true});
 },'changingDirectSaved');
}
function renderDirectSavedMessages(messages){
 if(!state.directSavedIds)return '<p class="mini muted" role="status">Carregando mensagens salvas…</p>';
 const saved=messages.filter(message=>!message.deletedAt&&state.directSavedIds.has(message.id)).reverse();
 if(!saved.length)return '<p class="mini muted" role="status">Nenhuma mensagem salva nesta conversa.</p>';
 return `${saved.slice(0,state.directSavedLimit).map(message=>`<div class="card" style="padding:10px;overflow-wrap:anywhere">
 <p>${esc(message.text)}</p><p class="mini muted">${when(message.createdAt)}</p>
 <div class="toggle-row" style="flex-wrap:wrap">
 <button type="button" class="btn btn-soft btn-small" data-action="jump-direct-message" data-id="${esc(message.id)}">Ir à mensagem</button>
 <button type="button" class="btn btn-outline btn-small" data-action="toggle-direct-saved-message" data-id="${esc(message.id)}" ${state.changingDirectSaved?'disabled':''}>Remover dos salvos</button>
 </div></div>`).join('')}
 ${saved.length>state.directSavedLimit?'<button type="button" class="btn btn-soft" data-action="more-direct-saved-messages">Ver mais mensagens salvas</button>':''}`;
}
function directMessageLinks(messages){
 const links=[];
 for(let index=messages.length-1;index>=0;index--){
   const message=messages[index];
   if(message.deletedAt)continue;
   for(const [candidate] of String(message.text||'').matchAll(/https?:\/\/[^\s<>"'`]+/gi)){
     let address=candidate.replace(/[.,!?;:…]+$/u,'');
     for(const [opening,closing] of [['(',')'],['[',']'],['{','}']]){
       const opened=address.split(opening).length-1;
       let closed=address.split(closing).length-1;
       while(closed>opened&&address.endsWith(closing)){
         address=address.slice(0,-1);
         closed--;
       }
     }
     try{
       const url=new URL(address);
       if(!['https:','http:'].includes(url.protocol)||url.username||url.password)continue;
       links.push({url,message});
     }catch{}
   }
 }
 return links;
}
function renderDirectLinks(messages,limit){
 const links=directMessageLinks(messages);
 if(!links.length)return '<p class="mini muted" role="status">Nenhum link compartilhado nesta conversa.</p>';
 return `${links.slice(0,limit).map(({url,message})=>`<div class="card" style="padding:10px;overflow-wrap:anywhere">
 <strong>${esc(url.hostname)}</strong>
 <p class="mini muted">${esc(url.href)}</p>
 <p class="mini muted">${message.senderId===me()?'Enviado':'Recebido'} · ${when(message.createdAt)}</p>
 <div class="toggle-row" style="flex-wrap:wrap">
 <a class="btn btn-soft btn-small" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Abrir link</a>
 <button type="button" class="btn btn-outline btn-small" data-action="jump-direct-message" data-id="${esc(message.id)}">Ir à mensagem</button>
 </div></div>`).join('')}
 ${links.length>limit?'<button type="button" class="btn btn-soft" data-action="more-direct-links">Ver mais links</button>':''}`;
}
function renderChatSearchMatches(results,limit,community=false){
 const channel=community?'community':'direct';
 return `${results.slice(0,limit).map(message=>`<button class="btn btn-outline" style="display:block;text-align:left;white-space:normal;overflow-wrap:anywhere" data-action="jump-${channel}-message" data-id="${esc(message.id)}">${community?`<strong style="display:block">${esc(communityMessageAuthor(message))}</strong>`:''}${esc(short(message.text,180))}<small style="display:block">${when(message.createdAt)}</small></button>`).join('')}
 ${results.length>limit?`<button class="btn btn-soft" data-action="more-${channel}-matches">Ver mais resultados</button>`:''}`;
}
function showDirectMessage(id){
 state.directEventLimit=0;
 state.directSavedLimit=0;
 if(!state.directMessages.some(message=>message.id===id))return;
 state.directSearch=null;
 state.directLinksLimit=0;
 state.directHistoryAnchor=id;
 render();
 const row=document.getElementById('direct-message-'+id);
 row?.focus({preventScroll:true});
 row?.scrollIntoView({block:'nearest'});
}
const directReactionOptions=new Map([['👍','Gostei'],['❤️','Amei'],['😂','Engraçado'],['😮','Surpresa'],['🙌','Celebração']]);
function chatMessageMenuScope(){
 return state.chatMode==='direct'?state.chatTarget?.uid&&'direct:'+state.chatTarget.uid:state.chatMode;
}
function communityChannelKey(mode=state.chatMode){
 if(protectedLocalChat&&mode!=='global')return JSON.stringify([me(),['local',pilotLocalRoom.id]]);
 const channel=mode==='global'?'global':['local',cityKey(myLocation())];
 return JSON.stringify([me(),channel]);
}
function communityReadingKey(mode=state.chatMode){
 return COMMUNITY_READING_PREFIX+communityChannelKey(mode);
}
function communitySavedKey(){
 return COMMUNITY_SAVED_PREFIX+communityChannelKey();
}
const COMMUNITY_SAVED_PREFIX='hobbyhub-community-saved:';
function parseLegacyCommunitySaved(raw){
 const ids=JSON.parse(raw);
 return Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&id.length>0&&id.length<=150&&!id.includes('/')):[];
}
function readCommunitySaved(){
 let local=[];
 try{local=parseLegacyCommunitySaved(localStorage.getItem(communitySavedKey()));}catch{}
 const saved=new Set(local);
 const cloud=state.communitySavedCloud;
 if(!cloud||cloud.uid!==me())return saved;
 for(const [id,active] of cloud.markers){
   if(active)saved.add(id);
   else saved.delete(id);
 }
 return saved;
}
async function migrateCommunitySaved(uid){
 if(!uid||state.communitySavedMigration)return;
 const migration={uid};
 state.communitySavedMigration=migration;
 try{
   const entries=[];
   for(let i=0;i<localStorage.length;i++){
     const key=localStorage.key(i);
     if(!key?.startsWith(COMMUNITY_SAVED_PREFIX))continue;
     try{
       const [owner]=JSON.parse(key.slice(COMMUNITY_SAVED_PREFIX.length));
       if(owner!==uid)continue;
       const raw=localStorage.getItem(key);
       entries.push({key,raw,ids:new Set(parseLegacyCommunitySaved(raw))});
     }catch{}
   }
   for(const {key,raw,ids} of entries){
     for(const id of ids){
       if(me()!==uid||state.communitySavedMigration!==migration)return;
       const marker=ref('members',uid,'communitySaved',id);
       await firebase.runTransaction(db,async transaction=>{
         if(!(await transaction.get(marker)).exists())transaction.set(marker,{saved:true});
       });
     }
     if(me()!==uid||state.communitySavedMigration!==migration)return;
     if(localStorage.getItem(key)===raw)localStorage.removeItem(key);
   }
 }catch(error){console.warn('HobbyHub: mensagens salvas aguardando sincronização.',error);}
 finally{
   if(state.communitySavedMigration===migration){state.communitySavedMigration=null;if(state.tab==='messages')render();}
 }
}
function communitySaveButton(id,saved){
 return `<button type="button" class="btn btn-soft btn-small" data-action="toggle-community-saved-message" data-id="${esc(id)}" aria-pressed="${saved}">${saved?'Remover dos salvos':'Salvar mensagem'}</button>`;
}
function renderCommunitySavedMessages(messages,savedIds){
 const saved=messages.filter(message=>savedIds.has(message.id)).reverse();
 return `<h3 id="community-saved-title" tabindex="-1">Mensagens salvas</h3>${saved.length?
   saved.map(message=>`<div class="community-saved-row">${renderChatSearchMatches([message],1,true)}${communitySaveButton(message.id,true)}</div>`).join(''):
   '<p class="mini muted">Você ainda não tem mensagens salvas neste chat.</p>'}`;
}
const COMMUNITY_READING_PREFIX='hobbyhub-community-read:';
function readLocalCommunityPosition(key){
 try{
   const position=JSON.parse(localStorage.getItem(key));
   if(Number.isSafeInteger(position?.time)&&position.time>=0&&typeof position.id==='string'&&position.id.length>0&&position.id.length<=150)return position;
 }catch{}
 return null;
}
function communityReadingDocument(key,uid){
 if(!key?.startsWith(COMMUNITY_READING_PREFIX))return null;
 try{
   const [owner,channel]=JSON.parse(key.slice(COMMUNITY_READING_PREFIX.length));
   if(owner===uid&&(channel==='global'||(Array.isArray(channel)&&channel[0]==='local'&&typeof channel[1]==='string'))){
     const id=encodeURIComponent(JSON.stringify(channel));
     if(id.length<=1200)return id;
   }
 }catch{}
 return null;
}
function readCommunityPosition(key){
 const local=readLocalCommunityPosition(key);
 const sync=state.communityReadSync;
 const remote=sync&&sync.uid===me()?sync.positions.get(communityReadingDocument(key,sync.uid)):null;
 return !remote||(local&&compareCommunityPositions(local,remote)>=0)?local:remote;
}
function watchCommunityReading(uid){
 const sync={uid,positions:new Map(),ready:false,timer:null};
 state.communityReadSync=sync;
 const unsub=firebase.onSnapshot(col('members',uid,'communityReading'),{includeMetadataChanges:true},snapshot=>{
   if(state.communityReadSync!==sync||snapshot.metadata.fromCache)return;
   const first=!sync.ready;
   sync.positions=new Map(snapshot.docs.map(doc=>[doc.id,doc.data()]));
   sync.ready=true;
   if(first)scheduleCommunityReadingSync();
   if(state.tab==='messages')render();
 },error=>{
   if(state.communityReadSync!==sync)return;
   console.warn('HobbyHub: ponto de leitura sem sincronização.',error);
   sync.ready=true;
   if(state.tab==='messages')render();
 });
 state.sessionUnsubs.push(unsub);
}
function scheduleCommunityReadingSync(){
 const sync=state.communityReadSync;
 if(!sync?.ready)return;
 clearTimeout(sync.timer);
 sync.timer=setTimeout(()=>void flushCommunityReading(sync),800);
}
async function flushCommunityReading(sync){
 if(state.communityReadSync!==sync||me()!==sync.uid)return;
 try{
   for(let i=0;i<localStorage.length;i++){
     const key=localStorage.key(i);
     const channel=communityReadingDocument(key,sync.uid);
     if(!channel)continue;
     const position=readLocalCommunityPosition(key);
     const remote=sync.positions.get(channel);
     if(!position||(remote&&compareCommunityPositions(position,remote)<=0))continue;
     if(state.communityReadSync!==sync||me()!==sync.uid)return;
     const marker=ref('members',sync.uid,'communityReading',channel);
     await firebase.runTransaction(db,async transaction=>{
       const latest=await transaction.get(marker);
       if(!latest.exists()||compareCommunityPositions(position,latest.data())>0)transaction.set(marker,position);
     });
   }
 }catch(error){console.warn('HobbyHub: ponto de leitura aguardando sincronização.',error);}
}
function compareCommunityPositions(a,b){
 return a.time-b.time||(a.id===b.id?0:a.id>b.id?1:-1);
}
function communityMessagePosition(message){
 return {id:message.id,time:Number(message.createdAt)||0};
}
function firstUnreadCommunityMessage(messages,key){
 const position=readCommunityPosition(key);
 return position&&messages.find(message=>message.id&&message.senderId!==me()&&
   compareCommunityPositions(communityMessagePosition(message),position)>0);
}
function renderCommunityContact(mode,label,emoji){
 const unread=firstUnreadCommunityMessage(chatMessages(mode),communityReadingKey(mode));
 return `<button class="chat-contact ${state.chatMode===mode?'active':''}" data-action="chat-community"${mode==='global'?' data-value="global"':''}>${avatar({avatar:emoji})}<span class="community-contact-label">${label}</span><span id="community-unread-${mode}" class="unread-dot" ${unread?'':'hidden'}><span class="sr-only">Novas mensagens</span></span></button>`;
}
function rememberCommunityReading(log){
 const key=log.dataset.communityReading;
 if(!key||!log.clientHeight||state.modal||document.visibilityState!=='visible'||state.communityReadSync?.ready===false)return;
 const bounds=log.getBoundingClientRect();
 const visible=[...log.querySelectorAll('[data-community-message]')].findLast(row=>{
   const bottom=row.getBoundingClientRect().bottom;
   return bottom>bounds.top&&bottom<=bounds.bottom+1;
 });
 if(!visible)return;
 const position={id:visible.dataset.communityMessage,time:Number(visible.dataset.communityTime)};
 const previous=readCommunityPosition(key);
 if(previous&&compareCommunityPositions(position,previous)<=0)return;
 try{localStorage.setItem(key,JSON.stringify(position));}catch{return;}
 scheduleCommunityReadingSync();
 if(state.chatMode==='direct'||communityReadingKey()!==key)return;
 const indicator=document.getElementById('community-unread-'+state.chatMode);
 if(indicator)indicator.hidden=!firstUnreadCommunityMessage(chatMessages(),key);
 const attention=document.getElementById('community-attention-count');
 if(attention){
   const count=communityAttentionEntries(true).length;
   if(attention.dataset.count!==String(count)){
     attention.dataset.count=String(count);
     attention.innerHTML=communityAttentionBadge(count);
   }
 }
}
function restoreChatScroll(previous,next,scroll,nearBottom){
 const search=next.dataset.communitySearch;
 if(search){next.scrollTop=previous?.dataset.communitySearch===search?scroll:0;return;}
 const key=next.dataset.communityReading;
 if(!key){
   next.scrollTop=nearBottom?next.scrollHeight:scroll;
   return;
 }
 if(!next.clientHeight)return;
 next.addEventListener('scroll',()=>rememberCommunityReading(next),{passive:true});
 const anchor=next.dataset.communityHistoryAnchor;
 if(anchor&&anchor!==previous?.dataset.communityHistoryAnchor)return;
 if(previous?.dataset.communitySearch===key&&anchor)return;
 const sameChat=previous?.dataset.communityReading===key&&previous.dataset.communityReadingReady===next.dataset.communityReadingReady&&
   previous.querySelector('[data-community-message]');
 if(sameChat)next.scrollTop=nearBottom?next.scrollHeight:scroll;
 else{
   const marker=next.querySelector('#community-new-messages');
   next.scrollTop=marker?marker.getBoundingClientRect().top-next.getBoundingClientRect().top+next.scrollTop:next.scrollHeight;
 }
 rememberCommunityReading(next);
}
function chatMessages(mode=state.chatMode){
 if(mode==='direct')return state.directMessages;
 if(protectedLocalChat&&mode!=='global')return pilotLocalRoom.messages;
 return state.messages.filter(m=>mode==='global'?m.scope==='global':m.scope!=='global'&&locate(m.location));
}
function renderMessageMenu(m,actions){
 if(!m.id)return '';
 const open=state.directMessageMenu?.scope===chatMessageMenuScope()&&state.directMessageMenu?.id===m.id;
 return `<div class="direct-message-menu">
 <button type="button" class="direct-message-menu-toggle" data-action="toggle-direct-message-menu" data-id="${esc(m.id)}" aria-label="Opções da mensagem" aria-expanded="${open}">⋯</button>
 <div class="direct-message-actions ${open?'is-open':''}">
 ${m.id?`<button type="button" class="btn btn-soft btn-small" data-action="copy-direct-message" data-id="${esc(m.id)}">Copiar</button>`:''}
 ${actions}</div></div>`;
}
function renderDirectMessageMenu(m,blocked){
 return renderMessageMenu(m,`${!blocked&&canEditDirectMessage(m)?`<button type="button" class="btn btn-soft btn-small" data-action="edit-direct-message" data-id="${esc(m.id)}">Editar</button><button type="button" class="btn btn-soft btn-small" data-action="delete-direct-message" data-id="${esc(m.id)}">Apagar para todos</button>`:''}${!blocked&&m.id?`<button type="button" class="btn btn-soft btn-small" data-action="reply-direct-message" data-id="${esc(m.id)}">Responder</button>`:''}${m.id&&state.directSavedIds?`<button type="button" class="btn btn-soft btn-small" aria-pressed="${state.directSavedIds.has(m.id)}" data-action="toggle-direct-saved-message" data-id="${esc(m.id)}" ${state.changingDirectSaved?'disabled':''}>${state.directSavedIds.has(m.id)?'Remover dos salvos':'Salvar mensagem'}</button>`:''}${m.id?renderDirectReactions(m,blocked):''}${m.senderId!==me()&&m.id?(m.audioAsset===true?reportButton('privateMessage',m.id,'áudio','audio'):reportButton('privateMessage',m.id,'mensagem')):''}`);
}
function renderDirectReactions(message,blocked){
 const mine=message.reactions?.[me()];
 const peer=message.reactions?.[state.chatTarget?.uid];
 const open=!blocked&&state.directReactionPicker===message.id;
 const buttons=[...directReactionOptions].map(([emoji,label])=>{
   const count=Number(mine===emoji)+Number(peer===emoji);
   if(!open&&!count)return '';
   const caption=mine===emoji?'Remover reação '+label:label;
   return blocked?`<span aria-label="${label}">${emoji} ${count}</span>`:`<button type="button" class="btn btn-soft btn-small" aria-pressed="${mine===emoji}" aria-label="${caption}${count?' ('+count+')':''}" data-action="set-direct-reaction" data-id="${esc(message.id)}" data-value="${emoji}" ${state.changingDirectReaction?'disabled':''}>${emoji}${count?' '+count:''}</button>`;
 }).join('');
 return `<div class="toggle-row" style="flex-wrap:wrap">${buttons}${blocked?'':`<button type="button" class="btn btn-soft btn-small" aria-expanded="${open}" data-action="toggle-direct-reaction" data-id="${esc(message.id)}">${open?'Fechar':'Reagir'}</button>`}</div>`;
}
async function setDirectReaction(id,emoji){
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct'||state.blockedIds.includes(peer)||!directReactionOptions.has(emoji)||!state.directMessages.some(message=>message.id===id))return;
 await attempt(async()=>{
   const message=firebase.doc(directMessagesCol(threadId(uid,peer)),id);
   await firebase.runTransaction(db,async transaction=>{
     const current=await transaction.get(message);
     if(!current.exists())return;
     const remove=current.data().reactions?.[uid]===emoji;
     transaction.update(message,new firebase.FieldPath('reactions',uid),remove?firebase.deleteField():emoji);
   });
   if(me()===uid&&state.chatTarget?.uid===peer&&state.directReactionPicker===id)state.directReactionPicker=null;
 },'changingDirectReaction','Não foi possível alterar a reação nesta conversa.');
}
const eventChatPrefix='Convite para evento: ';
function eventChatMessage(event){
 const title=String(event.title||'Evento').replace(/\s+/g,' ').trim();
 return eventChatPrefix+title+'\n'+contentLink('event',event.id);
}
function eventInvitationRsvp(event,schedule){
 const uid=me();
 if(!uid||event.cancelled||schedule.date<today())return '';
 if(event.attendees?.includes(uid))return '<span class="pill">Presença confirmada</span>';
 const eligible=!event.groupId||pollMember(event.groupId);
 const queued=event.waitlist?.includes(uid);
 const offered=eligible&&queued&&eventSeatOffer(event);
 if(queued&&!offered)return '<span class="pill">Na lista de espera</span>';
 if(!eligible)return '';
 const waiting=Number.isInteger(event.capacity)&&
   ((event.attendees||[]).length>=event.capacity||event.waitlist?.length);
 const label=offered?'Confirmar vaga':waiting?'Entrar na lista de espera':'Confirmar presença';
 return `<button type="button" class="btn btn-primary btn-small" data-action="rsvp" data-value="invitation" data-id="${esc(event.id)}" ${state.busy?'disabled':''}>${label}</button>`;
}
function directEventInvitation(text){
 if(typeof text!=='string'||!text.startsWith(eventChatPrefix))return null;
 const [title,address,...extra]=text.split('\n');
 if(!address||extra.length)return null;
 try{
   const link=new URL(address);
   if(!link.hash.startsWith('#event='))return null;
   const id=decodeURIComponent(link.hash.slice(7));
   if(!id||link.href!==contentLink('event',id))return null;
   return {id,title:title.slice(eventChatPrefix.length),url:link.href};
 }catch{return null;}
}
function renderEventInvitation(invitation,event,received=false,listed=false){
 const schedule=event&&viewerEventSchedule(event);
 const uid=me();
 const status=!listed?'':!event?'Evento indisponível':event.cancelled?'Cancelado':
   event.attendees?.includes(uid)?'Presença confirmada':schedule.date<today()?'Encerrado':
   eventSeatOffer(event)?'Vaga reservada':event.waitlist?.includes(uid)?'Na lista de espera':'Sem confirmação';
 return `<div class="form-stack">
 <strong>${esc(event?.title||invitation.title)}</strong>
 ${schedule?`<span>${esc(!listed&&event.cancelled?'Evento cancelado':[dateLabel(schedule.date),schedule.time].filter(Boolean).join(' · '))}</span>`:''}
 ${(received&&event?eventInvitationRsvp(event,schedule):'')||(listed?`<span class="pill">${status}</span>`:'')}
 ${event?`<button type="button" class="btn btn-soft btn-small" data-action="view-event" data-id="${esc(invitation.id)}">Ver evento</button>`:`<a class="btn btn-soft btn-small" href="${esc(invitation.url)}">Ver evento</a>`}
 </div>`;
}
function renderDirectMessageText(text,received=false){
 const invitation=directEventInvitation(text);
 if(!invitation)return esc(text);
 return renderEventInvitation(invitation,state.events.find(item=>item.id===invitation.id),received);
}
function renderSharedDirectEvents(messages,limit){
 const events=new Map(state.events.map(event=>[event.id,event]));
 const invitations=messages.flatMap(message=>{
   const invitation=!message.deletedAt&&directEventInvitation(message.text);
   return invitation?[{invitation,message}]:[];
 }).reverse();
 if(!invitations.length)return '<p class="mini muted" role="status">Nenhum evento compartilhado nesta conversa.</p>';
 return `${invitations.slice(0,limit).map(({invitation,message})=>`<article class="card form-stack" style="padding:12px;overflow-wrap:anywhere">
 ${renderEventInvitation(invitation,events.get(invitation.id),false,true)}
 <div class="toggle-row" style="flex-wrap:wrap">
 <span class="mini muted">${message.senderId===me()?'Enviado':'Recebido'} · ${when(message.createdAt)}</span>
 <button type="button" class="btn btn-outline btn-small" data-action="jump-direct-message" data-id="${esc(message.id)}">Ir à mensagem</button>
 </div></article>`).join('')}
 ${invitations.length>limit?'<button type="button" class="btn btn-soft" data-action="more-shared-direct-events">Ver mais eventos</button>':''}`;
}
function eventChatRecipients(){
 const uid=me();
 return state.threads.filter(thread=>thread.participants?.includes(uid)).flatMap(thread=>{
   const peer=thread.participants.find(id=>id!==uid);
   if(!peer||state.blockedIds.includes(peer)||thread.id!==threadId(uid,peer))return [];
   return [{peer,thread:thread.id,name:member(peer)?.name||thread.names?.[peer]||'Pessoa'}];
 }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
function eventInvitationMessageQuery(thread){
 // O limite exclusivo avança o espaço final do prefixo, incluindo títulos com qualquer caractere.
 return firebase.query(directMessagesCol(thread),firebase.orderBy('text'),
   firebase.startAt(eventChatPrefix),firebase.endBefore(eventChatPrefix.trimEnd()+'!'));
}
async function lastSentEventInvitation(thread,uid,eventId){
 const snapshot=await firebase.getDocsFromServer(eventInvitationMessageQuery(thread));
 let latest=null;
 for(const doc of snapshot.docs){
   const message=doc.data();
   if(message.senderId===uid&&!message.deletedAt&&directEventInvitation(message.text)?.id===eventId){
     latest=Math.max(latest??0,message.createdAt||0);
   }
 }
 return latest;
}
async function loadEventChatShareHistory(){
 const uid=me(),id=state.selectedEvent,panel=state.eventChatShares.get(id);
 if(!uid||!panel||panel.loading||panel.sending)return;
 const recipients=eventChatRecipients();
 panel.loading=true;panel.unknown.clear();
 render();
 const active=()=>me()===uid&&state.eventChatShares.get(id)===panel;
 for(let offset=0;offset<recipients.length&&active();offset+=6){
   await Promise.all(recipients.slice(offset,offset+6).map(async item=>{
     try{
       const latest=await lastSentEventInvitation(item.thread,uid,id);
       if(latest===null)panel.previous.delete(item.peer);
       else{panel.previous.set(item.peer,latest);panel.selected.delete(item.peer);}
     }catch{panel.unknown.add(item.peer);}
   }));
 }
 panel.loading=false;
 if(active()&&state.modal==='event-chat-share'&&state.selectedEvent===id)render();
}
function renderEventChatRecipient(item,panel){
 if(panel.previous.has(item.peer)){
   const previous=panel.previous.get(item.peer);
   return `<div class="card form-stack" style="padding:10px">
   <strong>${esc(item.name)}</strong><p class="mini muted">Já convidado${previous?' · '+esc(new Date(previous).toLocaleString('pt-BR')):''}</p>
   ${panel.deliveries.get(item.peer)?.status==='failed'?'':`<button type="button" class="btn btn-outline btn-small" data-action="prepare-event-invite-resend" data-id="${esc(item.peer)}" ${panel.sending||panel.loading||panel.unknown.has(item.peer)?'disabled':''}>Reenviar convite</button>`}
   </div>`;
 }
 return `<button type="button" class="btn ${panel.selected.has(item.peer)?'btn-soft':'btn-outline'}" data-action="select-event-chat-recipient" data-id="${esc(item.peer)}" aria-pressed="${panel.selected.has(item.peer)}" ${panel.sending||panel.loading||panel.unknown.has(item.peer)?'disabled':''}>${esc(item.name)}</button>`;
}
function renderEventChatShare(){
 const event=state.events.find(item=>item.id===state.selectedEvent);
 const panel=state.eventChatShares.get(state.selectedEvent);
 if(!event||event.cancelled||!panel)return modalWrap('Compartilhar no chat','<p>Este evento não está disponível.</p>');
 const recipients=eventChatRecipients();
 const back=`<button type="button" class="btn btn-outline" data-action="view-event" data-id="${esc(event.id)}">Voltar ao evento</button>`;
 if(!recipients.length&&!panel.deliveries.size)return modalWrap('Compartilhar no chat',`<div class="form-stack"><p>Abra uma conversa privada com a pessoa antes de enviar o convite.</p>${back}</div>`);
 const term=norm(panel.query);
 const options=recipients.filter(item=>(!panel.deliveries.has(item.peer)||panel.previous.has(item.peer))&&(!term||norm(item.name).includes(term)));
 const confirming=recipients.find(item=>item.peer===panel.confirmResend);
 const sent=[...panel.deliveries.values()].filter(item=>item.status==='sent');
 const failed=[...panel.deliveries.values()].filter(item=>item.status==='failed');
 return modalWrap('Compartilhar no chat',`<form id="event-chat-share-form" class="form-stack">
 <p>${esc(event.title)}</p>
 <label class="field">Buscar conversa pelo nome<input type="search" id="event-chat-share-search" class="input" value="${esc(panel.query)}" maxlength="100" autocomplete="off"></label>
 <div class="form-stack" role="group" aria-label="Conversas privadas" style="max-height:35vh;overflow:auto;padding:4px">
 ${panel.loading?'<p class="mini muted" role="status">Conferindo convites anteriores…</p>':''}
 ${options.map(item=>renderEventChatRecipient(item,panel)).join('')}
 ${panel.unknown.size&&!panel.loading?'<p class="tip">Alguns envios anteriores não puderam ser conferidos. <button type="button" class="text-action" data-action="reload-event-invite-history">Tentar novamente</button></p>':''}
 ${!options.length?'<p class="mini muted">Nenhuma conversa disponível neste filtro.</p>':''}
 </div>
 ${confirming?`<div class="card form-stack" style="padding:10px">
 <p>Reenviar o convite para ${esc(confirming.name)}?</p>
 <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline btn-small" data-action="cancel-event-invite-resend">Cancelar</button>
 <button type="button" class="btn btn-primary btn-small" data-action="confirm-event-invite-resend" data-id="${esc(confirming.peer)}">Confirmar reenvio</button></div></div>`:''}
 <div role="status">
 <p class="mini muted">${panel.sending?'Enviando convites…':`${panel.selected.size} selecionada${panel.selected.size===1?'':'s'}`}</p>
 ${sent.length?`<p class="mini">Enviados para ${esc(sent.map(item=>item.name).join(', '))}.</p>`:''}
 ${failed.length?`<p class="mini">Envio pendente para ${esc(failed.map(item=>item.name).join(', '))}.</p>`:''}
 </div>
 <div class="toggle-row" style="flex-wrap:wrap">${back}
 ${failed.length?`<button type="button" class="btn btn-outline" data-action="retry-event-chat-share" ${panel.sending?'disabled':''}>Tentar pendentes novamente</button>`:''}
 <button type="submit" class="btn btn-primary" ${panel.sending||panel.loading||!panel.selected.size?'disabled':''}>Enviar convite</button></div></form>`);
}
async function sendEventChatInvites(retry=false,resendPeer=''){
 const uid=me(),id=state.selectedEvent,panel=state.eventChatShares.get(id);
 const event=state.events.find(item=>item.id===id);
 if(!uid||state.modal!=='event-chat-share'||!event||event.cancelled||!panel||panel.sending||panel.loading)return;
 const recipients=new Map(eventChatRecipients().map(item=>[item.peer,item]));
 const recipient=resendPeer&&recipients.get(resendPeer);
 if(resendPeer&&(!recipient||panel.confirmResend!==resendPeer||!panel.previous.has(resendPeer)||panel.unknown.has(resendPeer)))return;
 const selected=recipient?[{...recipient,resend:true}]:retry?[...panel.deliveries.values()].filter(item=>item.status==='failed'):[...panel.selected]
   .filter(peer=>!panel.previous.has(peer)&&!panel.unknown.has(peer)).map(peer=>recipients.get(peer)).filter(Boolean);
 panel.confirmResend=null;
 if(!selected.length)return;
 const text=eventChatMessage(event);
 if(text.length>1500){showToast('O convite é longo demais para enviar no chat.',true);return;}
 panel.sending=true;
 const active=()=>me()===uid&&state.eventChatShares.get(id)===panel;
 for(const item of selected){
   panel.selected.delete(item.peer);
   item.status='sending';
   panel.deliveries.set(item.peer,item);
 }
 render();
 try{
   for(let offset=0;offset<selected.length&&active();offset+=5){
     await Promise.all(selected.slice(offset,offset+5).map(async item=>{
       try{
         if(!recipients.has(item.peer))throw new Error('Conversa indisponível');
         if(!item.resend){
           const latest=await lastSentEventInvitation(item.thread,uid,id);
           if(latest!==null){
             panel.previous.set(item.peer,latest);
             item.status='sent';
             return;
           }
         }
         item.target??=firebase.doc(directMessagesCol(item.thread));
         item.payload??={senderId:uid,senderName:myName(),text,createdAt:now()};
         try{await firebase.setDoc(item.target,item.payload);}
         catch(error){
           const snapshot=await firebase.getDoc(item.target);
           const saved=snapshot.data();
           if(saved?.senderId!==uid||saved.text!==item.payload.text)throw error;
         }
         panel.previous.set(item.peer,item.payload.createdAt);
         item.status='sent';
       }catch{item.status='failed';}
     }));
     if(active()&&state.modal==='event-chat-share'&&state.selectedEvent===id)render();
   }
 }finally{
   panel.sending=false;
   if(active()&&state.modal==='event-chat-share'&&state.selectedEvent===id)render();
 }
}
function directQuote(message,community=false){
 const author=message?.senderId===me()?'Você':community?
   message?.senderName||member(message?.senderId)?.name||'Pessoa':state.chatTarget?.name||'Participante';
 return message?`<button type="button" class="btn btn-soft btn-small" style="display:block;text-align:left;white-space:normal;overflow-wrap:anywhere" data-action="jump-${community?'community':'direct'}-message" data-id="${esc(message.id)}"><strong>${esc(author)}</strong><br>${esc(message.deletedAt?'Mensagem apagada':short(message.text,120))}</button>`:'';
}
const MAX_PINNED_DIRECT_THREADS=3;
function pinnedDirectThreads(snapshot){
 return snapshot.exists()?snapshot.data().threadIds:[];
}
async function togglePinnedDirectThread(){
 const uid=me(),peer=state.chatTarget?.uid;
 if(!uid||!peer||state.chatMode!=='direct')return;
 const id=threadId(uid,peer);
 if(!state.threads.some(thread=>thread.id===id))return;
 await attempt(async()=>{
   const preference=ref('members',uid,'chatPreferences','pinned');
   const pinned=await firebase.runTransaction(db,async transaction=>{
     const ids=pinnedDirectThreads(await transaction.get(preference));
     if(!ids.includes(id)&&ids.length>=MAX_PINNED_DIRECT_THREADS)return null;
     const next=ids.includes(id)?ids.filter(item=>item!==id):[...ids,id];
     transaction.set(preference,{threadIds:next});
     return next.includes(id);
   });
   if(me()===uid)showToast(pinned===null?'Você pode fixar até três conversas.':pinned?'Conversa fixada.':'Conversa desafixada.');
 },'changingPinnedDirectThread');
}
function compareDirectThreads(a,b){
 const pinned=state.pinnedDirectThreads;
 const pinA=pinned.indexOf(a.id),pinB=pinned.indexOf(b.id);
 if(pinA>=0||pinB>=0)return (pinA<0?Infinity:pinA)-(pinB<0?Infinity:pinB);
 return Number(unreadThread(b.id))-Number(unreadThread(a.id))||
   (state.latestInboundAt.get(b.id)||b.createdAt||0)-(state.latestInboundAt.get(a.id)||a.createdAt||0);
}
function closeAllSavedDirectMessages(){
 const panel=state.allSavedDirect;
 state.allSavedDirect=null;
 for(const unsubscribe of panel?.unsubs||[])unsubscribe();
}
async function openAllSavedDirectMessages(){
 const uid=me();
 if(!uid)return;
 closeAllSavedDirectMessages();
 const panel={entries:[],query:'',limit:25,loading:true,partial:false,unsubs:[]};
 state.allSavedDirect=panel;
 render();
 const threads=state.threads.flatMap(thread=>{
   const peer=thread.participants?.find(id=>id!==uid);
   return peer?[{thread,peer}]:[];
 });
 const active=()=>me()===uid&&state.allSavedDirect===panel;
 const markers=[];
 for(let offset=0;offset<threads.length&&active();offset+=8){
   await Promise.all(threads.slice(offset,offset+8).map(async({thread,peer})=>{
     try{
       const snapshot=await firebase.getDocs(col('members',uid,'privateSaved',thread.id,'messages'));
       const name=member(peer)?.name||thread.names?.[peer]||'Pessoa';
       for(const doc of snapshot.docs)markers.push({threadId:thread.id,peer,name,id:doc.id});
     }catch{panel.partial=true;}
   }));
 }
 for(let offset=0;offset<markers.length&&active();offset+=8){
   await Promise.all(markers.slice(offset,offset+8).map(async marker=>{
     try{
       const source=firebase.doc(directMessagesCol(marker.threadId),marker.id);
       const snapshot=await firebase.getDoc(source);
       const message=snapshot.data();
       if(!active()||!message||message.deletedAt)return;
       const entry={...marker,text:message.text,createdAt:message.createdAt};
       panel.entries.push(entry);
       panel.unsubs.push(firebase.onSnapshot(source,update=>{
         if(!active())return;
         const current=update.data();
         if(!current||current.deletedAt)panel.entries=panel.entries.filter(item=>item!==entry);
         else if(entry.text===current.text)return;
         else entry.text=current.text;
         render();
       },()=>{
         if(!active())return;
         panel.entries=panel.entries.filter(item=>item!==entry);
         panel.partial=true;
         render();
       }));
     }catch{panel.partial=true;}
   }));
 }
 if(!active())return;
 panel.entries.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)||a.id.localeCompare(b.id));
 panel.loading=false;
 render();
}
function renderAllSavedDirectMessages(panel){
 const term=norm(panel.query);
 const results=panel.entries.filter(entry=>!term||norm(entry.name).includes(term)||norm(entry.text).includes(term));
 return `<section class="card form-stack" style="padding:16px" aria-labelledby="all-saved-direct-title">
 <div class="toggle-row" style="flex-wrap:wrap;justify-content:space-between">
 <h2 id="all-saved-direct-title">Mensagens salvas</h2>
 <button type="button" class="btn btn-outline btn-small" data-action="close-all-saved-direct">Voltar às conversas</button>
 </div>
 <label class="sr-only" for="all-saved-direct-search">Buscar por nome ou palavra</label>
 <input id="all-saved-direct-search" type="search" class="input" value="${esc(panel.query)}" maxlength="150" placeholder="Buscar por nome ou palavra">
 ${panel.loading?'<p class="mini muted" role="status">Carregando mensagens salvas…</p>':`
 ${panel.partial?'<p class="tip" role="status">Algumas mensagens salvas não puderam ser carregadas. <button type="button" class="text-action" data-action="open-all-saved-direct">Tentar novamente</button></p>':''}
 ${!results.length&&!panel.partial?`<p class="mini muted" role="status">${term?'Nenhuma mensagem encontrada.':'Nenhuma mensagem privada salva.'}</p>`:''}
 ${results.slice(0,panel.limit).map(entry=>`<article class="card" style="padding:12px;overflow-wrap:anywhere">
 <strong>${esc(entry.name)}</strong>
 <p>${esc(short(entry.text,180))}</p><p class="mini muted">${when(entry.createdAt)}</p>
 <button type="button" class="btn btn-soft btn-small" data-action="open-all-saved-direct-message" data-id="${esc(entry.id)}" data-value="${esc(entry.peer)}" ${state.openingDirect?'disabled':''}>Ir à mensagem</button>
 </article>`).join('')}
 ${results.length>panel.limit?'<button type="button" class="btn btn-outline" data-action="more-all-saved-direct">Ver mais mensagens</button>':''}`}
 </section>`;
}
const directMessageEditWindow=15*60*1000;
function canEditDirectMessage(message,at=now()){
 return Boolean(message&&!message.deletedAt&&message.senderId===me()&&Number.isFinite(message.createdAt)&&
   message.createdAt<=at&&at<message.createdAt+directMessageEditWindow);
}
function privateAudioAllowed(){
 return AUDIO_WEB&&Boolean(me()&&state.chatTarget?.uid&&privateAudioThread&&
   privateAudioThread===threadId(me(),state.chatTarget.uid));
}
async function privateAudioRequest(path,options={}){
 const headers=await mediaRequestHeaders(auth.currentUser,options.headers);
 return fetch(audioPilotOrigin+'/'+path,{
   ...options, cache:'no-store', headers
 });
}
async function reviewReportedAudio(form,id){
 if(!audioReviewPage||!auth.currentUser?.emailVerified||!/^[A-Za-z0-9_-]{1,180}$/.test(id))return;
 const user=auth.currentUser;
 const status=form.querySelector('[role=status]');
 const panel=form.querySelector('[data-review-player]');
 const previous=panel.querySelector('audio');
 if(previous){URL.revokeObjectURL(previous.src);privateMediaUrls.delete(previous.src);}
 panel.replaceChildren();
 const button=form.querySelector('button');
 button.disabled=true;
 status.textContent='Carregando áudio…';
 try{
   const response=await privateAudioRequest('_review/'+id);
   if(!response.ok)throw new Error('Áudio indisponível ou acesso restrito.');
   const audio=await response.blob();
   if(auth.currentUser!==user||!form.isConnected)return;
   panel.replaceChildren(uploadedMediaElement(audio,'audio','Áudio denunciado'));
   status.textContent='';
 }catch{
   if(form.isConnected)status.textContent='Áudio indisponível ou acesso restrito.';
 }finally{
   if(form.isConnected)button.disabled=false;
 }
}
function renderAudioReviewQueue(){
 const queue=audioReviewQueue;
 const history=queue?.status==='reviewed';
 const followup=queue?.status==='followup';
 return `<div class="form-stack">
 <div class="toggle-row">
 <button class="btn btn-soft" type="button" data-action="load-audio-review-queue" aria-pressed="${queue?.status==='pending'}" ${queue?.loading?'disabled':''}>Pendentes</button>
 <button class="btn btn-soft" type="button" data-action="load-audio-review-followup" aria-pressed="${followup}" ${queue?.loading?'disabled':''}>Acompanhamento</button>
 <button class="btn btn-soft" type="button" data-action="load-audio-review-history" aria-pressed="${history}" ${queue?.loading?'disabled':''}>Histórico</button>
 </div>
 ${queue?.loading?'<p role="status">Carregando denúncias…</p>':''}
 ${queue?.error?`<p role="status">${esc(queue.error)}</p>`:''}
 ${queue&&!queue.loading&&!queue.error&&!queue.items.length?`<p role="status">${history?'Nenhuma denúncia de áudio revisada.':followup?'Nenhum caso em acompanhamento.':'Nenhuma denúncia de áudio pendente.'}</p>`:''}
 ${queue?.items.map(item=>`<article class="card" style="padding:12px">
 <strong>${esc(item.reason)}</strong> <small>${esc(when(item.createdAt))}</small>
 ${item.details?`<p>${esc(item.details)}</p>`:''}
 ${history&&item.status==='resolved'?'<p><strong>Resolvido</strong></p>':''}
 ${history&&item.followupNote?`<p><strong>Nota interna</strong> ${esc(item.followupNote)}</p>`:''}
 ${history?`<p><strong>${esc(audioReviewDecisions[item.decision]||'Decisão não registrada')}</strong>
 ${item.reviewedAt?`<small>Revisada em ${esc(item.reviewedAt.toDate().toLocaleString('pt-BR'))}</small>`:''}</p>`:''}
 <form id="review-audio-item-form-${esc(item.id)}" data-audio-review-item class="form-stack">
 <button class="btn btn-outline btn-small" type="button" data-action="play-audio-review-item" data-id="${esc(item.id)}">Ouvir áudio denunciado</button>
 <p role="status" class="muted"></p><div data-review-player></div>
 ${followup?`<label class="field">Nota interna<textarea class="textarea" name="followupNote" maxlength="500">${esc(item.followupNote||'')}</textarea></label>
 <div class="toggle-row"><button class="btn btn-soft btn-small" type="submit" value="save">Salvar nota</button>
 <button class="btn btn-primary btn-small" type="submit" value="resolve">Marcar como resolvido</button></div>`:history?'':`<label class="field">Decisão
 <select class="select" name="decision" required><option value="">Escolher decisão</option>
 ${Object.entries(audioReviewDecisions).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>
 <button class="btn btn-soft btn-small" type="submit" ${state.busy?'disabled':''}>Concluir revisão</button>`}
 </form></article>`).join('')||''}
 ${(history||followup)&&queue.cursor?`<button class="btn btn-soft" type="button" data-action="load-more-audio-reviews">Ver mais casos</button>`:''}</div>`;
}
async function loadAudioReviewQueue(status='pending',cursor=null){
 const user=auth.currentUser;
 if(!audioReviewPage||!user||audioReviewQueue?.loading)return;
 const queue={status,loading:true,items:[],error:''};
 audioReviewQueue=queue;
 render();
 try{
   const statusFilter=status==='reviewed'?firebase.where('status','in',['reviewed','resolved'])
     :firebase.where('status','==',status==='followup'?'reviewed':status);
   const reports=firebase.query(col('reports'),statusFilter,
     firebase.where('targetType','==','privateMessage'),
     firebase.where('reason','in',audioReviewReasons.map(reason=>'áudio · '+reason)),firebase.limit(25),
     ...(status==='followup'?[firebase.where('decision','==','refer')]:[]),
     ...(cursor?[firebase.startAfter(cursor)]:[]));
   const snapshot=await firebase.getDocsFromServer(reports);
   if(auth.currentUser!==user||audioReviewQueue!==queue)return;
   queue.items=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}))
     .sort((a,b)=>status==='reviewed'?Number(b.reviewedAt?.toMillis?.()||0)-Number(a.reviewedAt?.toMillis?.()||0):b.createdAt-a.createdAt);
   queue.cursor=snapshot.docs.length===25?snapshot.docs.at(-1):null;
 }catch(error){
   if(audioReviewQueue===queue)queue.error=error.code==='permission-denied'
     ?'A fila está disponível apenas para a conta autorizada.':'Não foi possível carregar as denúncias. Tente novamente.';
 }finally{
   if(audioReviewQueue===queue){queue.loading=false;render();}
 }
}
async function refreshPrivateAudioPilot(id){
 if(!AUDIO_WEB||!auth.currentUser?.emailVerified)return;
 const user=auth.currentUser;
 privateAudioThread='';
 try{
   const response=await privateAudioRequest(id);
   if(!response.ok||(await response.json()).enabled!==true||auth.currentUser!==user||
      !state.chatTarget?.uid||id!==threadId(user.uid,state.chatTarget.uid))return;
   privateAudioThread=id;
   render();
 }catch{ /* O texto continua disponível. */ }
}
function selectedPrivateAudio(file){
 if(!privateAudioAllowed()||!file||typeof file==='string'||!file.name)return null;
 const type={'audio/x-m4a':'audio/mp4','audio/x-wav':'audio/wav'}[file.type]||file.type;
 if(!privateAudioTypes.has(type)||!file.size||file.size>10*1024*1024)throw new Error('Escolha um áudio compatível de até 10 MB.');
 return {file,type};
}
function voiceConversation(){
 return state.tab==='messages'&&state.chatMode==='direct'&&privateAudioAllowed()&&
   (!isMobileChatLayout()||state.mobileChatOpen)&&!state.allSavedDirect&&
   !state.blockedIds.includes(state.chatTarget.uid)?privateAudioThread:'';
}
function clearVoiceDraft(){
 const draft=voiceDraft;
 voiceDraft=null;
 if(!draft)return;
 clearTimeout(draft.timer);
 if(draft.recorder&&draft.recorder.state!=='inactive')draft.recorder.stop();
 draft.stream?.getTracks().forEach(track=>track.stop());
 if(draft.url)URL.revokeObjectURL(draft.url);
}
async function startVoiceRecording(button){
 const thread=voiceConversation();
 if(!thread||voiceDraft||state.busy)return;
 if(button.form?.elements.audioFile?.files?.length){
   showToast('Remova o arquivo anexado antes de gravar.',true);return;
 }
 const draft={thread,uid:me()};
 voiceDraft=draft;
 render();
 try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(voiceDraft!==draft||voiceConversation()!==thread||me()!==draft.uid){
     stream.getTracks().forEach(track=>track.stop());return;
   }
   draft.stream=stream;
   const mimeType=['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus']
     .find(type=>MediaRecorder.isTypeSupported(type));
   const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined);
   draft.recorder=recorder;
   const chunks=[];
   recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
   recorder.onerror=()=>{
     if(voiceDraft!==draft)return;
     clearVoiceDraft();showToast('A gravação foi interrompida. Tente novamente.',true);render();
   };
   recorder.onstop=()=>{
     clearTimeout(draft.timer);
     stream.getTracks().forEach(track=>track.stop());
     if(voiceDraft!==draft)return;
     const type=(recorder.mimeType||chunks[0]?.type||'').split(';')[0].toLowerCase();
     const file=new Blob(chunks,{type});
     if(!privateAudioTypes.has(type)||!file.size||file.size>10*1024*1024){
       clearVoiceDraft();showToast('Não foi possível preparar essa gravação. Tente novamente ou anexe um áudio.',true);render();return;
     }
     draft.audio={file,type};
     draft.url=URL.createObjectURL(file);
     render();
   };
   recorder.start();
   draft.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},60_000);
   render();
 }catch(error){
   if(voiceDraft!==draft)return;
   clearVoiceDraft();
   showToast(error.name==='NotAllowedError'?'Permita o acesso ao microfone para gravar.':'Não foi possível iniciar o microfone.',true);
   render();
 }
}
function voiceComposer(){
 if(voiceDraft?.url)return `<div class="chat-audio-field"><audio controls src="${esc(voiceDraft.url)}" aria-label="Prévia da gravação"></audio>
 <button type="button" class="btn btn-soft btn-small" data-action="discard-voice" aria-label="Descartar gravação de áudio">Descartar</button></div>`;
 if(voiceDraft)return `<div class="chat-audio-field"><span role="status">${voiceDraft.recorder?'Gravando por até 1 minuto…':'Aguardando o microfone…'}</span>
 ${voiceDraft.recorder?`<button type="button" class="btn btn-soft btn-small" data-action="stop-voice" aria-label="Parar gravação de áudio">Parar</button>`:''}
 <button type="button" class="btn btn-soft btn-small" data-action="discard-voice" aria-label="Cancelar gravação de áudio">Cancelar</button></div>`;
 return `${navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined'?`<button type="button" class="btn btn-soft" data-action="start-voice" aria-label="Gravar áudio" title="Gravar áudio">${icon('microphone')}</button>`:''}
 <label class="field chat-audio-field">Anexar áudio<input class="input" type="file" name="audioFile" accept="audio/*"></label>`;
}
async function sendPrivateAudio(thread,id,audio,text,replyTo){
 const caption=btoa(String.fromCharCode(...new TextEncoder().encode(text)));
 const response=await privateAudioRequest(thread+'/'+id,{
   method:'POST', body:audio.file, headers:{
     'content-type':audio.type,'x-audio-text':caption,
     ...(replyTo?{'x-audio-reply':replyTo}:{})
   }
 });
 if(response.ok)return;
 const details=await response.json();
 const error=new Error(details.message||'Não foi possível enviar o áudio.');
 if(details.code==='permission-denied')error.code=details.code;
 throw error;
}
async function discardPrivateAudio(conversation,id){
 try{return (await privateAudioRequest(conversation+'/'+id,{method:'DELETE'})).ok;}
 catch{return false;}
}
function privateAudioPlayback(id){
 return `<div data-private-audio><button type="button" class="btn btn-outline btn-small"
 data-action="load-private-audio" data-id="${esc(id)}">Ouvir mensagem de áudio</button>
 <p class="mini muted" role="status"></p></div>`;
}
async function loadPrivateAudio(button){
 const uid=me(), id=button.dataset.id, conversation=privateAudioThread;
 if(!privateAudioAllowed()||!/^[A-Za-z0-9_-]{1,180}$/.test(id||''))return;
 const panel=button.closest('[data-private-audio]');
 if(!panel)return;
 const status=panel.querySelector('[role=status]');
 button.disabled=true;
 status.textContent='Carregando áudio…';
 try{
   const response=await privateAudioRequest(conversation+'/'+id);
   if(!response.ok)throw new Error('Áudio indisponível.');
   const blob=await response.blob();
   if(me()!==uid||privateAudioThread!==conversation||!button.isConnected)return;
   const player=document.createElement('audio');
   player.controls=true;
   player.setAttribute('aria-label','Mensagem de áudio');
   player.src=URL.createObjectURL(blob);
   privateMediaUrls.add(player.src);
   panel.replaceChildren(player);
 }catch{
   if(button.isConnected){button.disabled=false;status.textContent='Não foi possível carregar o áudio.';}
 }
}

function renderMessages() {
 if(state.allSavedDirect)return renderAllSavedDirectMessages(state.allSavedDirect);
 const community=state.chatMode!=='direct';
 const global=state.chatMode==='global';
 const messages=chatMessages();
 const readingKey=community?communityReadingKey():'';
 const historyAnchor=community?(state.communityHistoryAnchor?.key===readingKey?state.communityHistoryAnchor.id:null):state.directHistoryAnchor;
 const anchor=messages.findIndex(message=>message.id===historyAnchor);
 const end=anchor<0?messages.length:Math.min(messages.length,Math.max(150,anchor+75));
 const start=Math.max(0,end-150);
 const visibleMessages=messages.slice(start,end);
 const previousLog=community?document.getElementById('chat-log'):null;
 const readingReady=state.communityReadSync?.ready!==false;
 const previousMarker=previousLog?.clientHeight&&previousLog.dataset.communityReading===readingKey&&previousLog.dataset.communityReadingReady===String(readingReady)?
   previousLog.querySelector('#community-new-messages')?.nextElementSibling?.dataset.communityMessage:null;
 const unread=community?(visibleMessages.find(message=>previousMarker&&message.id===previousMarker)||
   firstUnreadCommunityMessage(visibleMessages,readingKey)):null;
 const communitySearch=community&&state.communitySearch?.key===readingKey?state.communitySearch:null;
 const showingCommunitySaved=community&&state.communitySavedPanel===readingKey;
 const communitySaved=community?readCommunitySaved():null;
 const searching=community?communitySearch:state.chatTarget&&state.directSearch;
 const showingSaved=!community&&state.chatTarget&&state.directSavedLimit>0;
 const showingEvents=!community&&state.chatTarget&&state.directEventLimit>0;
 const showingLinks=!community&&state.chatTarget&&state.directLinksLimit>0;
 const matches=searching?(community?communitySearchResults(messages,searching.query):directSearchResults(messages,searching.query)):[];
 const title=global?'Comunidade global':community?(protectedLocalChat?'Comunidade local':`Comunidade de ${myLocation()}`):(state.chatTarget?.name||'Escolha uma pessoa');
 const blocked=!community&&state.blockedIds.includes(state.chatTarget?.uid);
 const activeThread=!community&&state.chatTarget?threadId(me(),state.chatTarget.uid):null;
 const originals=new Map(messages.map(message=>[message.id,message]));
 const reply=community?(state.communityReply?.key===readingKey?state.communityReply:null):state.directReply;
 const replying=blocked?null:originals.get(reply?.id);
 const savedDraft=community?null:readPrivateMessageDraft(privateMessageDraftKey());
 const draftKey=`message-form:${me()}:${community?(protectedLocalChat&&!global?`pilot:${pilotLocalRoom.id}`:state.chatMode):`direct:${state.chatTarget?.uid}`}`;
 const unreadOnly=state.directThreadFilter==='unread';
 const archiveOnly=state.directThreadFilter==='archived';
 const query=norm(state.directThreadSearch);
 const threads=state.threads.filter(thread=>isArchivedDirectThread(thread.id)===archiveOnly&&
   (!unreadOnly||unreadThread(thread.id))).sort(compareDirectThreads).flatMap(thread=>{
     const peer=thread.participants?.find(id=>id!==me());
     if(!peer)return [];
     const profile=member(peer);
     const name=profile?.name||thread.names?.[peer]||'Pessoa';
     return !query||norm(name).includes(query)?[{thread,peer,profile,name}]:[];
   });
 return `<div class="card chat-shell ${state.mobileChatOpen?'mobile-chat-open':''}">
 <div class="chat-list-search">
 <label class="sr-only" for="direct-thread-search">Buscar conversas pelo nome</label>
 <input class="input" style="width:100%" id="direct-thread-search" type="search" maxlength="100" autocomplete="off" placeholder="Buscar conversas pelo nome" value="${esc(state.directThreadSearch)}">
 <button type="button" class="btn btn-soft btn-small" style="margin-top:8px" data-action="open-all-saved-direct">Mensagens salvas</button>
 ${renderCommunityAttentionShortcut()}
 ${contactPilot.enabled?`<button type="button" class="btn btn-soft btn-small" style="margin-top:8px" data-action="open-contact-requests">Pedidos de contato${contactPilot.pending.length?` (${contactPilot.pending.length})`:''}</button>`:''}
 </div>
 <div class="chat-list"><h3 id="mobile-chat-list-title" tabindex="-1">Conversas</h3>
 <div class="toggle-row" style="flex-wrap:wrap;margin:8px 0" role="group" aria-label="Filtrar conversas privadas">
 <button class="btn ${unreadOnly||archiveOnly?'btn-outline':'btn-soft'} btn-small" data-action="filter-direct-threads" data-value="all" aria-pressed="${!unreadOnly&&!archiveOnly}">Todas</button>
 <button class="btn ${unreadOnly?'btn-soft':'btn-outline'} btn-small" data-action="filter-direct-threads" data-value="unread" aria-pressed="${unreadOnly}">Não lidas</button>
 <button class="btn ${archiveOnly?'btn-soft':'btn-outline'} btn-small" data-action="filter-direct-threads" data-value="archived" aria-pressed="${archiveOnly}">Arquivadas</button>
 </div>
 ${renderCommunityContact('global','Comunidade global','🌍')}
 ${renderCommunityContact('community','Comunidade local','📍')}
 ${query&&!threads.length?'<p class="mini muted" role="status">Nenhuma conversa encontrada neste filtro.</p>':''}
 ${!query&&archiveOnly&&!threads.length?'<p class="tip" role="status">Nenhuma conversa arquivada.</p>':''}
 ${!query&&unreadOnly&&!threads.length?'<p class="tip" role="status">Nenhuma conversa não lida.</p>':''}
 ${threads.map(({thread:t,peer:other,profile:p,name})=>{
 const isActive=!community&&state.chatTarget?.uid===other;
 const unread=unreadThread(t.id);
 return `<button class="chat-contact ${isActive?'active':''} ${unread?'chat-unread':''}" data-action="open-dm" data-id="${esc(other)}">${avatar(p||{avatar:'💬'})}<span>${state.pinnedDirectThreads.includes(t.id)?'<span aria-hidden="true">📌 </span><span class="sr-only">Fixada. </span>':''}${esc(short(name,19))}${directThreadMuted(t.id)?'<span aria-hidden="true"> 🔕</span><span class="sr-only"> Silenciada.</span>':''}</span>${unread?'<span class="unread-dot"><span class="sr-only">Não lida</span></span>':''}</button>`;
 }).join('')}
 <p class="tip" style="margin-top:25px;font-size:10px">Para começar uma nova conversa privada, encontre alguém em Explorar.</p>
 <button class="btn btn-soft btn-small" style="width:100%" data-action="explore">${icon('users')} Explorar</button></div>
 <div class="chat-panel ${community?'':'private-chat-panel'}"><div class="chat-panel-head"><div class="chat-mobile-navigation">
 <button type="button" class="circle-btn" aria-label="Voltar às conversas" id="mobile-chat-back" data-action="back-mobile-chats">‹</button>
</div>${avatar(community?{avatar:global?'🌍':'📍'}:member(state.chatTarget?.uid)||{avatar:'💬'})}<div class="chat-panel-identity"><strong>${esc(title)}</strong>${community?`<small>${global?'Para todos os membros do HobbyHub':'Mensagens públicas da sua cidade'}</small>`:''}</div> ${community?`<button type="button" class="circle-btn" id="toggle-community-search" aria-label="${communitySearch?'Fechar busca':'Buscar na conversa'}" aria-expanded="${Boolean(communitySearch)}" aria-controls="chat-log" data-action="toggle-community-search">${icon('search')}</button><button type="button" class="circle-btn" id="toggle-community-saved" aria-label="${showingCommunitySaved?'Fechar mensagens salvas':'Mensagens salvas'}" aria-expanded="${showingCommunitySaved}" aria-controls="chat-log" data-action="toggle-community-saved">${icon('bookmark')}</button>`:''}${!community&&state.chatTarget?`<button type="button" class="circle-btn" id="chat-options-toggle" aria-label="Opções da conversa" aria-expanded="${state.mobileChatOptions}" aria-controls="mobile-chat-options" data-action="toggle-mobile-chat-options">⋯</button>`:''}
 ${!community&&state.chatTarget?`<div id="mobile-chat-options" class="chat-options ${state.mobileChatOptions?'is-open':''}" ${state.mobileChatOptions?'':'hidden'} role="group" aria-label="Opções da conversa"><div class="chat-tools">
 <button class="btn btn-soft btn-small" data-action="toggle-direct-search" aria-expanded="${Boolean(searching)}">${searching?'Fechar busca':'Buscar na conversa'}</button>
 <button class="btn btn-soft btn-small" data-action="toggle-direct-links" aria-expanded="${Boolean(showingLinks)}">${showingLinks?'Fechar links':'Links compartilhados'}</button>
 <button type="button" class="btn btn-soft btn-small" data-action="toggle-shared-direct-events" aria-expanded="${Boolean(showingEvents)}">${showingEvents?'Fechar eventos':'Eventos compartilhados'}</button>
 <button class="btn btn-soft btn-small" data-action="toggle-direct-saved-panel" aria-expanded="${Boolean(showingSaved)}">${showingSaved?'Fechar salvas':'Mensagens salvas'}</button>
 </div>
 ${blockButton(state.chatTarget?.uid)}
 ${state.threads.some(thread=>thread.id===activeThread)?`<button class="btn btn-soft btn-small" data-action="toggle-pinned-direct-thread" ${state.changingPinnedDirectThread?'disabled':''}>${state.pinnedDirectThreads.includes(activeThread)?'Desafixar conversa':'Fixar conversa'}</button>`:''}
 ${state.threads.some(thread=>thread.id===activeThread)&&!isArchivedDirectThread(activeThread)&&!state.manualUnreadThreads.has(activeThread)?`<button class="btn btn-soft btn-small" data-action="mark-direct-unread" ${state.markingDirectUnread?'disabled':''}>Marcar como não lida</button>`:''}
 ${state.threads.some(thread=>thread.id===activeThread)?`<button class="btn btn-soft btn-small" data-action="toggle-direct-archive" ${state.changingDirectArchive?'disabled':''}>${isArchivedDirectThread(activeThread)?'Desarquivar conversa':'Arquivar conversa'}</button>`:''}
 ${state.threads.some(thread=>thread.id===activeThread)?`<button class="btn btn-soft btn-small" data-action="toggle-direct-mute" aria-expanded="${state.directMuteMenu===activeThread}" ${state.changingDirectMute?'disabled':''}>${directThreadMuted(activeThread)?'Reativar contador':'Silenciar conversa'}</button>`:''}
 ${activeThread&&state.directMuteMenu===activeThread&&!directThreadMuted(activeThread)?`<div class="toggle-row" style="flex-wrap:wrap" role="group" aria-label="Duração do silenciamento">
 ${[['1h','1 hora'],['8h','8 horas'],['manual','Até reativar manualmente']].map(([value,label])=>`<button type="button" class="btn btn-outline btn-small" data-action="set-direct-mute-duration" data-value="${value}" ${state.changingDirectMute?'disabled':''}>${label}</button>`).join('')}
 </div>`:''}
 </div>`:''}
 </div>
 ${searching?renderChatSearch(searching.query,matches.length,community):''}
 <div id="chat-log" class="chat-log" ${community?`data-community-${communitySearch||showingCommunitySaved?'search':'reading'}="${esc(readingKey)}" data-community-reading-ready="${readingReady}" data-community-history-anchor="${esc(historyAnchor||'')}"`:''}>${showingCommunitySaved?renderCommunitySavedMessages(messages,communitySaved):showingEvents?renderSharedDirectEvents(messages,state.directEventLimit):showingSaved?renderDirectSavedMessages(messages):showingLinks?renderDirectLinks(messages,state.directLinksLimit):searching?renderChatSearchMatches(matches,searching.limit,community):`
 ${!community&&start>0?`<button class="btn btn-soft" data-action="jump-direct-message" data-id="${esc(messages[Math.max(0,start-75)].id)}">Ver mensagens anteriores</button>`:''}
 ${messages.length?visibleMessages.map(m=>`${unread===m?'<div id="community-new-messages" class="community-new-messages">Novas mensagens</div>':''}<div ${community?`id="community-message-${esc(m.id)}" tabindex="-1" data-community-message="${esc(m.id)}" data-community-time="${communityMessagePosition(m).time}"`:`id="direct-message-${esc(m.id)}" tabindex="-1"`} class="chat-row ${m.senderId===me()?'mine':''}"><div class="chat-bubble">${!community&&m.deletedAt?`<em>Mensagem apagada</em>${privateAudioAllowed()&&m.audioAsset===true&&m.senderId===me()?'<button type="button" class="text-action" data-action="discard-private-audio" data-id="'+esc(m.id)+'">Limpar arquivo de áudio</button>':''}`:`${m.senderId!==me()&&community?`<small>${esc(communityMessageAuthor(m))}</small>`:''}${typeof m.replyTo==='string'&&m.replyTo&&m.replyTo!==m.id?(directQuote(originals.get(m.replyTo),community)||(community?'<small>Mensagem original indisponível</small>':'')):''}${community?esc(m.text):renderDirectMessageText(m.text,m.senderId!==me())}${!community&&privateAudioAllowed()&&m.audioAsset===true?privateAudioPlayback(m.id):''}<span style="display:block;text-align:right;font-size:9px;opacity:.65;margin-top:5px">${when(m.createdAt)}${!community&&m.editedAt?' · Editada':''}</span>${community?renderMessageMenu(m,`<button type="button" class="btn btn-soft btn-small" data-action="reply-community-message" data-id="${esc(m.id)}">Responder</button>${m.senderId!==me()&&member(m.senderId)?`<button type="button" class="btn btn-soft btn-small" data-action="mention-community-author" data-id="${esc(m.id)}">Mencionar</button>`:''}${communitySaveButton(m.id,communitySaved.has(m.id))}${m.senderId!==me()?reportButton('communityMessage',m.id,'mensagem'):''}`):renderDirectMessageMenu(m,blocked)}`}</div></div>`).join(''):`<div class="chat-empty"><span class="emoji">${community?'👋':'💌'}</span>${community?'Dê um oi à sua comunidade!':'Comece com uma mensagem simpática.'}</div>`}
 ${!community&&end<messages.length?`<button class="btn btn-soft" data-action="jump-direct-message" data-id="${esc(messages[Math.min(messages.length-1,end+10)].id)}">Ver mensagens seguintes</button><button class="btn btn-soft" data-action="latest-direct-messages">Ir para as mais recentes</button>`:''}`}</div>
 ${protectedLocalChat&&community&&!global?`<div class="chat-send" style="flex-wrap:wrap;align-items:center"><span class="mini muted">${pilotLocalRoom.id?`Sala ativa: ${esc(pilotLocalRoom.id)}. O acesso muda após aprovação.`:'Entre na sala da cidade informada no perfil.'}</span><button type="button" class="btn btn-soft btn-small" data-action="request-pilot-room">${pilotLocalRoom.id?'Solicitar troca de cidade':'Entrar na sala local'}</button></div>`:''}
 ${protectedLocalChat&&community&&!global&&pilotCityReview.allowed?`<div class="community-chat-navigation"><button type="button" class="btn btn-soft btn-small" data-action="open-pilot-city-review">Revisar trocas de cidade</button></div>`:''}
 ${community&&!communitySearch&&!showingCommunitySaved&&messages.length?`<div class="community-chat-navigation"><button type="button" class="btn btn-soft btn-small" data-action="latest-community-messages" aria-controls="chat-log">Ir para o fim ↓</button></div>`:''}
 ${replying?`<div class="chat-send" style="flex-wrap:wrap;align-items:center"><span class="mini muted">Respondendo a</span>${directQuote(replying,community)}<button type="button" class="btn btn-soft btn-small" data-action="cancel-${community?'community':'direct'}-reply">Cancelar resposta</button></div>`:''}
 ${blocked?'<div class="chat-send"><p class="tip">Você bloqueou novas mensagens nesta conversa.</p></div>':community||state.chatTarget?`<form id="message-form" data-draft="true" data-draft-key="${esc(draftKey)}" class="chat-send"><label class="sr-only" for="message-text">Mensagem</label><input class="input" id="message-text" name="message" value="${esc(savedDraft?.message||'')}" maxlength="1500" ${!community&&privateAudioAllowed()?'':'required'} placeholder="Escreva sua mensagem..."><button class="btn btn-primary" type="submit" aria-label="Enviar mensagem" ${state.busy?'disabled':''}>${icon('send')}</button>${!community&&privateAudioAllowed()?voiceComposer():''}</form>`:`<div class="chat-send"><button class="btn btn-soft" data-action="explore">Encontrar pessoas</button></div>`}</div></div>`;
}
function topicSelect(selected='Arte') {return `<select name="hobby" class="select" required>${TOPICS.map(t=>`<option value="${esc(t.name)}" ${selected===t.name?'selected':''}>${t.emoji} ${esc(t.name)}</option>`).join('')}</select>`;}
function modalWrap(title,content){
 const key=[state.modal,title,state.selectedPost,state.selectedGroup,state.selectedEvent,state.viewUser,state.pollDetail?.poll?.id].join('|');
 return `<div class="overlay" data-overlay="true"><section class="modal" data-view="${esc(key)}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1"><header class="modal-head"><h2>${esc(title)}</h2><button class="circle-btn" data-action="close" aria-label="Fechar">${icon('x')}</button></header>${content}</section></div>`;
}
function suggestedWelcomeGroups() {
 const interests=new Set((state.profile?.hobbies||[]).map(norm));
 const chosen=norm(state.welcomeHobby);
 return state.groups.filter(group=>!(group.members||[]).includes(me())&&(!chosen||norm(group.hobby)===chosen))
  .map(group=>({group,local:locate(group.location),shared:interests.has(norm(group.hobby))}))
  .sort((a,b)=>(Number(b.shared)*2+Number(b.local))-(Number(a.shared)*2+Number(a.local))).slice(0,3);
}
function renderFirstVisit() {
 const suggestions=suggestedWelcomeGroups();
 const hobbies=[...new Set(state.groups.map(group=>group.hobby).filter(hobby=>typeof hobby==='string'&&hobby))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const chosen=state.welcomeHobby,added=chosen&&state.profile?.hobbies?.some(hobby=>norm(hobby)===norm(chosen));
 const emptySuggestions=chosen
  ? '<p class="tip" role="status">Não há novas comunidades para este hobby.</p><button type="button" class="text-action" data-action="clear-welcome-hobby">Limpar filtro de hobby</button>'
  : '<p class="tip" role="status">Ainda não há novas comunidades sugeridas. Você pode explorar todas as comunidades ou ir ao feed.</p>';
 return modalWrap('Boas-vindas ao HobbyHub',`<p>Escolha um hobby para encontrar comunidades. Você também pode adicioná-lo ao seu perfil.</p>
 <label class="field">Explorar por hobby<select class="select" id="welcome-hobby"><option value="">Todos os hobbies</option>${hobbies.map(hobby=>`<option value="${esc(hobby)}" ${state.welcomeHobby===hobby?'selected':''}>${esc(hobby)}</option>`).join('')}</select></label>
 ${chosen?added?'<p class="mini muted" role="status">Este hobby está no seu perfil.</p>':`<div style="margin-top:10px"><button type="button" class="btn btn-outline btn-small" data-action="save-welcome-hobby" ${state.busy?'disabled':''}>Adicionar hobby ao perfil</button></div>`:''}
 <div class="form-stack" style="margin:14px 0">${suggestions.length?suggestions.map(({group,local,shared})=>`<article class="card" style="padding:12px"><button type="button" class="text-action" data-action="view-welcome-group" data-id="${esc(group.id)}">${esc(group.name)}</button><p class="mini muted" style="margin:4px 0">${esc(group.hobby)} · ${esc(group.location||'Online')}${local?' · Da sua cidade':''}${shared?' · Hobby em comum':''}</p></article>`).join(''):emptySuggestions}</div>
 <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-primary" data-action="welcome-discover-groups">Ver comunidades</button><button type="button" class="btn btn-ghost" data-action="tab" data-tab="home">Pular e ir ao feed</button></div>`);
}
function feedbackAvailable(event) {
 const dateInBrasilia=eventCheckinDay();
 return event?.cancelled!==true&&/^\d{4}-\d{2}-\d{2}$/.test(event?.date)&&event.date<dateInBrasilia;
}
function canRepeatEvent(event) {
 return feedbackAvailable(event)&&event.createdBy===me()
  && (!event.groupId||state.groups.find(group=>group.id===event.groupId)?.members?.includes(me()));
}
function renderEventQuestions(event){
 const data=state.eventDiscussion?.eventId===event.id?state.eventDiscussion:null;
 const questions=data?.questions||[];
 const organizer=event.createdBy===me()&&event.cancelled!==true;
 const items=questions.map(question=>{
   const pinned=question.id===data.pinned;
   return `<article class="card" id="event-question-${esc(question.id)}" tabindex="-1" style="padding:12px">${pinned?'<p class="eyebrow">Resposta fixada</p>':''}
   <strong>${esc(member(question.authorId)?.name||'Membro do HobbyHub')}</strong>
   <p class="post-copy" style="margin:6px 0">${esc(question.question)}</p>
   ${question.answer?`<p class="mini muted">Resposta do organizador</p><p class="post-copy" style="margin:6px 0">${esc(question.answer)}</p>`:''}
   ${organizer&&state.eventAnswerId===question.id?`<form id="event-answer-form" data-draft="true" data-draft-key="${esc('event-answer:'+event.id+':'+question.id)}" class="form-stack">
   <label class="field">Resposta<textarea class="textarea" name="answer" required maxlength="600">${esc(question.answer)}</textarea></label>
   <button class="btn btn-primary btn-small" type="submit" ${state.busy?'disabled':''}>Salvar resposta</button></form>`:organizer?`<div class="toggle-row" style="flex-wrap:wrap">
   <button class="text-action" data-action="answer-event-question" data-id="${esc(question.id)}">${question.answer?'Editar resposta':'Responder'}</button>
   ${question.answer?`<button class="text-action" data-action="${pinned?'unpin-event-question':'pin-event-question'}" data-id="${esc(question.id)}">${pinned?'Desafixar resposta':'Fixar resposta'}</button>`:''}</div>`:''}</article>`;
 }).join('');
 return `<section class="form-stack" style="margin:18px 0" aria-label="Perguntas do evento">
 <div class="section-head"><h3>Perguntas e respostas</h3><button class="text-action" data-action="refresh-event-questions">Atualizar</button></div>
 ${data?.error?`<p class="tip">${esc(data.error)}</p>`:data?.loading||!data?'<p class="tip">Carregando perguntas…</p>':items||'<p class="tip">Ainda não há perguntas sobre este evento.</p>'}
 ${event.cancelled===true?'':`<form id="event-question-form" data-draft="true" data-draft-key="${esc('event-question:'+event.id)}" class="form-stack">
 <label class="field">Sua pergunta<textarea class="textarea" name="question" required minlength="3" maxlength="400"></textarea></label>
 <button class="btn btn-primary btn-small" type="submit" ${state.busy?'disabled':''}>Enviar pergunta</button></form>`}</section>`;
}
async function loadEventQuestions(eventId,questionId=''){
 const uid=me();
 const data={eventId,loading:true,questions:[],pinned:'',error:''};
 state.eventDiscussion=data;
 try{
   const [list,pin]=await Promise.all([
     firebase.getDocs(firebase.query(col('events',eventId,'questions'),firebase.orderBy('createdAt','desc'),firebase.limit(30))),
     firebase.getDoc(ref('events',eventId,'discussion','pinned'))
   ]);
   const questions=list.docs.map(doc=>({...doc.data(),id:doc.id}));
   data.pinned=pin.data()?.questionId||'';
   if(data.pinned){
     const index=questions.findIndex(item=>item.id===data.pinned);
     if(index>=0)questions.unshift(questions.splice(index,1)[0]);
     else{
       const featured=await firebase.getDoc(ref('events',eventId,'questions',data.pinned));
       if(featured.exists())questions.unshift({...featured.data(),id:featured.id});
     }
   }
   if(questionId&&!questions.some(item=>item.id===questionId)){
     const linked=await firebase.getDoc(ref('events',eventId,'questions',questionId));
     if(linked.exists())questions.push({...linked.data(),id:linked.id});
   }
   data.questions=questions;
 }catch(error){data.error=friendlyError(error);}
 finally{
   data.loading=false;
   if(me()===uid&&state.eventDiscussion===data&&state.modal==='event-detail'&&state.selectedEvent===eventId){
     render();
     if(questionId){
       const target=document.getElementById('event-question-'+questionId);
       if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'});}
     }
   }
 }
}
function renderEventFeedback(event) {
 const organizer=event.createdBy===me(),eligible=canReviewEvent(event);
 if(!feedbackAvailable(event)||(!organizer&&!eligible))return '';
 const feedback=state.eventFeedback;
 if(feedback?.id!==event.id||feedback.loading)return '<p class="tip">Carregando avaliações…</p>';
 if(feedback.error)return `<p class="tip">${esc(feedback.error)}</p><button class="text-action" data-action="view-event" data-id="${esc(event.id)}">Tentar novamente</button>`;
 const mine=feedback.entries.find(entry=>entry.id===me());
 const present=feedback.entries.filter(entry=>entry.attended).length;
 const absent=feedback.entries.length-present;
 const comments=feedback.entries.filter(entry=>entry.comment);
 return `<section class="card" style="padding:16px;margin-top:16px" aria-label="Avaliação do encontro">
 <h3>Avaliação do encontro</h3>
 ${organizer?`<div><h4>Resumo privado</h4><p>${feedback.entries.length} ${feedback.entries.length===1?'resposta':'respostas'} · ${present} ${present===1?'declarou que compareceu':'declararam que compareceram'} · ${absent} ${absent===1?'declarou que não compareceu':'declararam que não compareceram'}</p>
 ${comments.length?`<ul style="padding-left:20px">${comments.map(entry=>`<li>${esc(entry.comment)}</li>`).join('')}</ul>`:''}</div>`:''}
 ${eligible?`<form id="event-feedback-form" data-draft="true" data-draft-key="${esc(`feedback:${me()}:${event.id}`)}" class="form-stack"><p class="tip">Suas respostas ficam disponíveis para você e para o organizador.</p>
 <label class="field">Você compareceu?<select name="attended" class="select" required><option value="">Selecione</option><option value="yes" ${mine?.attended===true?'selected':''}>Sim</option><option value="no" ${mine?.attended===false?'selected':''}>Não</option></select></label>
 <label class="field">O que podemos melhorar? (opcional)<textarea class="textarea" name="comment" maxlength="500">${esc(mine?.comment||'')}</textarea></label>
 <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>${mine?'Atualizar avaliação':'Enviar avaliação'}</button></form>`:''}</section>`;
}
function canManageGroup(group) {
 return Boolean(group&&(group.createdBy===me()||(group.members?.includes(me())&&state.groupRoles.get(group.id)==='active')));
}
function renderGroupModeration(group) {
 const role=group.members?.includes(me())?state.groupRoles.get(group.id):null;
 const ownRole=role==='pending'?`<p>Você recebeu um convite para moderar esta comunidade.</p><div class="toggle-row"><button class="btn btn-primary btn-small" data-action="accept-group-role" data-id="${esc(group.id)}">Aceitar convite</button><button class="btn btn-ghost btn-small" data-action="leave-group-role" data-id="${esc(group.id)}">Recusar</button></div>`
  :role==='active'?`<p>Você pode fixar publicações e remover conteúdo desta comunidade.</p><button class="btn btn-outline btn-small" data-action="leave-group-role" data-id="${esc(group.id)}">Deixar a moderação</button>`:'';
 const selected=state.moderationSelection?.groupId===group.id?state.moderationSelection:null;
 const candidates=(group.members||[]).filter(uid=>uid!==me());
 const ownerControls=group.createdBy===me()?`<h3>Moderação</h3>${candidates.length?`
  <label class="field">Membro da comunidade<select id="moderation-member" class="select" data-group="${esc(group.id)}"><option value="">Selecione um membro</option>${candidates.map(uid=>`<option value="${esc(uid)}" ${selected?.targetId===uid?'selected':''}>${esc(member(uid)?.name||`Membro ${uid.slice(0,6)}`)}</option>`).join('')}</select></label>
  ${!selected?'':selected.loading?'<p class="mini">Consultando função…</p>':selected.error?`<p class="tip">${esc(selected.error)}</p>`:
  selected.status?`<p class="mini">${selected.status==='active'?'Moderador ativo':'Convite pendente'}</p><button class="btn btn-outline btn-small" data-action="revoke-group-role">Revogar função ou convite</button>`:
  '<button class="btn btn-primary btn-small" data-action="invite-group-role">Convidar para moderar</button>'}`
  :'<p class="tip">Quando outra pessoa entrar no grupo, você poderá convidá-la para moderar.</p>'}`:'';
 return ownRole||ownerControls?`<section class="card" style="padding:16px;margin:14px 0" aria-label="Moderação da comunidade">${ownerControls}${ownRole}
 ${canManageGroup(group)?`<div class="toggle-row" style="flex-wrap:wrap"><button class="text-action" data-action="group-report-queue" data-id="${esc(group.id)}">Denúncias</button><button class="text-action" data-action="moderation-history" data-id="${esc(group.id)}">Histórico de moderação</button></div>`:''}</section>`:'';
}
function renderGroupReportQueue(group) {
 if(!canManageGroup(group))return modalWrap('Denúncias indisponíveis','<p>Você não tem acesso às denúncias deste grupo.</p>');
 const queue=state.moderationQueue?.groupId===group.id?state.moderationQueue:null;
 const pending=queue?.entries?.filter(entry=>entry.status==='pending');
 return modalWrap('Denúncias da comunidade',`<div class="form-stack">
 ${queue?.error?`<p class="tip">${esc(queue.error)}</p>`:!pending?'<p>Carregando denúncias…</p>':pending.length?pending.map(entry=>`
   <article class="card" style="padding:12px"><strong>${entry.targetType==='comment'?'Comentário':'Publicação'}</strong>
   <p>${esc(entry.text)}</p><p class="mini">Motivo: ${esc(entry.reason)}</p>${entry.details?`<p class="mini">${esc(entry.details)}</p>`:''}
   <div class="toggle-row" style="flex-wrap:wrap"><button class="btn btn-outline btn-small" data-action="keep-group-report" data-id="${esc(entry.id)}">Manter conteúdo</button>
   <button class="btn btn-primary btn-small" data-action="remove-group-report" data-id="${esc(entry.id)}">Retirar com motivo</button></div></article>`).join(''):'<p class="tip">Nenhuma denúncia pendente nesta comunidade.</p>'}
 <button class="text-action" data-action="view-group" data-id="${esc(group.id)}">Voltar à comunidade</button></div>`);
}
function renderModerationHistory(group) {
 const history=state.moderationHistory;
 if(!canManageGroup(group))return modalWrap('Histórico indisponível','<p>Você não tem mais acesso ao histórico deste grupo.</p>');
 const entries=history?.groupId===group.id?history.entries:null;
 const list=history?.error?`<p class="tip">${esc(history.error)}</p>`:!entries?'<p>Carregando histórico…</p>':entries.length?entries.map(entry=>{
   const date=entry.removedAt?.toDate?.();
   const who=member(entry.removedBy)?.name||'Moderador da comunidade';
   const stamp=date?date.toLocaleString('pt-BR'):'';
   const isComment=Boolean(entry.commentId);
   const label=isComment?'Comentário':'Publicação';
   const stateLabel=entry.restoredAt?(isComment?'restaurado':'restaurada'):(isComment?'retirado':'retirada');
   const canRestore=group.createdBy===me()&&!entry.restoredAt;
   const postVisible=!isComment||state.posts.some(post=>post.id===entry.postId);
   return `<article class="card" style="padding:12px"><strong>${label} ${stateLabel}</strong>
   <p>${esc(short(isComment?entry.comment?.text:entry.post?.content,220))}</p><p class="mini">Motivo: ${esc(entry.reason)}</p>
   <p class="mini muted">${esc(who)}${stamp?` · ${esc(stamp)}`:''}</p>
   ${canRestore?(postVisible?`<button class="btn btn-outline btn-small" data-action="restore-group-post" data-id="${esc(entry.id)}">Restaurar ${label.toLowerCase()}</button>`:'<p class="tip">Restaure a publicação antes de restaurar este comentário.</p>'):''}</article>`;
 }).join(''):'<p class="tip">Nenhum conteúdo foi retirado pela moderação.</p>';
 return modalWrap('Histórico de moderação',`<div class="form-stack">${list}<button class="text-action" data-action="view-group" data-id="${esc(group.id)}">Voltar à comunidade</button></div>`);
}
const pollOptions=['a','b','c','d'];
const pollClosed=poll=>poll.endsAt.toMillis()<=now();
const pollDeadline=poll=>poll.endsAt.toDate().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
const pollMember=groupId=>state.groups.some(group=>group.id===groupId&&group.members?.includes(me()));
function renderGroupPolls(){
 const groupId=state.selectedGroup;
 if(!pollMember(groupId))return modalWrap('Enquetes','<p>Entre na comunidade para acompanhar as enquetes.</p>');
 const group=state.groups.find(item=>item.id===groupId);
 const data=state.groupPolls?.groupId===groupId?state.groupPolls:null;
 const entries=data?.entries;
 const list=entries?.map(poll=>`<div class="card" style="padding:13px">
 <button class="text-action" data-action="view-poll" data-id="${esc(poll.id)}">${esc(poll.question)}</button>
 <p class="mini muted">${pollClosed(poll)?'Encerrada':'Aberta até '+esc(pollDeadline(poll))}</p></div>`).join('');
 return modalWrap('Enquetes da comunidade',`<div class="form-stack">
 ${canManageGroup(group)?'<button class="btn btn-primary btn-small" data-action="create-poll">Criar enquete</button>':''}
 ${data?.error?`<p class="tip">${esc(data.error)}</p>`:entries?list||'<p class="tip">Ainda não há enquetes nesta comunidade.</p>':'<p class="tip">Carregando enquetes…</p>'}
 <button class="text-action" data-action="view-group" data-id="${esc(groupId)}">Voltar à comunidade</button></div>`);
}
function canDraftPollEvent(detail){
 if(!detail||detail.loading||!detail.totals||!pollClosed(detail.poll)||!pollMember(detail.groupId))return false;
 return canManageGroup(state.groups.find(group=>group.id===detail.groupId));
}
function pollEventTitle({poll,totals}){
 const options=pollOptions.filter(key=>poll.options[key]);
 const highest=Math.max(0,...options.map(key=>totals[key]));
 const winners=options.filter(key=>totals[key]===highest);
 return highest>0&&winners.length===1?poll.options[winners[0]]:'';
}
function renderPoll(){
 const detail=state.pollDetail;
 if(!detail||!pollMember(detail.groupId))return modalWrap('Enquete indisponível','<p>Entre na comunidade para acessar esta enquete.</p>');
 const {poll,choice,totals,error,loading}=detail;
 const closed=pollClosed(poll);
 const options=pollOptions.filter(key=>poll.options[key]);
 const total=totals?options.reduce((sum,key)=>sum+totals[key],0):0;
 const items=options.map(key=>`<div class="card" style="padding:13px">
 <strong>${esc(poll.options[key])}</strong>
 ${totals?`<p class="mini muted">${totals[key]} ${totals[key]===1?'voto':'votos'} · ${total?Math.round(100*totals[key]/total):0}%</p>`:''}
 ${closed?'':`<button class="btn btn-outline btn-small" data-action="vote-poll" data-id="${key}" ${choice===key||loading||state.busy?'disabled':''}>${choice===key?'Seu voto':choice?'Mudar para esta opção':'Votar nesta opção'}</button>`}</div>`).join('');
 return modalWrap(poll.question,`<div class="form-stack">
 <p class="mini muted">${closed?'Encerrada em':'Aberta até'} ${esc(pollDeadline(poll))}</p>
 ${items}
 ${canDraftPollEvent(detail)?'<button class="btn btn-primary btn-small" data-action="event-from-poll">Criar evento a partir da enquete</button>':''}
 ${error?`<p class="tip">${esc(error)}</p>`:loading?'<p class="tip">Carregando votação…</p>':totals?`<p class="mini muted">${total} ${total===1?'voto':'votos'}</p>`:'<p class="tip">Os resultados aparecem depois que você votar ou quando a enquete encerrar.</p>'}
 <div class="toggle-row"><button class="text-action" data-action="group-polls" data-id="${esc(detail.groupId)}">Voltar às enquetes</button>
 <button class="text-action" data-action="view-poll" data-id="${esc(poll.id)}">Atualizar</button></div></div>`);
}
async function loadGroupPolls(groupId){
 const data={groupId,entries:null,error:''};
 state.groupPolls=data;
 try{
   const list=firebase.query(col('groups',groupId,'polls'),firebase.orderBy('createdAt','desc'));
   const result=await firebase.getDocs(list);
   data.entries=result.docs.map(doc=>({...doc.data(),id:doc.id}));
 }catch(error){data.error=friendlyError(error);}
 if(state.groupPolls===data&&state.modal==='group-polls')render();
}
async function openPoll(groupId,poll){
 const detail={groupId,poll,choice:null,totals:null,loading:true,error:''};
 const uid=me(),path=['groups',groupId,'polls',poll.id];
 state.pollDetail=detail;
 openModal('poll-detail');
 try{
   const vote=await firebase.getDoc(ref(...path,'votes',uid));
   if(state.pollDetail!==detail||me()!==uid||!pollMember(groupId))return;
   detail.choice=vote.data()?.option||null;
   if(detail.choice||pollClosed(poll)){
     const tally=ref(...path,'totals','main');
     detail.totals=await firebase.runTransaction(db,async transaction=>(await transaction.get(tally)).data());
   }
 }catch(error){detail.error=friendlyError(error);}
 finally{
   detail.loading=false;
   if(state.pollDetail===detail&&state.modal==='poll-detail')render();
 }
}
function renderCommunityMute(groupId){
 if(!state.mutedCommunitiesLoaded)return '';
 const muted=state.mutedCommunityIds.has(groupId);
 return `<button class="btn btn-outline btn-small" data-action="toggle-community-notices" data-id="${esc(groupId)}"
 aria-label="${muted?'Reativar avisos':'Silenciar avisos'} desta comunidade">${icon('bell')} ${muted?'Reativar avisos':'Silenciar avisos'}</button>`;
}
const productFeedbackKinds={problem:'Problema',suggestion:'Sugestão'};
const productFeedbackStatuses={new:'Novo','in-review':'Em análise',resolved:'Resolvido'};
const feedbackResolutionChoices={helped:'Sim', 'needs-help':'Ainda preciso de ajuda'};
function renderMyProductFeedback(){
 const entries=state.myProductFeedback;
 return modalWrap('Meus feedbacks',`<div class="form-stack">${!entries?'<p class="tip">Carregando seus feedbacks…</p>':entries.length?entries.map(item=>`<article class="card" style="padding:12px">
 <div class="toggle-row"><strong>${productFeedbackKinds[item.category]||'Feedback'}</strong><span class="pill">${productFeedbackStatuses[item.status]||'Novo'}</span></div>
 <p class="post-copy" style="margin:6px 0">${esc(short(item.message,145))}</p>
 <button class="text-action" data-action="view-my-feedback" data-id="${esc(item.id)}">Ver feedback</button></article>`).join(''):'<p class="tip">Você ainda não enviou feedback.</p>'}</div>`);
}
function openMyProductFeedback(id){
 if(!state.myProductFeedback?.some(item=>item.id===id))return;
 state.selectedFeedbackId=id;
 openFeedbackSupplements(id,'my-feedback-detail');
}
function feedbackSupplementsRef(id){
 return firebase.collection(db,'artifacts',PROJECT,'productFeedback',id,'supplements');
}
function openFeedbackSupplements(id,modal){
 state.feedbackSupplements={id,modal,entries:[],last:null,more:true,loading:false,error:''};
 openModal(modal);
 if(firebase?.getDocs)void loadFeedbackSupplements();
}
async function loadFeedbackSupplements(){
 const detail=state.feedbackSupplements,uid=me();
 if(!detail||detail.loading||!detail.more||!uid||state.modal!==detail.modal)return;
 if(detail.modal==='feedback-admin-detail'&&!state.feedbackAdmin)return;
 detail.loading=true;detail.error='';render();
 try{
   const filters=[firebase.orderBy('createdAt','desc'),firebase.limit(20)];
   if(detail.last)filters.push(firebase.startAfter(detail.last));
   const result=await firebase.getDocs(firebase.query(feedbackSupplementsRef(detail.id),...filters));
   if(me()!==uid||state.feedbackSupplements!==detail)return;
   for(const doc of result.docs){
     if(!detail.entries.some(item=>item.id===doc.id))detail.entries.push({...doc.data(),id:doc.id});
   }
   detail.last=result.docs.at(-1)||detail.last;
   detail.more=result.docs.length===20;
 }catch(error){detail.error=friendlyError(error);}
 finally{
   detail.loading=false;
   if(state.feedbackSupplements===detail&&state.modal===detail.modal)render();
 }
}
function renderFeedbackSupplements(){
 const detail=state.feedbackSupplements;
 if(!detail)return '';
 return `<section class="form-stack" aria-label="Complementos"><strong>Complementos</strong>
 ${detail.entries.map(item=>`<article class="card" style="padding:12px"><small>${item.createdAt?esc(new Date(item.createdAt.toMillis()).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})):'Aguardando data de envio'}</small>
 <p class="post-copy" style="margin:4px 0 0">${esc(item.message)}</p></article>`).join('')}
 ${detail.error?`<p class="tip">${esc(detail.error)}</p>`:detail.loading?'<p class="tip">Carregando complementos…</p>':detail.entries.length?'':'<p class="tip">Nenhum complemento ainda.</p>'}
 ${detail.more&&!detail.loading?`<button class="text-action" data-action="load-feedback-supplements">${detail.error?'Tentar novamente':'Ver mais complementos'}</button>`:''}</section>`;
}
function hasFeedbackAdminRole(){
 return Boolean(state.feedbackAdminRole?.active===true&&state.user?.email&&state.user.email===state.feedbackAdminRole.email);
}
function updateFeedbackAdminAccess(){
 state.feedbackAdmin=hasFeedbackAdminRole()&&state.user.emailVerified===true;
 if(!state.feedbackAdmin)state.productFeedbackQueue=null;
}
async function loadProductFeedback(){
 const queue=state.productFeedbackQueue,uid=me();
 if(!queue||queue.loading||!state.feedbackAdmin||!queue.more)return;
 queue.loading=true;queue.error='';render();
 try{
   const filters=queue.category==='attention'
     ?[firebase.where('status','==','resolved'),firebase.where('resolutionChoice','==','needs-help')]
     :queue.category==='supplements'?[firebase.where('hasUnreadSupplements','==',true)]
     :[firebase.orderBy('createdAt','desc')];
   filters.push(firebase.limit(40));
   if(queue.last)filters.push(firebase.startAfter(queue.last));
   const entries=await firebase.getDocs(firebase.query(firebase.collection(db,'artifacts',PROJECT,'productFeedback'),...filters));
   if(me()!==uid||state.productFeedbackQueue!==queue)return;
   queue.entries.push(...entries.docs.map(doc=>({...doc.data(),id:doc.id})));
   queue.last=entries.docs.at(-1)||queue.last;
   queue.more=entries.docs.length===40;
 }catch(error){queue.error=friendlyError(error);}
 finally{
   queue.loading=false;
   if(state.productFeedbackQueue===queue&&state.modal==='product-feedback-admin')render();
 }
}
function resetProductFeedbackQueue(category=''){
 state.productFeedbackQueue={entries:[],category,last:null,more:true,loading:false,error:''};
}
function feedbackNeedsAttention(item){
 return item?.status==='resolved'&&item.resolutionChoice==='needs-help';
}
function renderFeedbackResolution(item){
 return item.resolution
   ?`<div><strong>Resposta da equipe</strong><p class="post-copy" style="margin:0">${esc(item.resolution)}</p></div>`:'';
}
function renderFeedbackResolutionChoice(item){
 const choice=Object.hasOwn(feedbackResolutionChoices,item.resolutionChoice)&&feedbackResolutionChoices[item.resolutionChoice];
 return choice?`<p class="tip">Resposta do autor: ${choice}</p>`:'';
}
async function answerFeedbackResolution(id,choice){
 await attempt(async()=>{
   const uid=me(),item=state.myProductFeedback?.find(entry=>entry.id===id);
   if(!uid||state.modal!=='my-feedback-detail'||state.selectedFeedbackId!==id||
      item?.status!=='resolved'||!item.resolution||item.resolutionChoice||
      !Object.hasOwn(feedbackResolutionChoices,choice))return;
   const target=firebase.doc(db,'artifacts',PROJECT,'productFeedback',id);
   await firebase.runTransaction(db,async transaction=>{
     const current=(await transaction.get(target)).data();
     if(current?.authorId!==uid||current.status!=='resolved'||current.resolutionChoice||
        !current.reviewedAt?.isEqual(item.reviewedAt)){
       throw new Error('O feedback foi atualizado. Confira o estado atual e tente novamente.');
     }
     transaction.update(target,{resolutionChoice:choice});
   });
   if(me()===uid)showToast('Sua resposta foi registrada.');
 });
}
function renderProductFeedbackAdmin(){
 if(!state.feedbackAdmin)return modalWrap('Painel de feedback','<p>Este painel é restrito à administração.</p>');
 const queue=state.productFeedbackQueue;
 const attention=queue?.category==='attention';
 const supplements=queue?.category==='supplements';
 const entries=queue?.entries.filter(item=>attention?feedbackNeedsAttention(item):supplements?item.hasUnreadSupplements===true:!queue.category||item.category===queue.category)||[];
 return modalWrap('Painel de feedback',`<div class="form-stack">
 <div class="filters" role="group" aria-label="Filtrar feedback">${[['','Todos'],['problem','Problemas'],['suggestion','Sugestões'],['attention','Precisa de atenção'],['supplements','Novos complementos']].map(([id,label])=>`<button class="filter ${queue?.category===id?'active':''}" data-action="product-feedback-category" data-value="${id}" aria-pressed="${queue?.category===id}">${label}</button>`).join('')}</div>
 ${attention||supplements?`<button class="text-action" data-action="refresh-feedback-queue" ${queue.loading||state.busy?'disabled':''}>Atualizar fila</button>`:''}
 ${entries.map(item=>`<article class="card form-stack" style="padding:14px">
 <div class="toggle-row"><strong>${productFeedbackKinds[item.category]||'Feedback'}</strong><small>${when(item.createdAt?.toMillis?.())}</small></div>
 <p class="post-copy" style="margin:0">${esc(item.message)}</p>
 ${renderFeedbackResolution(item)}
 ${renderFeedbackResolutionChoice(item)}
 <button class="text-action" data-action="view-admin-feedback-detail" data-id="${esc(item.id)}">Ver complementos</button>
 ${supplements?'':attention?`<button class="btn btn-primary btn-small" data-action="resume-feedback-review" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>Retomar análise</button>`:queue.resolutionId===item.id&&item.status!=='resolved'?`<form id="product-feedback-resolution-form" data-draft="true" data-draft-key="feedback-resolution-${esc(item.id)}" class="form-stack">
 <label class="field">Resposta da equipe (opcional)<textarea class="input" id="feedback-resolution-text" name="resolution" maxlength="600" rows="3"></textarea></label>
 <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Marcar como resolvido</button>
 <button class="btn btn-outline" type="button" data-action="cancel-feedback-resolution" ${state.busy?'disabled':''}>Cancelar</button>
 </form>`:`<label class="field">Estado<select class="select" id="feedback-status-${esc(item.id)}" data-feedback-status="${esc(item.id)}" ${state.busy?'disabled':''}>
 ${Object.entries(productFeedbackStatuses).map(([id,label])=>`<option value="${id}" ${item.status===id?'selected':''}>${label}</option>`).join('')}
 </select></label>`}</article>`).join('')}
 ${queue?.error?`<p class="tip">${esc(queue.error)}</p>`:queue?.loading?'<p class="tip">Carregando feedback…</p>':entries.length?'':supplements?'<p class="tip">Nenhum complemento novo.</p>':attention?'<p class="tip">Nenhum feedback precisa de atenção nesta lista.</p>':'<p class="tip">Nenhum item para exibir.</p>'}
 ${queue?.more?`<button class="btn btn-outline btn-small" data-action="load-product-feedback" ${queue.loading?'disabled':''}>${queue.error?'Tentar novamente':'Carregar mais'}</button>`:''}</div>`);
}
async function markFeedbackSupplementsRead(){
 await attempt(async()=>{
   const queue=state.productFeedbackQueue,detail=state.feedbackSupplements,uid=me();
   if(!uid||!state.feedbackAdmin||state.modal!=='feedback-admin-detail'||!detail)return;
   const entry=queue?.entries.find(item=>item.id===detail.id);
   if(!entry?.hasUnreadSupplements||!detail.entries.some(item=>item.id===entry.lastSupplementId))return;
   const target=firebase.doc(db,'artifacts',PROJECT,'productFeedback',entry.id);
   const current=await firebase.runTransaction(db,async transaction=>{
     const item=(await transaction.get(target)).data();
     if(item?.hasUnreadSupplements&&item.lastSupplementId===entry.lastSupplementId){
       transaction.update(target,{hasUnreadSupplements:false});
       return {hasUnreadSupplements:false,lastSupplementId:item.lastSupplementId};
     }
     return {hasUnreadSupplements:item?.hasUnreadSupplements===true,lastSupplementId:item?.lastSupplementId};
   });
   if(me()!==uid||state.productFeedbackQueue!==queue||state.feedbackSupplements!==detail||state.modal!==detail.modal)return;
   Object.assign(entry,current);
   if(current.hasUnreadSupplements){
     openFeedbackSupplements(entry.id,detail.modal);
     showToast('Chegou outro complemento. Confira antes de marcar como lidos.');
   }else{
     showToast('Complementos marcados como lidos.');
   }
 });
}
async function resumeFeedbackReview(id){
 await attempt(async()=>{
   const queue=state.productFeedbackQueue,uid=me();
   if(!state.feedbackAdmin||state.modal!=='product-feedback-admin'||queue?.category!=='attention'||
      !feedbackNeedsAttention(queue.entries.find(item=>item.id===id)))return;
   const target=firebase.doc(db,'artifacts',PROJECT,'productFeedback',id);
   const resumed=await firebase.runTransaction(db,async transaction=>{
     if(!feedbackNeedsAttention((await transaction.get(target)).data()))return false;
     transaction.update(target,{status:'in-review',reviewedAt:firebase.serverTimestamp(),reviewedBy:uid});
     return true;
   });
   if(me()!==uid||state.productFeedbackQueue!==queue)return;
   queue.entries=queue.entries.filter(item=>item.id!==id);
   showToast(resumed?'Análise retomada.':'Este feedback já saiu da fila.');
 });
}
async function updateProductFeedbackStatus(id,status,resolution=''){
 await attempt(async()=>{
   const queue=state.productFeedbackQueue,uid=me();
   if(!state.feedbackAdmin||state.modal!=='product-feedback-admin'||!Object.hasOwn(productFeedbackStatuses,status))return;
   const entry=queue?.entries.find(item=>item.id===id);
   if(!entry||entry.status===status)return;
   if(resolution.length>600)throw new Error('A resposta pode ter até 600 caracteres.');
   await firebase.updateDoc(firebase.doc(db,'artifacts',PROJECT,'productFeedback',id),{
     status,reviewedAt:firebase.serverTimestamp(),reviewedBy:uid,
     ...(status==='resolved'?{resolution,resolutionChoice:''}:{})
   });
   if(me()!==uid||state.productFeedbackQueue!==queue)return;
   entry.status=status;
   if(status==='resolved'){
     entry.resolution=resolution;
     entry.resolutionChoice='';
     if(queue.resolutionId===id){
       const input=document.getElementById('feedback-resolution-text');
       if(input)input.value='';
       state.drafts.delete('feedback-resolution-'+id);
       queue.resolutionId=null;
     }
   }
   showToast('Estado do feedback atualizado.');
 });
}
// Add new entries first, with a unique ID for each update.
const productNews=[
 {id:'legal-2026-12-11',date:'2026-12-11',title:'Termos de Uso e Política de Privacidade atualizados',
  summary:'Atualizamos as informações sobre fotos, vídeos, áudios, notificações, HobbyHub Now e proteção de crianças e adolescentes. Os mecanismos de aferição de idade e de vinculação com responsáveis ainda estão em preparação.',
  links:[{href:'./termos.html',label:'Ler os Termos de Uso'},{href:'./privacidade.html',label:'Ler a Política de Privacidade'}]},
 {id:'feedback-responses',date:'2026-11-23',title:'Respostas da equipe aos feedbacks',
  summary:'Ao resolver um feedback, a equipe pode deixar uma resposta privada. Se houver uma resposta, você pode abri-la pelo aviso no sino.',
  action:'my-product-feedback',label:'Abrir meus feedbacks'}
];
const productNewsDate=new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'UTC'});
function renderProductNews(){
 return modalWrap('Novidades',`<div class="form-stack">${productNews.map(item=>`<article class="card form-stack" style="padding:14px">
 <time class="muted" datetime="${esc(item.date)}">${productNewsDate.format(new Date(item.date))}</time>
 <strong>${esc(item.title)}</strong><p class="post-copy" style="margin:0">${esc(item.summary)}</p>
 ${item.action?`<button class="text-action" data-action="${esc(item.action)}">${esc(item.label)}</button>`:''}
 ${item.links?.map(link=>`<a class="text-action" href="${esc(link.href)}">${esc(link.label)}</a>`).join('')||''}
 </article>`).join('')}</div>`);
}
function renderPostComment(comment,belongsToGroup,canModerate){
 const id=esc(comment.id),own=Boolean(me()&&comment.userId===me());
 const editor=state.commentEditor?.id===comment.id?state.commentEditor:null;
 const saved=state.savedComments.has(savedCommentKey(state.selectedPost,comment.id));
 return `<div class="comment" id="post-comment-${id}" tabindex="-1">${avatar({avatar:member(comment.userId)?.avatar||'💬'})}
 <div class="comment-body"><strong>${esc(member(comment.userId)?.name||comment.userName||'Pessoa')}</strong>
 ${own&&editor?.editing?`<form id="edit-comment-form" data-draft="true" data-draft-key="edit-comment:${esc(state.selectedPost)}:${id}" class="form-stack">
 <label class="field">Texto do comentário<textarea id="edit-comment-text" class="textarea" name="text" required maxlength="800">${esc(comment.text)}</textarea></label>
 <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="text-action" data-action="close-comment-options">Cancelar</button>
 <button type="submit" class="btn btn-primary btn-small" ${state.busy?'disabled':''}>Salvar alterações</button></div></form>`:`<p>${esc(comment.text)}</p>`}
 <small>${when(comment.createdAt)}${comment.editedAt?' · Editado':''}</small>
 ${!comment.parentId?` <button class="text-action" data-action="reply-to-comment" data-id="${id}">Responder</button>`:''}
 ${belongsToGroup&&!own?` <button class="text-action" data-action="report-group-comment" data-id="${id}">Denunciar comentário</button>`:''}
 ${editor&&!editor.editing?`<div class="toggle-row" style="flex-wrap:wrap">
 <button class="text-action" data-action="toggle-saved-comment" data-id="${id}" ${state.busy?'disabled':''}>${saved?'Remover dos salvos':'Salvar comentário'}</button>
 <button class="text-action" data-action="copy-comment-link" data-id="${id}">Copiar link do comentário</button>
 ${own?`<button class="text-action" data-action="edit-comment" data-id="${id}">Editar comentário</button>`:''}
 ${own?`<button class="text-action" data-action="${canModerate?'moderate-comment':'delete-comment'}" data-id="${id}">${canModerate?'Remover comentário com motivo':'Excluir comentário'}</button>`:''}</div>`:''}</div>
 ${me()?`<button class="post-action" data-action="comment-options" data-id="${id}" aria-label="Opções do comentário" aria-expanded="${Boolean(editor)}">⋯</button>`:''}
 ${!own&&canModerate?`<button data-action="moderate-comment" data-id="${id}" aria-label="Remover comentário com motivo">${icon('trash')}</button>`:''}
 </div>`;
}
function renderCommentThreads(belongsToGroup,canModerate){
 const byParent=new Map(),roots=new Set(state.comments.filter(item=>!item.parentId).map(item=>item.id));
 for(const comment of state.comments){
   if(!comment.parentId)continue;
   if(!byParent.has(comment.parentId))byParent.set(comment.parentId,[]);
   byParent.get(comment.parentId).push(comment);
 }
 const replies=parent=>{
   const entries=byParent.get(parent),canCollapse=entries.length>=3;
   const expanded=!canCollapse||state.expandedCommentReplies.has(parent);
   const regionId='comment-replies-'+esc(parent);
   return `${canCollapse?`<button class="text-action" data-action="toggle-comment-replies" data-id="${esc(parent)}" aria-controls="${regionId}" aria-expanded="${expanded}">${expanded?'Recolher respostas':`Ver ${entries.length} respostas`}</button>`:''}
   <div id="${regionId}" style="margin-left:16px;border-left:1px solid var(--line);padding-left:10px" aria-label="Respostas" ${expanded?'':'hidden'}>
   ${expanded?entries.map(item=>renderPostComment(item,belongsToGroup,canModerate)).join(''):''}</div>`;
 };
 return state.comments.map(comment=>{
   if(!comment.parentId)return renderPostComment(comment,belongsToGroup,canModerate)+(byParent.has(comment.id)?replies(comment.id):'');
   if(!roots.has(comment.parentId)&&byParent.get(comment.parentId)[0]===comment)return '<p class="tip">Comentário original indisponível.</p>'+replies(comment.parentId);
   return '';
 }).join('');
}
async function loadMyCommentActivity(){
 const uid=me(),activity=state.myCommentActivity;
 if(!uid||!activity||state.modal!=='my-comment-activity'||activity.loading||!activity.more)return;
 activity.loading=true;activity.error='';render();
 const filtered=activity.type!=='all'||Boolean(activity.groupId);
 const previousMatches=filtered?matchingMyComments(activity).length:0;
 try{
   for(let page=0;page<5&&activity.more;page++){
     const filters=[firebase.where('userId','==',uid),firebase.orderBy('createdAt','desc'),firebase.limit(30)];
     if(activity.last)filters.push(firebase.startAfter(activity.last));
     const result=await firebase.getDocs(firebase.query(firebase.collectionGroup(db,'comments'),...filters));
     if(me()!==uid||state.myCommentActivity!==activity||state.modal!=='my-comment-activity')return;
     for(const doc of result.docs){
       const post=doc.ref.parent.parent;
       if(post?.path!==[...BASE,'posts',post?.id].join('/'))continue;
       activity.entries.push({...doc.data(),postId:post.id,commentId:doc.id,key:doc.ref.path});
     }
     activity.last=result.docs.at(-1)||activity.last;
     activity.more=result.docs.length===30;
     if(!filtered||matchingMyComments(activity).length>previousMatches)break;
   }
 }catch(error){activity.error=friendlyError(error);}
 finally{
   activity.loading=false;
   if(state.myCommentActivity===activity&&state.modal==='my-comment-activity')render();
 }
}
function matchingMyComments(activity,posts=new Map(state.posts.map(post=>[post.id,post]))){
 return activity?.entries.filter(item=>{
   const post=posts.get(item.postId);
   return post&&(!activity.groupId||post.groupId===activity.groupId)&&
     (activity.type==='all'||(activity.type==='replies'?Boolean(item.parentId):!item.parentId));
 })||[];
}
async function filterMyComments(type,groupId){
 const activity=state.myCommentActivity;
 if(state.modal!=='my-comment-activity'||!activity||activity.loading)return;
 activity.type=type;activity.groupId=groupId;
 if(activity.more&&!matchingMyComments(activity).length)await loadMyCommentActivity();
 else render();
}
function renderMyCommentActivity(){
 const activity=state.myCommentActivity,posts=new Map(state.posts.map(post=>[post.id,post]));
 const entries=matchingMyComments(activity,posts);
 const communities=[...state.groups].sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
 const filtered=activity&&(activity.type!=='all'||activity.groupId);
 return modalWrap('Meus comentários',`<div class="form-stack">
 <div class="filters" role="group" aria-label="Tipo de comentário">${[['all','Todos'],['comments','Comentários'],['replies','Respostas']].map(([type,label])=>
   `<button class="filter ${activity?.type===type?'active':''}" data-action="my-comment-type" data-value="${type}" aria-pressed="${activity?.type===type}" ${activity?.loading?'disabled':''}>${label}</button>`).join('')}</div>
 <label class="field">Comunidade<select class="select" id="my-comment-community" ${activity?.loading?'disabled':''}><option value="">Todas as comunidades</option>
 ${communities.map(group=>`<option value="${esc(group.id)}" ${activity?.groupId===group.id?'selected':''}>${esc(group.name)}</option>`).join('')}</select></label>
 ${entries.map(item=>`<article class="card form-stack" style="padding:14px">
 <div class="toggle-row" style="flex-wrap:wrap"><strong>${item.parentId?'Resposta':'Comentário'}</strong><small>${when(item.createdAt)}</small></div>
 <p class="post-copy" style="margin:0">${esc(short(item.text,240))}</p>
 <small>Em uma publicação de ${esc(authorName(posts.get(item.postId)))}</small>
 <button class="text-action" data-action="open-my-comment" data-id="${esc(item.key)}">Abrir comentário</button></article>`).join('')}
 ${activity?.error?`<p class="tip" role="status">${esc(activity.error)}</p>`:activity?.loading?'<p class="tip" role="status">Carregando comentários…</p>':!entries.length?
   `<p class="tip">${filtered?(activity.more?'Nenhum resultado nas páginas carregadas.':'Nenhum comentário com esses filtros.'):'Nenhum comentário para exibir.'}</p>`:''}
 ${activity?.more&&!activity.loading?`<button class="btn btn-outline btn-small" data-action="load-my-comments">${activity.error?'Tentar novamente':'Carregar mais'}</button>`:''}</div>`);
}
async function nowRequest(view, action, data={}){
 const response=await fetch(nowPilotOrigin,{
   method:'POST',cache:'no-store',
   headers:await mediaRequestHeaders(view.user,{'content-type':'application/json'}),
   body:JSON.stringify({groupId:view.group?.id,action,...data})
 });
 const result=await response.json();
 if(!response.ok)throw new Error(result.message||'Não foi possível acessar o HobbyHub Now.');
 return result;
}
async function refreshNowNotices(){
 const user=auth?.currentUser;
 if(!user?.emailVerified||me()!==user.uid||nowNoticeRequest)return;
 const request={};
 nowNoticeRequest=request;
 try{
   const entries=await nowRequest({user},'notices');
   if(nowNoticeRequest===request&&auth.currentUser===user&&Array.isArray(entries)&&JSON.stringify(entries)!==JSON.stringify(nowNotices)){
     nowNotices=entries;
     render();
   }
 }catch{}finally{
   if(nowNoticeRequest===request)nowNoticeRequest=undefined;
 }
}
const currentNowView=()=>state.modal==='hobbyhub-now'&&nowView?.user===auth?.currentUser?nowView:null;
async function refreshNow(view){
 const result=await nowRequest(view,'dashboard');
 if(currentNowView()===view){view.intent=result.intent;view.results=result.suggestions;}
}
function renderNowPilot(){
 const view=currentNowView();
 if(!view)return '';
 if(view.opening)return modalWrap('HobbyHub Now','<p role="status">Carregando o Now…</p>');
 if(view.introduction)return modalWrap('HobbyHub Now',`<section class="now-introduction">
  <p class="mini muted">${esc(view.group.name)}</p>
  <img src="./brand/HH-NOW-01.webp" alt="Amigos caminham juntos em uma trilha." width="1448" height="1086" decoding="async">
  <h3>O que você quer fazer hoje?</h3>
  <p>Conte o que você quer fazer e quando. Por exemplo, “Quero fotografar neste fim de semana”.</p>
  <p>O Now pode sugerir alguém da comunidade com um interesse e horário parecidos. Vocês podem conversar quando os dois aceitarem.</p>
  <button type="button" class="btn btn-primary" data-action="now-start-intention">Criar intenção</button>
 </section>`);
 return modalWrap('HobbyHub Now',`${view.intent?`<section class="card" style="padding:12px;margin-bottom:16px" aria-label="Sua intenção ativa">
  <strong>Sua intenção ativa</strong><p>${esc(view.intent.activity)}</p>
  <p class="mini muted">${esc(nowPeriods[view.intent.time])} · Até ${esc(nowExpiryFormat.format(view.intent.expiresAt))} (Brasília)</p>
 </section>`:''}<form id="now-intent-form" class="form-stack">
  <p>Busque alguém de ${esc(view.group.name)} que queira fazer uma atividade no mesmo período.</p>
  <label class="field">O que você quer fazer?<input class="input" name="activity" required maxlength="100" value="${esc(view.draft?.activity||'')}"></label>
  <label class="field">Hobby da atividade<select class="select" name="hobby" required>
   <option value="">Escolha um hobby</option>${TOPICS.map(topic=>`<option value="${esc(topic.name)}" ${view.draft?.hobby===topic.name?'selected':''}>${esc(topic.name)}</option>`).join('')}
  </select></label>
  <label class="field">Quando?<select class="select" name="time">${Object.entries(nowPeriods).map(([key,label])=>`<option value="${key}" ${view.draft?.time===key?'selected':''}>${label}</option>`).join('')}</select></label>
  <label class="field">Qual é seu objetivo?<select class="select" name="goal">${Object.entries(nowGoals).map(([key,label])=>`<option value="${key}" ${view.draft?.goal===key?'selected':''}>${label}</option>`).join('')}</select></label>
  <label><input type="checkbox" name="optIn" required ${view.draft?.optIn?'checked':''}> Quero receber sugestões privadas desta comunidade.</label>
  <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>${view.intent?'Substituir intenção':'Criar intenção'}</button>
 </form>
 <section class="form-stack" aria-label="Sugestões do Now" style="margin-top:16px">
  ${view.results?.length?view.results.map(item=>`<article class="card" style="padding:12px"${item.id===view.selectedMatch?' id="now-selected-match" tabindex="-1" aria-label="Sugestão da notificação"':''}><p>${esc(nowGoals[item.goal]||'Atividade em comum')}</p>
   <div class="toggle-row" style="flex-wrap:wrap">
    ${item.mutual?`<button type="button" class="btn btn-soft" data-action="now-open-match" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>Combinar no chat</button>`:
    item.accepted?'<span class="mini muted">Aguardando o aceite da outra pessoa</span>':
    `<button type="button" class="btn btn-soft" data-action="now-accept" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>Aceitar</button>`}
    <button type="button" class="text-action" data-action="now-dismiss" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>Dispensar</button>
   </div></article>`).join(''):view.results?'<p role="status">Ainda não há sugestões compatíveis.</p>':''}
  <div class="toggle-row" style="flex-wrap:wrap">
   <button type="button" class="text-action" data-action="now-refresh" ${state.busy?'disabled':''}>Atualizar sugestões</button>
   ${view.intent?`<button type="button" class="text-action" data-action="now-cancel" ${state.busy?'disabled':''}>Cancelar intenção</button>`:''}
  </div>
 </section>`);
}
function renderModal() {
 if(state.modal==='trust-center')return renderTrustCenter();
 if(state.modal==='privacy-center')return renderPrivacyCenter();
 if(state.modal==='weekly-digest')return renderWeeklyDigest();
 if(state.modal==='creators-studio')return renderCreators();
 if(state.modal==='founders-info')return renderFoundersInfo();
 if(state.modal==='match-info')return renderMatchInfo();
 if(state.modal==='hobbyhub-now')return renderNowPilot();
 if(state.modal==='hobbyhub-now-communities'){
   const joined=state.groups.filter(group=>group.members?.includes(me())).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
   return modalWrap('Escolha uma comunidade',`<div class="form-stack">
    <p>O Now procura sugestões entre membros da comunidade que você escolher.</p>
    ${joined.length?joined.map(group=>`<button type="button" class="btn btn-outline" data-action="open-hobbyhub-now" data-id="${esc(group.id)}">${esc(group.name)}</button>`).join(''):
    state.groupsLoaded?'<p>Participe de uma comunidade para usar o Now.</p><button type="button" class="btn btn-primary" data-action="discover-groups">Explorar comunidades</button>':'<p role="status">Carregando suas comunidades…</p>'}
   </div>`);
 }
 if(state.modal==='account-closure'){
   const request=closureView;
   return modalWrap('Exclusão de conta',`<div class="form-stack">
   <p>Seu pedido será analisado pela equipe. Quando o bloqueio for aplicado, o acompanhamento continua pelo suporte.</p>
   ${request?.loading?'<p role="status">Consultando pedido…</p>':request?.error?'<p role="status">Não foi possível consultar seu pedido.</p>':
     request?.status?`<p role="status"><strong>${esc(closureLabels[request.status])}</strong></p>`:
     state.user?.emailVerified?`<button class="btn btn-outline" type="button" data-action="submit-account-closure" ${state.busy?'disabled':''}>Enviar pedido de exclusão</button>`:
     '<p>Confirme seu e-mail para enviar um pedido por aqui. Você também pode recorrer ao suporte de privacidade.</p>'}
   <a href="mailto:hobbyhubsuporte@gmail.com">Contatar o suporte de privacidade</a></div>`);
 }
 if(state.modal==='my-audio-reports'){
   const labels={received:'Recebida',in_review:'Em análise',completed:'Concluída'};
   const statuses=myAudioReports?.items||[];
   return modalWrap('Minhas denúncias',`<p class="muted">Acompanhe denúncias de áudio e de mídia em publicações das suas comunidades.</p>
   ${myAudioReports?.loading?'<p role="status">Carregando…</p>':myAudioReports?.error?'<p role="status">Não foi possível carregar as denúncias.</p>':
    statuses.length?`<div class="form-stack">${statuses.map(item=>`<div class="card" style="padding:12px"><strong>${item.groupId?'Mídia da comunidade':'Áudio'} · ${esc(labels[item.status])}</strong>
     <small>${esc(item.updatedAt?.toDate?.().toLocaleString('pt-BR')||'')}</small></div>`).join('')}</div>`:'<p role="status">Nenhuma denúncia para acompanhar.</p>'}
   <button type="button" class="btn btn-soft" data-action="my-audio-reports">Atualizar</button>`);
 }
 if(state.modal==='contact-request-send'&&contactPilot.enabled){
   return modalWrap('Pedir contato',`<div class="form-stack"><p>Enviar um pedido de contato para ${esc(member(contactPilot.peer)?.name||'esta pessoa')}?</p><button type="button" class="btn btn-primary" data-action="send-contact-request">Enviar pedido</button></div>`);
 }
 if(state.modal==='contact-requests'&&contactPilot.enabled){
   const name=uid=>esc(member(uid)?.name||'Pessoa do HobbyHub');
   return modalWrap('Pedidos de contato',`<div class="form-stack">
     <h3>Aguardando resposta</h3>
     ${contactPilot.pending.map(uid=>`<div class="toggle-row" style="flex-wrap:wrap"><strong>${name(uid)}</strong><button type="button" class="btn btn-soft btn-small" data-action="accept-contact-request" data-id="${esc(uid)}">Aceitar</button><button type="button" class="btn btn-outline btn-small" data-action="dismiss-contact-request" data-id="${esc(uid)}">Recusar</button>${reportButton('contactRequest',uid,'pedido de contato')}</div>`).join('')||'<p class="mini muted">Nenhum pedido pendente.</p>'}
     <h3>Contatos autorizados</h3>
     ${contactPilot.approved.map(uid=>`<div class="toggle-row"><strong>${name(uid)}</strong><button type="button" class="btn btn-outline btn-small" data-action="revoke-contact" data-id="${esc(uid)}">Revogar</button></div>`).join('')||'<p class="mini muted">Nenhum contato autorizado.</p>'}
   </div>`);
 }
 if(state.modal==='pilot-city-review'&&protectedLocalChat&&pilotCityReview.allowed){
   return modalWrap('Pedidos de troca de cidade',`<div class="form-stack">${pilotCityReview.requests.length?
     pilotCityReview.requests.map(request=>`<div class="toggle-row"><span>${esc(member(request.uid)?.name||'Membro do HobbyHub')} · ${esc(request.cityId)}</span><button type="button" class="btn btn-soft btn-small" data-action="approve-pilot-city" data-id="${esc(request.uid)}" data-value="${esc(request.cityId)}">Aprovar troca</button></div>`).join(''):
     '<p class="tip">Nenhum pedido em aberto.</p>'}</div>`);
 }
 if(state.modal==='community-attention')return renderCommunityAttention();
 if(state.modal==='saved-event-search-news')return renderSavedEventSearchNews();
 if(state.modal==='saved-event-searches')return renderSavedEventSearches();
 if(state.modal==='event-hobby-alerts')return renderEventHobbyAlerts();
 if(state.modal==='event-chat-share')return renderEventChatShare();
 if(state.modal==='delete-direct-message'){
   const message=state.directMessages.find(item=>item.id===state.directMessageEditor?.id);
   if(!canEditDirectMessage(message))return modalWrap('Apagar para todos','<p>Esta mensagem já foi apagada ou o prazo terminou.</p>');
   return modalWrap('Apagar para todos',`<form id="delete-direct-message-form" class="form-stack">
   <p>O texto será apagado da conversa para os dois participantes.</p>
   <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline" data-action="close">Cancelar</button>
   <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>Apagar para todos</button></div>
   </form>`);
 }

 if(state.modal==='edit-direct-message'){
   const editor=state.directMessageEditor;
   const message=state.directMessages.find(item=>item.id===editor?.id);
   if(!canEditDirectMessage(message))return modalWrap('Editar mensagem','<p>O prazo para editar esta mensagem terminou.</p>');
   return modalWrap('Editar mensagem',`<form id="edit-direct-message-form" data-draft="true" class="form-stack">
   <label class="field">Mensagem<textarea class="textarea" name="text" rows="4" maxlength="1500" required>${esc(editor.text)}</textarea></label>
   <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline" data-action="close">Cancelar</button>
   <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>Salvar edição</button></div>
   </form>`);
 }

 if(state.modal==='my-comment-activity')return renderMyCommentActivity();
 if(state.modal==='edit-saved-note'){
   const id=state.savedNotePostId;
   if(!state.savedIds.includes(id))return modalWrap('Nota privada','<p>Esta publicação não está mais em Salvos.</p>');
   const note=state.savedNotes.get(id)||'';
   return modalWrap('Nota privada',`<form id="saved-note-form" data-draft="true" data-draft-key="saved-note:${esc(id)}" class="form-stack">
   <label class="field">Sua nota<textarea class="textarea" name="note" rows="4" maxlength="500">${esc(note)}</textarea></label>
   <p class="tip">Só você pode ver esta nota.${note?' Para apagar, deixe o campo vazio e salve.':''}</p>
   <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline" data-action="close">Cancelar</button>
   <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>Salvar nota</button></div></form>`);
 }
 if(state.modal==='bulk-saved-collection')return modalWrap('Adicionar à coleção',`<div class="form-stack">
 <p>${state.savedSelection?.size||0} selecionadas</p>
 ${state.savedCollections.map(item=>`<button class="btn btn-outline" data-action="add-selected-to-collection" data-id="${esc(item.id)}" ${state.busy?'disabled':''}>${esc(item.name)}</button>`).join('')}
 ${state.savedCollections.length?'':'<p>Crie uma coleção para organizar as publicações selecionadas.</p><button class="btn btn-primary" data-action="create-saved-collection">Nova coleção</button>'}
 </div>`);
 if(state.modal==='rename-saved-collection'||state.modal==='delete-saved-collection'){
   const collection=state.savedCollections.find(item=>item.id===state.editingSavedCollectionId);
   if(!collection)return modalWrap('Coleção indisponível','<p>Esta coleção não está mais disponível.</p>');
   if(state.modal==='rename-saved-collection')return modalWrap('Renomear coleção',`<form id="rename-saved-collection-form" data-draft="true" class="form-stack">
   <label class="field">Nome da coleção<input class="input" name="name" required maxlength="60" value="${esc(collection.name)}"></label>
   <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-outline" data-action="close">Cancelar</button>
   <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>Salvar nome</button></div></form>`);
   return modalWrap('Excluir coleção',`<div class="form-stack">
   <p>Excluir <strong>${esc(collection.name)}</strong>? As publicações continuam em Todos os salvos e nas outras coleções.</p>
   <div class="toggle-row" style="flex-wrap:wrap"><button class="btn btn-outline" data-action="close">Cancelar</button>
   <button class="btn btn-primary" data-action="confirm-delete-saved-collection" data-id="${esc(collection.id)}" ${state.busy?'disabled':''}>Excluir coleção</button></div></div>`);
 }
 if(state.modal==='create-saved-collection')return modalWrap('Nova coleção',`<form id="saved-collection-form" data-draft="true" class="form-stack">
 <label class="field">Nome da coleção<input class="input" name="name" required maxlength="60"></label>
 <button type="submit" class="btn btn-primary" ${state.busy?'disabled':''}>Criar coleção</button></form>`);
 if(state.modal==='manage-saved-collections'){
   const post=state.posts.find(item=>item.id===state.collectionPostId&&state.savedIds.includes(item.id));
   const selected=state.savedMemberships.get(state.collectionPostId)||[];
   return modalWrap('Organizar em coleções',post?`<div class="form-stack"><p>${esc(short(post.content,120))}</p>
   ${state.savedCollections.map(item=>`<button class="btn btn-outline" data-action="toggle-saved-collection" data-id="${esc(item.id)}"
    aria-pressed="${selected.includes(item.id)}" ${state.busy?'disabled':''}>${esc(item.name)}${selected.includes(item.id)?' ✓':''}</button>`).join('')}
   ${state.savedCollections.length?'':'<p>Crie sua primeira coleção para organizar esta publicação.</p>'}
   <button class="text-action" data-action="create-saved-collection">Nova coleção</button></div>`:'<p>Esta publicação não está disponível em Salvos.</p>');
 }
 if(state.modal==='post-options'||state.modal==='edit-post'){
   const post=state.posts.find(item=>item.id===state.postEditor?.id);
   if(!post)return modalWrap('Publicação indisponível','<p>Esta publicação não está mais disponível.</p>');
   if(state.modal==='post-options')return modalWrap('Opções da publicação',`<div class="form-stack">
   ${state.postEditor.fromSaved&&state.savedIds.includes(post.id)?renderSavedPostActions(post):''}
   <button class="btn btn-outline" data-action="toggle-followed-post" data-id="${esc(post.id)}" ${state.busy?'disabled':''}>${state.followedPosts.has(post.id)?'Parar de acompanhar':'Acompanhar publicação'}</button>
   ${state.postEditor.previous==='comments'?`<button class="btn btn-outline" data-action="save" data-id="${esc(post.id)}" ${state.busy?'disabled':''}>${state.savedIds.includes(post.id)?'Remover dos salvos':'Salvar publicação'}</button>
   <button class="btn btn-outline" data-action="share-post" data-id="${esc(post.id)}">Compartilhar publicação</button>`:''}
   ${post.userId===me()?`<button class="btn btn-primary" data-action="edit-post" data-id="${esc(post.id)}">Editar publicação</button>
   <button class="btn btn-outline" data-action="delete-post" data-id="${esc(post.id)}">Excluir publicação</button>`:''}
   <button class="text-action" data-action="return-to-post">Voltar</button></div>`);
   if(post.userId!==me())return modalWrap('Publicação indisponível','<p>Esta publicação não está mais disponível.</p>');
   return modalWrap('Editar publicação',`<form id="edit-post-form" data-draft="true" data-draft-key="edit-post:${esc(post.id)}" class="form-stack">
   <label class="field">Texto da publicação<textarea class="textarea" id="edit-post-content" name="content" maxlength="2000">${esc(post.content)}</textarea></label>
   ${sharedMediaFields(post)}
   <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="return-to-post">Cancelar</button>
   <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Salvar alterações</button></div></form>`);
 }
 if(state.modal==='event-conflict'){
   const event=state.events.find(item=>item.id===state.eventConflict?.id);
   const conflicts=event?conflictingEvents(event):[];
   const available=event&&event.cancelled!==true&&viewerEventSchedule(event).date>=today()&&!event.attendees?.includes(me());
   return modalWrap('Conflito de horário',`<div class="form-stack">
   ${conflicts.length?`<p>Você já confirmou presença em outro encontro no mesmo horário.</p>
   <ul>${conflicts.map(other=>`<li><button class="text-action" data-action="view-event" data-id="${esc(other.id)}">${esc(other.title)}</button></li>`).join('')}</ul>`:'<p>O horário ou a disponibilidade do encontro mudou.</p>'}
   <div class="toggle-row" style="flex-wrap:wrap"><button class="btn btn-outline" data-action="cancel-event-conflict">Voltar</button>
   ${available?`<button class="btn btn-primary" data-action="confirm-event-conflict" data-id="${esc(event.id)}" ${state.busy?'disabled':''}>${conflicts.length?'Confirmar mesmo assim':'Continuar confirmação'}</button>`:''}</div></div>`);
 }
 if(!state.modal)return '';
 if(state.modal==='product-news')return renderProductNews();
 if(state.modal==='my-product-feedback')return renderMyProductFeedback();
 if(state.modal==='feedback-admin-detail'){
   const item=state.feedbackAdmin&&state.productFeedbackQueue?.entries.find(entry=>entry.id===state.feedbackSupplements?.id);
   return modalWrap('Detalhes do feedback',item?`<div class="form-stack">
   <span class="pill">${productFeedbackStatuses[item.status]||'Novo'}</span>
   <p class="post-copy" style="margin:0">${esc(item.message)}</p>
   ${renderFeedbackResolution(item)}${renderFeedbackResolutionChoice(item)}${renderFeedbackSupplements()}
   ${item.hasUnreadSupplements&&state.feedbackSupplements.entries.some(entry=>entry.id===item.lastSupplementId)?`<button class="btn btn-primary btn-small" data-action="read-feedback-supplements" ${state.busy?'disabled':''}>Marcar complementos como lidos</button>`:''}
   <button class="text-action" data-action="back-feedback-admin">Voltar ao painel</button></div>`:'<p>Este feedback está indisponível.</p>');
 }
 if(state.modal==='my-feedback-detail'){
   const item=state.myProductFeedback?.find(entry=>entry.id===state.selectedFeedbackId);
   return modalWrap('Meu feedback',item?`<div class="form-stack"><div class="toggle-row"><strong>${productFeedbackKinds[item.category]||'Feedback'}</strong>
   <span class="pill">${productFeedbackStatuses[item.status]||'Novo'}</span></div><p class="post-copy" style="margin:0">${esc(item.message)}</p>
   ${renderFeedbackResolution(item)}
   ${renderFeedbackResolutionChoice(item)}
   ${renderFeedbackSupplements()}
   ${item.status==='in-review'?`<form class="form-stack" id="feedback-supplement-form" data-draft="true" data-draft-key="feedback-supplement-${esc(item.id)}">
   <label class="field">Complementar feedback<textarea class="input" name="message" rows="3" required minlength="3" maxlength="600"></textarea></label>
   <button class="btn btn-primary btn-small" type="submit" ${state.busy?'disabled':''}>Enviar complemento</button></form>`:''}
   ${item.status==='resolved'&&item.resolution&&!item.resolutionChoice?`<div class="form-stack"><strong>Isso resolveu?</strong>
   <div class="toggle-row" style="flex-wrap:wrap">${Object.entries(feedbackResolutionChoices).map(([choice,label])=>`<button class="btn btn-outline btn-small" data-action="answer-feedback-resolution" data-id="${esc(item.id)}" data-value="${choice}" ${state.busy?'disabled':''}>${label}</button>`).join('')}</div></div>`:''}
   <button class="text-action" data-action="my-product-feedback">Voltar aos meus feedbacks</button></div>`:'<p>Este feedback está indisponível.</p>');
 }
 if(state.modal==='product-feedback-admin')return renderProductFeedbackAdmin();
 if(state.modal==='feedback-admin-verification')return modalWrap('Ativar painel de feedback',`<div class="form-stack">
 <p>Confirme o e-mail da sua conta para abrir o painel administrativo. Depois de clicar no link do e-mail, volte aqui e toque em <strong>Já confirmei</strong>.</p>
 <button class="btn btn-primary" data-action="send-feedback-verification">Enviar e-mail de confirmação</button>
 <button class="btn btn-outline" data-action="refresh-feedback-verification">Já confirmei</button></div>`);
 if(state.modal==='product-feedback')return modalWrap('Enviar feedback',`<form id="product-feedback-form" data-draft="true" class="form-stack">
 <label class="field">Tipo de feedback<select class="select" name="category" required>
 <option value="">Selecione uma opção</option><option value="problem">Relatar um problema</option><option value="suggestion">Sugerir uma melhoria</option>
 </select></label>
 <label class="field">Sua mensagem<textarea class="textarea" name="message" required minlength="3" maxlength="600" placeholder="Conte o que aconteceu ou o que podemos melhorar."></textarea></label>
 <p class="tip">A mensagem vai para a administração do HobbyHub. Evite incluir senhas ou dados pessoais.</p>
 <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close">Cancelar</button>
 <button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Enviar feedback</button></div></form>`);
 if(state.modal==='group-polls')return renderGroupPolls();
 if(state.modal==='poll-detail')return renderPoll();
 if(state.modal==='poll-create'){
   const group=state.groups.find(item=>item.id===state.selectedGroup);
   if(!pollMember(group?.id)||!canManageGroup(group))return modalWrap('Enquete indisponível','<p>A criação de enquetes é restrita ao criador e a moderadores ativos.</p>');
   return modalWrap('Criar enquete',`<form id="poll-form" data-draft="true" class="form-stack">
   <label class="field">Pergunta<input class="input" name="question" required minlength="3" maxlength="160"></label>
   ${pollOptions.map((key,index)=>`<label class="field">Opção ${index+1}${index>1?' (opcional)':''}<input class="input" name="${key}" maxlength="80" ${index<2?'required':''}></label>`).join('')}
   <label class="field">Encerrar em<select class="select" name="days"><option value="1">1 dia</option><option value="3">3 dias</option><option value="7">7 dias</option></select></label>
   <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="group-polls" data-id="${esc(group.id)}">Voltar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Publicar enquete</button></div></form>`);
 }

 if(state.modal==='notifications')return renderNotifications();
 if(state.modal==='notification-settings')return renderNotificationSettings();
 if(state.modal==='first-visit')return renderFirstVisit();
 if(state.modal==='group-report-queue')return renderGroupReportQueue(state.groups.find(group=>group.id===state.selectedGroup));
 if(state.modal==='moderation-history')return renderModerationHistory(state.groups.find(group=>group.id===state.selectedGroup));
 if(state.modal==='moderate-post'){
   const target=state.groupRemoval;
   const group=state.groups.find(item=>item.id===target?.groupId);
   const post=state.posts.find(item=>item.id===target?.postId&&item.groupId===group?.id);
   const comment=target?.commentId?state.comments.find(item=>item.id===target.commentId):null;
   const isComment=Boolean(target?.commentId);
   const label=isComment?'comentário':'publicação';
   if((!target?.reportId&&(!post||(isComment&&!comment)))||!canManageGroup(group))return modalWrap('Remoção indisponível','<p>Este conteúdo não pode ser moderado agora.</p>');
   return modalWrap(`Remover ${label}`,`<form id="moderate-post-form" data-draft="true" class="form-stack">
   <p>${esc(short(target.reportId?target.preview:isComment?comment.text:post.content,220))}</p><label class="field">Motivo da remoção<textarea class="textarea" name="reason" required maxlength="300"></textarea></label>
   <p class="tip">${isComment?'O comentário ficará oculto. O criador pode restaurá-lo pelo histórico.':'A publicação e os comentários ficarão ocultos. O criador pode restaurá-los pelo histórico.'}</p>
   <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="${target.reportId?'group-report-queue':isComment?'comments':'view-group'}" data-id="${esc(target.reportId?group.id:isComment?post.id:group.id)}">Voltar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Remover ${label}</button></div></form>`);
 }
 if(state.modal==='event-detail'){
   const event=state.events.find(item=>item.id===state.selectedEvent);
   if(!event)return modalWrap('Evento indisponível','<p>Este evento não está mais disponível.</p>');
   const group=state.groups.find(item=>item.id===event.groupId);
   const joined=group?.members?.includes(me());
   return modalWrap(event.title,`${eventCard(event,false,true)}
   ${event.revision>0?`<ul class="tip" style="padding-left:28px">${eventChangeDescriptions(event).map(change=>`<li>${esc(change)}</li>`).join('')}</ul>`:''}
   ${group&&!joined&&event.cancelled!==true&&event.date>=today()?`<div class="card" style="margin:12px 0;padding:12px"><p>Participe de ${esc(group.name)} para confirmar presença.</p><button class="btn btn-primary btn-small" data-action="join-group" data-id="${esc(group.id)}">Participar da comunidade</button></div>`:''}
   <div class="toggle-row" style="margin-top:14px;flex-wrap:wrap"><button class="btn btn-outline btn-small" data-action="copy-event-link" data-id="${esc(event.id)}">Copiar link do evento</button>${!event.cancelled?'<button type="button" class="btn btn-outline btn-small" data-action="share-event-in-chat">Compartilhar no chat</button>':''}${eventRecapButton(event)}${eventCalendarButton(event)}${googleCalendarButton(event)}</div>
   ${renderEventRoom(event)}
   ${canExportEventCalendar(event)?'<p class="tip" style="margin-top:12px">Abra o arquivo .ics baixado para salvar o evento no seu calendário.</p>':''}
   ${canRepeatEvent(event)?`<button type="button" class="btn btn-primary btn-small" data-action="repeat-event" data-id="${esc(event.id)}">Criar nova edição</button>`:''}
   ${event.createdBy===me()&&event.cancelled!==true?`<div class="event-card-tools"><button class="btn btn-outline btn-small" data-action="edit-event" data-id="${esc(event.id)}">Editar evento</button><button class="btn btn-ghost btn-small" data-action="cancel-event" data-id="${esc(event.id)}">Cancelar evento</button></div>`:''}
   ${event.cancelled===true||event.revision>0?'<p class="tip" style="margin-top:12px">Se você adicionou este evento a um calendário, atualize ou remova a cópia por lá.</p>':''}
   ${renderEventOrganizerPanel(event)}${renderEventBulletins(event)}${renderEventQuestions(event)}${event.createdBy!==me()?renderEventFeedback(event):''}`);
 }
 if(state.modal==='event-edit'){
   const event=state.events.find(item=>item.id===state.selectedEvent);
   if(!event||event.createdBy!==me()||event.cancelled===true)return modalWrap('Edição indisponível','<p>Este evento não pode ser editado.</p>');
   return modalWrap('Editar evento',`<form id="event-edit-form" data-draft="true" class="form-stack">
     <label class="field">Data<input class="input" type="date" name="date" required min="${today()}" value="${esc(event.date)}"></label>
     <label class="field">Horário de início<input class="input" type="time" name="time" required value="${esc(event.time)}"></label>
     <label class="field">Horário de término (opcional)<input class="input" type="time" name="endTime" value="${esc(event.endTime||'')}"></label>
     ${eventFormatFields(eventFormat(event),eventFormat(event)==='in-person'?event.location:'',state.eventRoom?.id===event.id?state.eventRoom.url:'',event.timeZone,event.city)}
     ${state.eventRoom?.id===event.id&&state.eventRoom.error?'<p class="tip">Não foi possível carregar o link da sala. <button type="button" class="text-action" data-action="retry-event-room">Tentar novamente</button></p>':''}
     <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="view-event" data-id="${esc(event.id)}">Voltar</button><button class="btn btn-primary" type="submit" ${state.busy||state.eventRoom?.loading?'disabled':''}>Salvar alterações</button></div>
   </form>`);
 }
 if(state.modal==='compose'){
 const recap=state.events.find(event=>event.id===state.composingRecapId);
 const group=state.groups.find(g=>g.id===state.composingGroup);
 const title=recap?'Relato do encontro':state.composingIntroduction?'Apresente-se à comunidade':state.composingGroup?'Publicar na comunidade':'Criar publicação';
 const key=postDraftKey();
 const destination=state.composingGroup?group?.name||'Comunidade':'Feed geral';
 const target=`<div class="post-composer-destination">${icon(state.composingGroup?'users':'home')}<div><small>Publicando em</small><strong>${esc(destination)}</strong></div></div>`;
 if(key&&state.pendingPostDraft===key)return modalWrap(title,`<div class="form-stack">
 ${target}
 <p>Você tem um rascunho salvo neste aparelho.</p>
 <button class="btn btn-primary" data-action="continue-post-draft">${state.composingIntroduction?'Continuar apresentação':'Continuar escrevendo'}</button>
 <button class="btn btn-outline" data-action="discard-post-draft">Descartar rascunho</button>
 </div>`);
 return modalWrap(title,`<form id="post-form" data-draft="true" ${key?`data-draft-key="${esc(key)}"`:''} class="form-stack">
 ${target}
 ${postComposer?.dailyPrompt&&!state.composingGroup&&!recap&&!state.composingIntroduction?`<aside class="home-daily-context" id="daily-compose-context"><span class="eyebrow">${creatorPrompt(postComposer.dailyPrompt)?'Inspiração do criador':weeklyChallenges.includes(postComposer.dailyPrompt)?'Desafio da semana':'Ideia do dia'}</span><p>${esc(postComposer.dailyPrompt)}</p><p class="mini muted">Use a pergunta como inspiração; escreva com suas próprias palavras.</p></aside>`:''}
 ${recap?'<p class="tip">Conte como foi o encontro, compartilhe dicas ou sugira uma próxima edição.</p>':''}
 ${state.composingIntroduction?'<ul class="mini muted" id="group-introduction-prompts"><li>O que você gosta de fazer?</li><li>O que gostaria de aprender com o grupo?</li></ul>':''}
 <div class="field"><label for="post-content">${state.composingIntroduction?'Como você quer se apresentar?':'O que você gostaria de compartilhar?'}</label><textarea id="post-content" class="textarea" name="content" maxlength="2000" ${state.composingIntroduction?'aria-describedby="group-introduction-prompts"':postComposer?.dailyPrompt&&!state.composingGroup&&!recap?'aria-describedby="daily-compose-context"':''} placeholder="${state.composingIntroduction?'Escreva sua apresentação':'Conte sua experiência, uma conquista, uma dúvida ou algo que fez você feliz...'}">${recap?esc(recap.title)+'\n\n':''}</textarea></div>
 ${renderPostGalleryFields()}
 ${sharedMediaFields({},false)}
 <div class="field-grid"><div class="field"><label>Seu interesse</label>${topicSelect(state.composingGroup?group?.hobby:(state.topic==='Todos'?'Arte':state.topic))}</div><div class="field"><label>Formato</label><select class="select" name="format"><option value="text">Post simples</option><option value="highlight">Post em destaque</option></select></div></div>
 <div class="tip">A publicação pode ser vista por outras pessoas cadastradas. Não compartilhe dados pessoais sensíveis.</div>
 ${key?'<p class="mini muted">O texto e os links do rascunho são salvos neste aparelho.</p>':''}
 ${postComposer?.error?`<p class="tip" role="alert">${esc(postComposer.error)}</p>`:''}
 <p class="mini muted" role="status" data-post-progress ${postComposer?.progress?'':'hidden'}>${esc(postComposer?.progress||'')}</p>
 <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close">Cancelar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>${icon('send')} ${postComposer?.progress?'Publicando…':postComposer?.error?'Tentar publicar novamente':'Publicar'}</button></div></form>`);
 }
 if(state.modal==='all-weekly-questions'){
   const filter=state.weeklyAnswerFilter||'all',result=state.weeklyAnswers;
   const entries=myActiveWeeklyQuestions();
   let content=renderWeeklyQuestionCards(entries,true)||'<p class="tip">Seus grupos ainda não têm perguntas em destaque.</p>';
   if(filter!=='all'){
     if(result?.error)content='<p class="tip" role="status">Não foi possível verificar suas respostas.</p><button type="button" class="text-action" data-action="retry-weekly-answers">Tentar novamente</button>';
     else if(!result?.unanswered)content='<p class="tip" role="status">Verificando suas respostas…</p>';
     else{
       const unanswered=filter==='unanswered';
       const matches=entries.filter(({post})=>result.unanswered.has(post.id)===unanswered);
       content=renderWeeklyQuestionCards(matches,true)||`<p class="tip" role="status">${unanswered?'Nenhuma pergunta por responder.':'Você ainda não respondeu às perguntas em destaque.'}</p>`;
     }
   }
   return modalWrap('Perguntas da semana',`<div class="form-stack">
   <div class="filters" role="group" aria-label="Filtrar perguntas por resposta">${[['all','Todas'],['unanswered','Ainda não respondi'],['answered','Já respondi']].map(([value,label])=>
   `<button type="button" class="filter ${filter===value?'active':''}" data-action="set-weekly-answer-filter" data-value="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')}</div>
   ${content}</div>`);
 }
 if(state.modal==='discard-local-post-draft')return modalWrap('Descartar rascunho?',`<div class="form-stack"><p>O texto guardado neste aparelho será apagado.</p><div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close">Cancelar</button><button type="button" class="btn btn-primary" data-action="confirm-discard-local-post-draft">Descartar rascunho</button></div></div>`);
 if(state.modal==='weekly-question-history')return renderWeeklyQuestionHistory();
 if(state.modal==='group-detail'||state.modal==='group-preview'){
 const group=state.groups.find(g=>g.id===state.selectedGroup);
 if(!group)return modalWrap('Comunidade indisponível','<p>Esta comunidade não está mais disponível.</p>');
 const joined=(group.members||[]).includes(me());
 if(state.modal==='group-preview'&&!joined)return renderGroupPreview(group);
 const welcoming=state.invitedGroupId===group.id;
 const firstSteps=joined&&(welcoming||state.groupFirstStepsId===group.id);
 const introductionDraft=joined&&readPostDraft(introductionDraftKey(group.id));
 const groupPosts=state.posts.filter(p=>p.groupId===group.id);
 const introductions=joined?groupPosts.filter(post=>post.groupIntroduction===true&&!state.blockedIds.includes(post.userId)):[];
 const pinned=groupPosts.find(p=>p.id===group.pinnedPostId);
 const weeklyQuestion=groupPosts.find(post=>post.id===group.weeklyQuestionPostId&&!state.blockedIds.includes(post.userId));
 const canManage=canManageGroup(group);
 const posts=groupPosts.filter(p=>p.id!==pinned?.id).slice(0,15);
 const events=state.events.filter(event=>event.groupId===group.id&&event.date>=today());
 const renderGroupPost=(post,isPinned=false)=>`<article class="card" style="padding:13px;margin-bottom:9px">${isPinned?'<p class="eyebrow">Publicação fixada</p>':''}
 ${post.groupIntroduction===true?'<p class="eyebrow">Apresentação</p>':''}
 <strong class="mini">${esc(authorName(post))}</strong> ${editedPostLabel(post)}${post.content?`<p class="mini" style="margin:8px 0">${esc(short(post.content,280))}</p>`:''}
 ${renderSharedMedia(post,'na publicação')}
 ${recapEventButton(post)}
 ${groupWelcomeControls(post)}
 ${canManage&&post.id!==group.weeklyQuestionPostId?`<button type="button" class="text-action" data-action="set-weekly-question" data-id="${esc(post.id)}">Destacar como pergunta da semana</button>`:''}
 <div class="toggle-row" style="flex-wrap:wrap"><button class="btn btn-soft btn-small" data-action="comments" data-id="${esc(post.id)}">${icon('chat')} Responder</button>${postOptionsButton(post)}${joined&&post.userId!==me()?`<button class="text-action" data-action="report-post" data-id="${esc(post.id)}">Denunciar publicação</button>`:''}${canManageGroup(group)?`<button class="btn btn-outline btn-small" data-action="${isPinned?'unpin-group-post':'pin-group-post'}" data-id="${esc(post.id)}">${isPinned?'Desafixar':'Fixar no grupo'}</button><button class="text-action" data-action="moderate-post" data-id="${esc(post.id)}">Remover publicação</button>`:''}</div></article>`;
 const summary=`<div><p class="eyebrow">${esc(group.hobby)} · ${esc(group.location||'Online')}</p>
 <p class="group-detail-description">${esc(group.description||'Encontre pessoas que amam esse hobby.')}</p></div>`;
 return modalWrap(group.name,`${joined?`<div class="community-card-intro group-detail-intro"><div class="cover community-mark ${topicColor(group.hobby)}" aria-hidden="true"><span>${emoji(group.hobby)}</span></div>${summary}</div>`:
 `<img class="community-invite-art" src="./brand/HH-COMMUNITY-01.webp" alt="Um grupo se encontra em um parque." width="1448" height="1086" decoding="async"><div class="group-detail-intro">${summary}</div>`}
 <div class="group-detail-actions">
 ${joined?`<button type="button" class="btn btn-primary btn-small" data-action="group-post" data-id="${esc(group.id)}">${icon('plus')} Publicar</button>`:''}
 ${joined&&state.user?.emailVerified?`<button type="button" class="btn btn-soft btn-small" data-action="open-hobbyhub-now" data-id="${esc(group.id)}">HobbyHub Now</button>`:''}
 <button type="button" class="btn btn-outline btn-small" data-action="browse-group-activities" data-id="${esc(group.id)}" aria-controls="group-activities">Atividades</button>
 </div>
 ${firstSteps?`<section class="card" style="padding:16px;margin:14px 0"><h3>Primeiros passos no grupo</h3>
 <div class="toggle-row" style="flex-wrap:wrap"><button type="button" class="btn btn-primary btn-small" data-action="introduce-group" data-id="${esc(group.id)}">${introductionDraft?'Continuar apresentação':'Apresentar-me'}</button>
 <button type="button" class="btn btn-outline btn-small" data-action="browse-group-conversations" data-id="${esc(group.id)}">Ver as conversas</button>
 ${pinned&&welcoming?`<button type="button" class="text-action" data-action="comments" data-id="${esc(pinned.id)}">Responder à publicação fixada</button>`:''}</div></section>`:''}
 ${introductionDraft&&!firstSteps?`<div style="margin:12px 0"><button type="button" class="btn btn-outline btn-small" data-action="introduce-group" data-id="${esc(group.id)}">Continuar apresentação</button></div>`:''}
 ${welcoming&&!joined?`<section class="card" style="padding:16px;margin:14px 0"><h3>Participe desta comunidade</h3>
 <p class="mini muted">Entre para publicar, conversar sobre o hobby e conhecer quem já participa.</p>
 <button class="btn btn-primary btn-small" data-action="join-group" data-id="${esc(group.id)}" ${state.updatingGroup?'disabled':''}>Participar</button></section>`:''}
 <div class="group-detail-links"><span class="pill">${icon('users')} ${(group.members||[]).length} membros</span>
 ${!joined&&!welcoming?`<button class="btn btn-primary btn-small" data-action="join-group" data-id="${esc(group.id)}" ${state.updatingGroup?'disabled':''}>+ Participar</button>`:''}
 <button class="text-action" data-action="copy-group-invite" data-id="${esc(group.id)}">Copiar convite</button></div>
 ${joined?renderCommunityWeek(group):''}
 <section aria-labelledby="group-conversations">
 <div class="section-head"><h2 id="group-conversations" tabindex="-1">Conversas do grupo</h2></div>
 ${pinned?renderGroupPost(pinned,true):''}
 ${posts.length?posts.map(post=>renderGroupPost(post)).join(''):pinned?'':groupConversationEmpty(group,joined)}
 </section>
 <section class="group-detail-activities" aria-labelledby="group-activities">
 <div class="section-head"><h2 id="group-activities" tabindex="-1">Atividades da comunidade</h2></div>
 ${joined?`<div class="group-activity-heading"><h3>Enquetes</h3><button class="text-action" data-action="group-polls" data-id="${esc(group.id)}">Ver enquetes</button></div>`:''}
 <div class="group-activity-heading"><h3>Próximos eventos</h3>${joined?`<button class="text-action" data-action="group-event" data-id="${esc(group.id)}">${icon('plus')} Criar evento</button>`:''}</div>
 ${events.length?events.map(event=>eventCard(event,true)).join(''):'<p class="tip">Nenhum encontro marcado ainda.</p>'}
 ${joined?`<details class="card" data-group-introductions="${esc(group.id)}" style="padding:14px;margin:16px 0" ${state.openGroupIntroductions===group.id?'open':''}><summary style="cursor:pointer;font-weight:800">Apresentações (${introductions.length})</summary>
 <div class="form-stack" style="margin-top:12px">${introductions.length?introductions.map(post=>`<article class="card" style="padding:12px">
 <strong>${esc(authorName(post))}</strong>
 <p class="post-copy">${esc(short(post.content?.trim()||'Apresentação com foto ou vídeo',200))}</p>
 <button type="button" class="text-action" data-action="comments" data-id="${esc(post.id)}" aria-label="Abrir apresentação de ${esc(authorName(post))}">Abrir apresentação</button>
 ${groupWelcomeControls(post)}
 </article>`).join(''):'<p class="mini muted">Ainda não há apresentações neste grupo.</p>'}</div></details>`:''}
 ${weeklyQuestion?`<section class="card form-stack" aria-label="Pergunta da semana" style="padding:14px;margin:16px 0">
 <h3 style="margin:0;font-size:16px">Pergunta da semana</h3>
 <p class="post-copy">${esc(short(weeklyQuestion.content?.trim()||'Abra a publicação para ver a pergunta.',240))}</p>
 <div class="toggle-row weekly-question-actions"><button type="button" class="btn btn-primary btn-small" data-action="comments" data-id="${esc(weeklyQuestion.id)}">Abrir conversa</button>
 ${joined?`<button type="button" class="btn btn-outline btn-small" data-action="share-weekly-question" data-id="${esc(weeklyQuestion.id)}">${icon('send')} Compartilhar pergunta</button>`:''}
 ${canManage?`<button type="button" class="text-action" data-action="clear-weekly-question" data-id="${esc(weeklyQuestion.id)}">Retirar destaque</button>`:''}</div></section>`:''}
 ${joined||canManage?`<div style="margin:12px 0"><button type="button" class="text-action" data-action="open-weekly-question-history" data-id="${esc(group.id)}">Histórico de perguntas da semana</button></div>`:''}
 </section>
 ${renderGroupModeration(group)}
 ${joined?`<div class="group-detail-links">
 ${renderCommunityMute(group.id)}
 ${state.savedDiscoveryGroupIds.has(group.id)?saveDiscoveryGroupButton(group):''}
 <button class="btn btn-outline btn-small" data-action="join-group" data-id="${esc(group.id)}" ${state.updatingGroup?'disabled':''}>Sair do grupo</button>
 </div>`:''}
 `);
 }
 if(state.modal==='group')return modalWrap('Criar comunidade',`<form id="group-form" data-draft="true" class="form-stack"><div class="field"><label>Nome do grupo</label><input class="input" name="name" required minlength="3" maxlength="75" placeholder="Ex.: Fotógrafos da Serra"></div><div class="field"><label>Principal hobby</label>${topicSelect()}</div><div class="field"><label>Descrição</label><textarea class="textarea" name="description" maxlength="600" required placeholder="Que tipo de experiências vocês querem compartilhar?"></textarea></div><div class="field"><label>Cidade ou região</label><input class="input" name="location" maxlength="90" value="${esc(myLocation())}" required></div><div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close">Cancelar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Criar grupo ${icon('arrow')}</button></div></form>`);
 if(state.modal==='event'){
 const eventGroup=state.groups.find(group=>group.id===state.eventGroupId);
 const template=state.eventTemplate;
 const fromPoll=template?.source==='poll';
 const guidance=fromPoll?(template.title?'Revise o título sugerido pela enquete e preencha os detalhes do encontro.':'A enquete terminou sem uma opção vencedora. Escolha um título e preencha os detalhes do encontro.')
   :template?'Escolha uma nova data e um horário. Os participantes confirmam presença novamente.':'';
 return modalWrap(template&&!fromPoll?'Nova edição do evento':eventGroup?`Evento em ${eventGroup.name}`:'Organizar encontro',`<form id="event-form" data-draft="true" class="form-stack">${guidance?`<p class="tip">${guidance}</p>`:''}<div class="field"><label>Título do evento</label><input class="input" name="title" maxlength="90" minlength="3" required placeholder="Ex.: Caminhada fotográfica na praça" value="${esc(template?.title)}"></div>
 <div class="field-grid"><div class="field"><label>Dia</label><input class="input" type="date" name="date" required min="${today()}"></div><label class="field">Horário de início<input class="input" name="time" type="time" required></label></div>
 <label class="field">Horário de término (opcional)<input class="input" name="endTime" type="time"></label>
 <div class="field"><label>Interesse</label>${topicSelect(template?.hobby||eventGroup?.hobby)}</div>
 ${eventFormatFields(template?eventFormat(template):'in-person',template&&eventFormat(template)==='in-person'?template.location:'','',template?.timeZone,template?.city)}
 <label class="field">Número de vagas (opcional)<input class="input" type="number" name="capacity" min="2" max="200" step="1" value="${esc(template?.capacity)}" placeholder="Em branco para vagas ilimitadas"></label>
 <div class="field"><label>Descrição</label><textarea class="textarea" name="description" maxlength="800" required placeholder="O que vai acontecer e o que as pessoas precisam saber?">${esc(template?.description)}</textarea></div>
 <div class="tip">Por segurança, prefira locais públicos. O HobbyHub não verifica automaticamente a identidade de participantes.</div>
 <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close">Cancelar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Criar evento</button></div></form>`);
 }
 if(state.modal==='edit-profile'){
 const p=state.profile;
 return modalWrap('Editar perfil',`<form id="profile-form" class="form-stack"><div class="field-grid"><div class="field"><label>Seu nome</label><input class="input" name="name" value="${esc(p.name)}" maxlength="60" required></div><div class="field"><label>Avatar (emoji)</label><input class="input" name="avatar" value="${esc(p.avatar)}" maxlength="8" required></div></div>
 <div class="field"><label>Sua cidade ou região</label><input class="input" name="location" value="${esc(state.editProfileCity||'')}" maxlength="90" autocomplete="address-level2"><small class="mini muted">Sua cidade fica privada e permite encontrar sua sala local.</small></div><div class="field"><label>Um pouco sobre você</label><textarea class="textarea" name="bio" maxlength="300">${esc(p.bio)}</textarea></div>
 <div class="field"><label>Seus hobbies (separados por vírgula)</label><input class="input" name="hobbies" maxlength="240" value="${esc((p.hobbies||[]).join(', '))}" placeholder="Fotografia, Leitura, Games"></div>
 ${sharedMediaFields(p)}
 <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close">Cancelar</button><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Salvar alterações</button></div></form>`);
 }
 if(state.modal==='comments'){
 const post=state.posts.find(p=>p.id===state.selectedPost);
 if(!post)return modalWrap('Publicação indisponível','<p>Esta publicação não está disponível no momento.</p>');
 const canModerate=post?.groupId&&canManageGroup(state.groups.find(group=>group.id===post.groupId));
 const belongsToGroup=state.groups.find(group=>group.id===post.groupId)?.members?.includes(me());
 const parent=state.comments.find(item=>item.id===state.commentReplyId&&!item.parentId);
 return modalWrap('Conversas sobre a publicação',`<div class="post-discussion" id="post-discussion" data-post-discussion="${esc(post.id)}" role="region" aria-label="Publicação e comentários" tabindex="0">
 <article class="card discussion-post">
 <div class="post-head">${avatar({avatar:member(post.userId)?.avatar||post.userAvatar})}
 <div class="author"><strong>${esc(authorName(post))}</strong><small>${when(post.createdAt)}${post.editedAt?' · Editado':''}</small></div>
 ${postOptionsButton(post)}</div>
 ${post.content?`<p class="post-copy">${esc(post.content)}</p>`:''}
 ${renderSharedMedia(post,'na publicação')}${recapEventButton(post)}${groupWelcomeControls(post)}</article>
 <div class="comment-list">${state.comments.length?renderCommentThreads(belongsToGroup,canModerate):'<p class="tip">Ainda não há comentários. Comece a conversa!</p>'}</div>
 </div>
 <form id="comment-form" data-draft="true" data-draft-key="${esc(`comment:${me()}:${state.selectedPost}:${state.commentReplyId||''}`)}" class="comment-composer">
 ${state.commentReplyId?`<div class="comment-reply-context">
 <strong id="comment-reply-context">${parent?`Respondendo a ${esc(member(parent.userId)?.name||parent.userName||'Pessoa')}`:'Comentário original indisponível'}</strong>
 ${parent?.text?`<p>${esc(short(parent.text,100))}</p>`:''}
 <div class="comment-reply-actions">
 ${parent?`<button class="text-action" type="button" data-action="view-replied-comment" data-id="${esc(parent.id)}">Ver comentário</button>`:''}
 <button class="text-action" type="button" data-action="cancel-comment-reply" ${state.busy?'disabled':''}>Cancelar resposta</button></div></div>`:''}
 <div class="comment-composer-fields"><label class="sr-only" for="comment-text">${parent?'Sua resposta':'Seu comentário'}</label>
 <textarea id="comment-text" class="textarea" name="text" rows="2" required maxlength="800" ${state.commentReplyId?'aria-describedby="comment-reply-context"':''} placeholder="${parent?'Escreva sua resposta…':'Escreva um comentário…'}"></textarea>
 <button class="btn btn-primary" type="submit" aria-label="${parent?'Enviar resposta':'Enviar comentário'}" ${state.busy||(state.commentReplyId&&!parent)?'disabled':''}>${icon('send')}<span>Enviar</span></button></div></form>`);
 }
 if(state.modal==='quiz'){
 const categories={creative:['Arte','Fotografia','Música'],curious:['Leitura','Tecnologia','Games'],social:['Gastronomia','Esportes','Viagens'],calm:['Natureza','Bem-estar','Fotografia']};
 const labels={creative:'Quero criar algo',curious:'Quero aprender',social:'Quero conhecer pessoas',calm:'Quero desacelerar'};
 const picks=categories[state.quizMood]||[];
 return modalWrap('Descubra um novo hobby',`<p class="muted" style="font-size:13px">Qual dessas experiências combina mais com o seu momento?</p>
 <div class="grid-two">${Object.keys(labels).map(k=>`<button class="topic ${state.quizMood===k?'active':''}" data-action="quiz-mood" data-value="${k}" style="white-space:normal;justify-content:center;min-height:73px">${esc(labels[k])}</button>`).join('')}</div>
 ${picks.length?`<div class="section-head"><h2>Que tal experimentar...</h2></div><div class="form-stack">${picks.map(k=>`<button class="card" style="padding:12px;display:flex;align-items:center;gap:14px;text-align:left" data-action="quiz-topic" data-topic="${esc(k)}"><span style="font-size:25px">${emoji(k)}</span><strong style="flex:1">${esc(k)}</strong>${icon('arrow')}</button>`).join('')}</div><p class="tip" style="margin-top:15px">Esta é uma sugestão exploratória, não uma avaliação psicológica nem uma recomendação gerada por IA.</p>`:''}`);
 }
 if(state.modal==='person'){
 const person=member(state.viewUser);
 if(!person)return modalWrap('Perfil não encontrado','<p class="tip">Não encontramos esse usuário entre os perfis disponíveis.</p>');
 const followed=state.followingIds.includes(person.uid);
 const view=state.personProfileView;
 const posts=view==='posts'&&!state.blockedIds.includes(person.uid)?state.posts.filter(post=>post.userId===person.uid&&!post.groupId):[];
 return modalWrap('Conhecer pessoa',`<div class="card profile-card"><div class="profile-cover"></div><div class="profile-info">${avatar(person,true)}
 <div class="profile-topline"><div><h2>${esc(person.name)}</h2><p>${icon('map')} ${esc(person.location||'Brasil')}</p></div></div>
 <p>${esc(person.bio||'Apaixonado por novas experiências!')}</p>${profileInterests(person,state.profile)}
 <div class="toggle-row profile-actions"><button type="button" class="btn ${followed?'btn-outline':'btn-soft'}" data-action="follow" data-id="${esc(person.uid)}" aria-pressed="${followed}">${followed?'Seguindo':'Seguir'}</button><button class="btn btn-primary" data-action="open-dm" data-id="${esc(person.uid)}">${icon('chat')} Conversar</button></div>
 <div class="toggle-row profile-actions">${blockButton(person.uid)}${reportButton('profile',person.uid,'perfil')}</div></div></div>
 ${profileNavigation(view,'person')}
 <section id="person-profile-content" aria-label="${profileViews[view]}">${view==='media'?renderProfileMedia(person)||'<p class="tip">Nenhuma foto ou vídeo no perfil.</p>':view==='posts'?posts.length?posts.map(postCard).join(''):'<p class="tip">Nenhuma publicação disponível.</p>':`
 ${state.testimonialStatus?`<p class="tip">${esc(state.testimonialStatus)}</p>`:renderTestimonials(state.visibleTestimonials)}
 ${state.sentTestimonial?`<div class="toggle-row"><small>${state.sentTestimonial.approved?'Seu depoimento está visível.':'Seu depoimento aguarda aprovação.'}</small><button class="text-action" data-action="testimonial-withdraw">Retirar depoimento</button></div>`:state.testimonialStatus?'':`
 <form id="testimonial-form" data-draft="true" data-draft-key="testimonial:${esc(person.uid)}" class="form-stack"><label class="field">Escrever depoimento<textarea class="textarea" name="text" maxlength="600" required></textarea></label><p class="tip">A pessoa que recebe decide se o depoimento aparece no perfil.</p><button class="btn btn-primary" type="submit">Enviar depoimento</button></form>`}`}</section>`);
 }
 if(state.modal==='report'&&state.reportTarget){
 const target=state.reportTarget;
 const label=mediaReportLabels[target.media]||{post:'publicação',comment:'comentário',profile:'perfil',testimonial:'depoimento',communityMessage:'mensagem',privateMessage:'mensagem'}[target.targetType];
 return modalWrap(`Denunciar ${label}`,`<p class="tip">${target.groupId?'A denúncia será revisada pela moderação desta comunidade.':target.targetType==='privateMessage'?'O registro identifica apenas a mensagem selecionada e inclui o motivo e os detalhes que você informar.':'A denúncia será revisada pela equipe de moderação.'}</p>
 ${target.targetText?`<blockquote class="card" style="padding:12px;margin:12px 0">${esc(short(target.targetText,280))}</blockquote>`:''}
 <form id="report-form" data-draft="true" class="form-stack"><label class="field">Motivo<select name="reason" class="select"><option>Spam</option><option>Assédio ou ofensa</option><option>Golpe ou fraude</option><option>Conteúdo impróprio</option><option>Outro</option></select></label><label class="field">Detalhes (opcional)<textarea class="textarea" name="details" maxlength="500" placeholder="Descreva o problema..."></textarea></label><button class="btn btn-primary" type="submit" ${state.busy?'disabled':''}>Enviar denúncia</button></form>`);
 }
 return '';
}
function localDateKey(date) {
 return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function today(){return localDateKey(new Date());}
function tomorrow(date=new Date()){
 return localDateKey(new Date(date.getFullYear(),date.getMonth(),date.getDate()+1));
}
function scheduleEventReminderRefresh(){
 clearTimeout(state.eventReminderTimer);
 const uid=me();
 if(!uid)return;
 const date=new Date();
 const midnight=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1);
 const time=date.toTimeString().slice(0,5);
 const next=confirmedEventsToday(date).map(viewerEventSchedule).find(schedule=>schedule.time>=time);
 let refresh=midnight.getTime();
 if(next){
   const [hour,minute]=next.time.split(':').map(Number);
   const minutesUntilNext=(hour-date.getHours())*60+minute-date.getMinutes();
   refresh=date.getTime()+(minutesUntilNext+1)*60000-date.getSeconds()*1000-date.getMilliseconds();
 }
 state.eventReminderTimer=setTimeout(()=>{
   if(me()!==uid)return;
   scheduleEventReminderRefresh();
   loadHomeEventRooms();
   render();
 },Math.min(refresh,midnight.getTime())-date.getTime());
}
function captureDrafts(){
 document.querySelectorAll('form[data-draft]').forEach(f=>{
   const values={};f.querySelectorAll('input[name],textarea[name],select[name]').forEach(el=>{if(el.type!=='file')values[el.name]=el.value;});
   state.drafts.set(f.dataset.draftKey||f.id,values);
 });
}
function privateMessageDraftKey(peer=state.chatTarget?.uid){
 const uid=me();
 return uid&&peer?'hobbyhub-dm-draft:'+encodeURIComponent(uid)+':'+encodeURIComponent(peer):'';
}
function readPrivateMessageDraft(key){
 if(!key)return null;
 try{
   const draft=JSON.parse(localStorage.getItem(key)||'null');
   if(!draft)return null;
   const message=typeof draft.message==='string'?draft.message.slice(0,1500):'';
   const replyTo=typeof draft.replyTo==='string'?draft.replyTo:'';
   return {message,replyTo};
 }catch{return null;}
}
function savePrivateMessageDraft(key,message,replyTo){
 if(!key)return;
 try{
   if(message||replyTo)localStorage.setItem(key,JSON.stringify({message,replyTo}));
   else localStorage.removeItem(key);
 }catch{}
}
function saveCurrentPrivateMessageDraft(message=document.getElementById('message-text')?.value){
 if(state.chatMode!=='direct')return;
 const key=privateMessageDraftKey();
 savePrivateMessageDraft(key,message??readPrivateMessageDraft(key)?.message??'',state.directReply?.id||'');
}
function postDraftPrefix(uid){
 return 'hobbyhub-post-draft:'+encodeURIComponent(uid)+':';
}
function introductionDraftKey(groupId){
 const uid=me();
 return uid&&groupId?postDraftPrefix(uid)+'intro:'+encodeURIComponent(groupId):'';
}
function postDraftKey(){
 const uid=me();
 if(!uid||state.composingRecapId)return '';
 if(state.composingIntroduction)return introductionDraftKey(state.composingGroup);
 const scope=state.composingGroup?'group:'+encodeURIComponent(state.composingGroup):'feed';
 return postDraftPrefix(uid)+scope;
}
function postDraftMedia(value){
 return Object.fromEntries(Object.entries(sharedMediaFieldsLimits).map(([name,limit])=>[name,String(value(name)||'').slice(0,limit)]));
}
function readPostDraft(key){
 if(!key)return null;
 try{
   const draft=JSON.parse(localStorage.getItem(key)||'null');
   if(typeof draft?.content!=='string')return null;
   const media=postDraftMedia(name=>draft[name]);
   if(!draft.content.trim()&&!Object.values(media).some(Boolean))return null;
   const updatedAt=Number.isFinite(draft.updatedAt)&&draft.updatedAt>0&&draft.updatedAt<=8640000000000000?draft.updatedAt:null;
   return {content:draft.content.slice(0,2000),hobby:typeof draft.hobby==='string'?draft.hobby:'',format:draft.format==='highlight'?'highlight':'text',...media,updatedAt};
 }catch{return null;}
}
function removePostDraft(key){
 try{localStorage.removeItem(key);}catch{}
}
function savePostDraft(form){
 const key=form.dataset.draftKey;
 if(state.modal!=='compose'||!key||key!==postDraftKey())return;
 const {content,hobby,format}=form.elements;
 const media=postDraftMedia(name=>form.elements[name]?.value);
 try{
   if(!content.value.trim()&&!Object.values(media).some(Boolean)){
     removePostDraft(key);return;
   }
   const {updatedAt,...previous}=readPostDraft(key)||{};
   const next={content:content.value,hobby:hobby.value,format:format.value,...media};
   if(JSON.stringify(previous)!==JSON.stringify(next))localStorage.setItem(key,JSON.stringify({...next,updatedAt:now()}));
 }catch{}
}
function openPostComposer(dailyPrompt=''){
 const key=postDraftKey();
 state.pendingPostDraft=readPostDraft(key)?key:null;
 openModal('compose',dailyPrompt);
}
function restoreDrafts(){
 document.querySelectorAll('form[data-draft]').forEach(f=>{
   const values=state.drafts.get(f.dataset.draftKey||f.id);
   if(values)f.querySelectorAll('input[name],textarea[name],select[name]').forEach(el=>{if(el.type!=='file'&&Object.hasOwn(values,el.name))el.value=values[el.name];});
   if(f.id==='post-form'&&postComposer&&galleryPilotAllowed()){
     for(const [name,{kind,previewLabel}] of Object.entries(postGalleryFields)){
       const file=postComposer.files[name];
       if(!file)continue;
       const description=kind==='image'?f.elements.photoDescription?.value.trim():'';
       f.querySelector(`[data-post-file-preview="${name}"]`)?.append(uploadedMediaElement(file,kind,description||previewLabel));
     }
   }
   if(f.id==='event-form'||f.id==='event-edit-form')syncEventFormatFields(f);
 });
}
function clearSubmittedDraft(formId,key,field,value) {
 const current=document.getElementById(formId);
 if(current?.dataset.draftKey===key){
   const input=current.elements[field];
   if(input.value===value)input.value='';
 }
 if(state.drafts.get(key)?.[field]===value)state.drafts.delete(key);
}
function actionFocusKey(element){
 if(!element?.dataset?.action)return '';
 const {action,id,tab,value}=element.dataset;
 return JSON.stringify([action,id,tab,value,element.closest('nav')?.getAttribute('aria-label'),
   action==='view-event'?element.textContent.trim():'']);
}
function findActionFocus(container,key){
 return key&&[...container.querySelectorAll('[data-action]')].find(element=>
   actionFocusKey(element)===key&&!element.disabled&&element.getClientRects().length);
}
function handleDialogKey(event){
 if(event.isComposing||event.defaultPrevented)return;
 if(!state.modal){
   if(event.key==='Escape'&&state.tab==='messages'&&state.chatMode!=='direct'&&(state.communitySearch?.key===communityReadingKey()||state.communitySavedPanel===communityReadingKey())){
     event.preventDefault();
     const button=state.communitySavedPanel?'toggle-community-saved':'toggle-community-search';
     state.communitySearch=null;state.communitySavedPanel=null;render();document.getElementById(button)?.focus();return;
   }
   if(event.key==='Escape'&&state.tab==='messages'&&(state.directMessageMenu||state.mobileChatOptions)){
     event.preventDefault();
     const target=state.directMessageMenu?'toggle-direct-message-menu':'toggle-mobile-chat-options';
     const id=state.directMessageMenu?.id;
     state.directMessageMenu=null;state.directReactionPicker=null;state.mobileChatOptions=false;state.directMuteMenu=null;
     render();
     [...document.querySelectorAll(`[data-action="${target}"]`)].find(button=>!id||button.dataset.id===id)?.focus();
   }
   return;
 }
 const dialog=document.querySelector('.modal');
 if(!dialog)return;
 if(event.key==='Escape'){event.preventDefault();closeModal();return;}
 if(event.key!=='Tab')return;
 const targets=[...dialog.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')]
   .filter(element=>element.tabIndex>=0&&!element.matches(':disabled')&&element.getClientRects().length);
 const current=targets.indexOf(document.activeElement);
 if(!targets.length||current<0||(event.shiftKey?current===0:current===targets.length-1)){
   event.preventDefault();
   (targets[event.shiftKey?targets.length-1:0]||dialog).focus();
 }
}
function render() {
 if(voiceDraft&&(voiceDraft.uid!==me()||voiceDraft.thread!==voiceConversation()))clearVoiceDraft();
 if(state.modal!=='compose')postComposer=null;
 const container=root();if(!container)return;
 syncSavedCommentView();
 const active=document.activeElement;
 const focusId=active?.id||null;
 const actionKey=actionFocusKey(active);
 const formId=active?.form?.id,fieldName=active?.name,draftKey=active?.form?.dataset.draftKey;
 const previousModal=container.querySelector('.modal');
 const modalView=previousModal?.dataset.view,modalScroll=previousModal?.scrollTop;
 const previousDiscussion=previousModal?.querySelector('[data-post-discussion]');
 const discussionScroll=previousDiscussion?.scrollTop;
 const cursor=active&&typeof active.selectionStart==='number'?{start:active.selectionStart,end:active.selectionEnd}:null;
 const eventTabsScroll=document.getElementById('event-agenda-tabs')?.scrollLeft||0;
 const chatLog=document.getElementById('chat-log');
 const wasNearBottom=chatLog?chatLog.scrollHeight-chatLog.scrollTop-chatLog.clientHeight<(chatLog.dataset.communityReading?4:75):false;
 const wasVisible=Boolean(chatLog?.clientHeight);
 const chatScroll=chatLog?.scrollTop||0;const pageScroll=window.scrollY;
 captureDrafts();document.body.classList.toggle('dark',state.dark);
 for(const url of privateMediaUrls)URL.revokeObjectURL(url);
 privateMediaUrls.clear();
 container.innerHTML=state.boot?`<div class="splash"><span class="splash-mark" aria-hidden="true"><img class="mark-day" src="./brand/symbol.svg" alt="" width="60" height="60"><img class="mark-night" src="./brand/symbol-light.svg" alt="" width="60" height="60"></span><h1>HobbyHub</h1><p>Conectando suas paixões...</p></div>`:
 state.initError?`<div class="splash"><span class="splash-mark" aria-hidden="true"><img class="mark-day" src="./brand/symbol.svg" alt="" width="60" height="60"><img class="mark-night" src="./brand/symbol-light.svg" alt="" width="60" height="60"></span><h2>Não conseguimos conectar</h2><p>${esc(state.initError)}</p><button class="btn btn-primary" data-action="reload">Tentar novamente</button></div>`:
 !state.user?renderAuth():((ageEntryPilot||state.ageEntryRequired)&&state.ageEntryState!=='verified_adult_live'?renderAgeEntry():state.ageProfileSetup?renderAgeProfileSetup():renderLayout());
 restoreDrafts();
 const nextModal=container.querySelector('.modal');
 const sameDialog=nextModal&&modalView===nextModal.dataset.view;
 if(nextModal){
   if(!previousModal)state.modalReturnFocus=state.modalReturnFocus||{id:focusId,key:actionKey};
   for(const child of container.children)if(child!==nextModal.parentElement)child.inert=true;
 }
 const nextForm=formId&&document.getElementById(formId);
 const field=focusId?document.getElementById(focusId):fieldName&&nextForm?.dataset.draftKey===draftKey?nextForm?.elements.namedItem(fieldName):null;
 let next=field;
 if(nextModal)next=sameDialog?(nextModal.contains(field)?field:findActionFocus(nextModal,actionKey)||nextModal):nextModal;
 else if(previousModal){
   const opener=state.modalReturnFocus;
   state.modalReturnFocus=null;
   next=(opener?.id&&document.getElementById(opener.id))||findActionFocus(container,opener?.key);
   if(!next){
     next=container.querySelector('h1');
     next?.setAttribute('tabindex','-1');
   }
 }else if(!next)next=findActionFocus(container,actionKey);
 if(next&&document.activeElement!==next){
   next.focus({preventScroll:true});
   if(cursor&&typeof next.setSelectionRange==='function')try{next.setSelectionRange(cursor.start,cursor.end);}catch{}
 }
 if(sameDialog)nextModal.scrollTop=modalScroll;
 const nextDiscussion=nextModal?.querySelector('[data-post-discussion]');
 if(nextDiscussion&&previousDiscussion?.dataset.postDiscussion===nextDiscussion.dataset.postDiscussion)nextDiscussion.scrollTop=discussionScroll;
 const eventTabs=document.getElementById('event-agenda-tabs');if(eventTabs)eventTabs.scrollLeft=eventTabsScroll;
 const nextChat=document.getElementById('chat-log');if(nextChat)restoreChatScroll(wasVisible?chatLog:null,nextChat,chatScroll,wasNearBottom);
 window.scrollTo({top:pageScroll,behavior:'instant'});
}
function updateMobileViewport(){
 const viewport=window.visualViewport;
 if(!viewport)return;
 const root=document.documentElement;
 const inset=Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop);
 const keyboard=Math.abs(viewport.scale-1)<0.01&&window.innerHeight-viewport.height>100;
 root.classList.toggle('keyboard-open',keyboard);
 if(keyboard){
   root.style.setProperty('--keyboard-inset',inset+'px');
   root.style.setProperty('--visible-top',viewport.offsetTop+'px');
   root.style.setProperty('--visible-height',viewport.height+'px');
 }
}
function clearContentLink(){
 if(/^#(?:post|group|event|comment|now-match)=/.test(window.location.hash)){
   window.history.replaceState(null,'',window.location.pathname+window.location.search);
 }
}
function closeModal(){
 state.localDraftToDiscard=null;
 state.savedEventSearchNews=null;
 state.directMessageEditor=null;
 state.myCommentActivity=null;
 state.savedNotePostId=null;
 state.editingSavedCollectionId=null;
 state.collectionPostId=null;
 state.commentEditor=null;
 state.commentReplyId=null;
 state.expandedCommentReplies.clear();
 state.postEditor=null;
 state.pendingPostDraft=null;
 state.eventRoom=null;
 state.eventConflict=null;
 state.composingRecapId=null;
 clearContentLink();
 state.drafts.clear();state.modal=null;state.reportTarget=null;state.selectedPost=null;state.selectedGroup=null;state.composingGroup=null;state.composingIntroduction=false;state.viewUser=null;if(state.commentUnsub){state.commentUnsub();state.commentUnsub=null;}state.comments=[];render();void markOpenConversationRead();}
function openModal(name,dailyPrompt=''){
 state.drafts.clear();
 postComposer=name==='compose'?{files:{},dailyPrompt:(dailyConversationPrompts.includes(dailyPrompt)||weeklyChallenges.includes(dailyPrompt)||creatorPrompt(dailyPrompt))?dailyPrompt:''}:null;
 state.modal=name;render();
}
function setTab(tab){
 homeLocalRequest=null;
 if(tab!=='messages'){state.communitySearch=null;state.communitySavedPanel=null;state.mobileChatOpen=false;state.mobileChatOptions=false;state.directMessageMenu=null;state.mobileChatListScroll=0;closeAllSavedDirectMessages();state.directSavedLimit=0;state.directSearch=null;state.directLinksLimit=0;state.directEventLimit=0;state.directReactionPicker=null;}
 if(tab!=='saved')state.savedSelection=null;
 clearContentLink();state.welcomePending=false;state.tab=tab;state.modal=null;state.drafts.clear();render();
 void markOpenConversationRead();
 if(tab==='events'){
   if(['invites','sent-invites'].includes(state.eventFilter))void loadEventInvitations();
   else void loadPersonalHistory();
 }
 if(tab==='home')loadHomeEventRooms();
 window.scrollTo({top:0,behavior:'instant'});
}
function returnFromPostEditor(){
 const {previous,discussionScroll}=state.postEditor||{};
 state.postEditor=null;
 if(previous){
   state.modal=previous;render();
   if(previous==='comments'){
     const discussion=document.getElementById('post-discussion');
     if(discussion)discussion.scrollTop=discussionScroll||0;
   }
 }
 else closeModal();
}
function changeTheme(){state.dark=!state.dark;localStorage.setItem('hobbyhub-theme',state.dark?'dark':'light');render();}
async function startDirect(uid,messageId='',suggestedMessage=''){
 const focusOnOpen=!messageId;
 const sender=me();
 if(!sender||!uid||uid===sender)return;
 const p=member(uid);const id=threadId(sender,uid);
 const threadData={participants:[sender,uid].sort(),createdAt:now(),names:{[sender]:myName(),[uid]:p?.name||'Pessoa'}};
 await attempt(async()=>{
   // Transação evita que duas pessoas sobrescrevam a mesma conversa ao criá-la.
   try{await firebase.runTransaction(db,async(transaction)=>{
     const thread=await transaction.get(dmRef(id));
     if(!thread.exists()){
       transaction.set(dmRef(id),threadData);
     }else{
       const marker=ref('members',sender,'privateUnread',id);
       if((await transaction.get(marker)).exists())transaction.delete(marker);
     }
   });}catch(error){
     if(contactPilot.enabled&&error?.code==='permission-denied'&&me()===sender&&!messageId){openContactRequest(uid);return;}
     throw error;
   }
   if(me()!==sender)return;
   const draftKey=privateMessageDraftKey(uid);
   const draft=readPrivateMessageDraft(draftKey);
   const sameChat=state.tab==='messages'&&state.chatMode==='direct'&&state.chatTarget?.uid===uid;
   const composer=sameChat?document.getElementById('message-text'):null;
   const seedDraft=suggestedMessage&&!state.blockedIds.includes(uid)&&!draft?.message&&!draft?.replyTo&&!composer?.value&&!(sameChat&&state.directReply);
   if(seedDraft){
     savePrivateMessageDraft(draftKey,suggestedMessage,'');
     if(composer)composer.value=suggestedMessage;
   }
   stopDirectSavedMessages();
   if(state.messageUnsub)state.messageUnsub();
   closeAllSavedDirectMessages();state.directMuteMenu=null;
   if(isMobileChatLayout()&&state.tab==='messages'&&!state.mobileChatOpen)state.mobileChatListScroll=window.scrollY;
   state.mobileChatOpen=true;state.mobileChatOptions=false;state.directMessageMenu=null;
   state.chatMode='direct';state.chatTarget={uid,name:p?.name||'Pessoa da comunidade'};
   void refreshPrivateAudioPilot(id);
   state.directSearch=null;state.directLinksLimit=0;state.directEventLimit=0;state.directHistoryAnchor=null;state.directReply=null;state.directReactionPicker=null;
   const replyTo=draft?.replyTo;
   if(replyTo)state.directReply={id:replyTo};
   state.directMessages=[];state.tab='messages';state.modal=null;state.drafts.clear();
   if(seedDraft)state.drafts.set(`message-form:${sender}:direct:${uid}`,{message:suggestedMessage});
   state.directSavedUnsub=firebase.onSnapshot(col('members',sender,'privateSaved',id,'messages'),snapshot=>{
     if(me()!==sender||state.chatTarget?.uid!==uid)return;
     state.directSavedIds=new Set(snapshot.docs.map(doc=>doc.id));
     render();
   },error=>{
     if(me()!==sender||state.chatTarget?.uid!==uid)return;
     state.alerts=[...new Set([...state.alerts,'Não foi possível carregar as mensagens salvas.'])];render();
   });
   state.messageUnsub=firebase.onSnapshot(directMessagesCol(id),(snap)=>{
     if(me()!==sender||state.chatTarget?.uid!==uid)return;
     state.directMessages=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
     if(messageId&&state.tab==='messages'&&!state.allSavedDirect&&state.directMessages.some(message=>message.id===messageId)){
       showDirectMessage(messageId);
       messageId='';
     }else render();
     void markOpenConversationRead();
   },(error)=>{state.alerts=[`Falha ao carregar conversa privada: ${friendlyError(error)}`];render();});
 },'openingDirect','Esta conversa privada não está disponível no momento.');
 if(state.tab==='messages'&&state.mobileChatOpen&&state.chatTarget?.uid===uid&&focusOnOpen)focusMobileChat();
}
function contentLink(type,id,commentId='') {
 const link=new URL(window.location.pathname,window.location.origin);
 link.hash=`${type}=${encodeURIComponent(id)}${commentId?':'+encodeURIComponent(commentId):''}`;
 return link.href;
}
async function loadEventFeedback(event) {
 const uid=me(),organizer=event?.createdBy===uid;
 if(!feedbackAvailable(event)||(!organizer&&!canReviewEvent(event,uid)))return;
 const feedback={id:event.id,loading:true,entries:[],error:''};
 state.eventFeedback=feedback;render();
 try{
   const path=['events',event.id,'feedback'];
   if(organizer){
     const snapshot=await firebase.getDocs(col(...path));
     feedback.entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));
   }else{
     const snapshot=await firebase.getDoc(ref(...path,uid));
     if(snapshot.exists())feedback.entries=[{...snapshot.data(),id:uid}];
   }
 }catch(error){
   feedback.error=friendlyError(error);
 }finally{
   feedback.loading=false;
   if(me()===uid&&state.eventFeedback===feedback&&state.modal==='event-detail')render();
 }
}
function openEventDetail(id,questionId='') {
 state.eventConflict=null;
 state.eventRoom=null;
 state.selectedEvent=id;state.eventFeedback=null;state.eventDiscussion=null;state.eventAnswerId=null;state.eventCheckins=null;openModal('event-detail');
 if(me()&&state.events.some(event=>event.id===id&&event.createdBy===me()))void loadEventCheckins(id);
 if(state.events.some(event=>event.id===id))void loadEventQuestions(id,questionId);
 void loadEventFeedback(state.events.find(event=>event.id===id));
 void loadEventRoom();
}
async function loadModerationSelection(groupId,targetId) {
 const group=state.groups.find(item=>item.id===groupId);
 if(group?.createdBy!==me()||!targetId||targetId===me()||!group.members?.includes(targetId)){
   state.moderationSelection=null;render();return;
 }
 const selection={groupId,targetId,loading:true};
 state.moderationSelection=selection;render();
 try{
   const snapshot=await firebase.getDoc(ref('members',targetId,'moderation',groupId));
   selection.status=snapshot.data()?.status;
 }catch(error){
   selection.error=friendlyError(error);
 }finally{
   selection.loading=false;
   if(state.moderationSelection===selection)render();
 }
}
async function loadModerationHistory(groupId) {
 const uid=me();
 const history={groupId,entries:null,error:''};
 state.moderationHistory=history;render();
 try{
   const list=firebase.query(col('groups',groupId,'moderationLog'),firebase.orderBy('removedAt','desc'));
   const snapshot=await firebase.getDocs(list);
   history.entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));
 }catch(error){history.error=friendlyError(error);}
 if(me()===uid&&state.moderationHistory===history&&state.modal==='moderation-history')render();
}
async function loadGroupReportQueue(groupId) {
 const uid=me();
 const queue={groupId,entries:null,error:''};
 state.moderationQueue=queue;render();
 try{
   const list=firebase.query(col('groups',groupId,'reports'),firebase.orderBy('createdAt','desc'));
   const snapshot=await firebase.getDocs(list);
   queue.entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));
 }catch(error){queue.error=friendlyError(error);}
 if(me()===uid&&state.moderationQueue===queue&&state.modal==='group-report-queue')render();
}
function moderationTargetRefs(postId,commentId) {
 return commentId
   ? {content:ref('posts',postId,'comments',commentId),pointer:ref('posts',postId,'removedComments',commentId)}
   : {content:ref('posts',postId),pointer:ref('removedPosts',postId)};
}
async function openNowPushLink(matchId){
 const user=auth?.currentUser;
 if(!state.groupsLoaded||!user?.emailVerified||state.busy||openingNowLink?.user===user)return;
 const request={user,matchId};
 openingNowLink=request;
 try{
   const entries=await nowRequest({user},'notices');
   if(auth.currentUser!==user||window.location.hash!=='#now-match='+matchId)return;
   const notice=entries.find(item=>item.matchId===matchId&&item.expiresAt>now()
     &&!state.blockedIds.includes(item.actorId)&&state.groups.some(group=>group.id===item.groupId&&group.members?.includes(user.uid)));
   if(state.busy)return;
   clearContentLink();
   state.welcomePending=false;
   if(!notice){showToast('Esta sugestão do Now expirou ou está indisponível.');return;}
   markNotificationsRead([{...notice,type:'now-mutual',readKey:'now-mutual:'+matchId+':'+notice.createdAt}]);
   await onAction({dataset:{action:'open-hobbyhub-now',id:notice.groupId,matchId}});
   if(state.modal==='hobbyhub-now')document.getElementById('now-selected-match')?.focus();
 }catch{
   if(auth.currentUser===user&&window.location.hash==='#now-match='+matchId){
     showToast('Não foi possível abrir a sugestão. Abra o aviso no sino ou tente novamente.',true);
   }
 }finally{
   if(openingNowLink===request)openingNowLink=undefined;
 }
}
function openLinkedContent(event) {
 const nowMatch=/^#now-match=([a-f0-9]{64})$/.exec(window.location.hash);
 if(state.user&&nowMatch){void openNowPushLink(nowMatch[1]);return;}
 const comment=/^#comment=([a-zA-Z0-9_-]{1,120}):([a-zA-Z0-9_-]{1,120})$/.exec(window.location.hash);
 const match=/^#(post|group|event)=([a-zA-Z0-9_-]{1,120})$/.exec(window.location.hash);
 if(!state.user||state.modal&&!(event?.type==='hashchange'&&(comment||match?.[1]==='post')))return;
 if(comment){
   state.welcomePending=false;
   if(state.posts.some(post=>post.id===comment[1]))openComments(comment[1],comment[2]);
   return;
 }
 if(!match){
   if(state.welcomePending&&state.groupsLoaded){state.welcomePending=false;openModal('first-visit');}
   return;
 }
 state.welcomePending=false;
 const [,type,id]=match;
 if(type==='post'&&state.posts.some(post=>post.id===id))openComments(id);
 if(type==='group'&&state.groupsLoaded){
   state.tab='groups';state.selectedGroup=id;state.invitedGroupId=id;openModal('group-detail');
 }
 if(type==='event'&&state.eventsLoaded){
   state.tab='events';openEventDetail(id);
 }
}
async function copyGroupInvite(id) {
 if(!state.groups.some(group=>group.id===id))return;
 await copyContentLink(contentLink('group',id),'Link de convite copiado!','Copie o link do convite:');
}
async function copyContentLink(link, confirmation, promptLabel) {
 if(navigator.clipboard?.writeText){
   try {await navigator.clipboard.writeText(link);showToast(confirmation);return;}
   catch(error){console.warn('Não foi possível copiar automaticamente:',error);}
 }
 window.prompt(promptLabel,link);
}
async function shareEvent(event){
 const url=contentLink('event',event.id);
 if(navigator.share){
   const date=/^\d{4}-\d{2}-\d{2}$/.test(event.date)?event.date.split('-').reverse().join('/'):'';
   const schedule=date?date+(event.time?' às '+event.time:'')+(eventTimeZones[event.timeZone]?' ('+eventTimeZones[event.timeZone]+')':''):'';
   const text=[event.title,schedule].filter(Boolean).join(' · ');
   try{await navigator.share({title:event.title,text,url});return;}
   catch(error){if(error?.name==='AbortError')return;}
 }
 await copyContentLink(url,'Link do evento copiado!','Copie o link do evento:');
}
function calendarFile(event,stamp=new Date()){
 return calendarEventsFile([event],stamp);
}
function calendarEventsFile(events, stamp=new Date()) {
 const escapeText=value=>String(value??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[,;]/g,character=>'\\'+character);
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HobbyHub//Eventos//PT-BR',...events.flatMap(event=>{
   const link=contentLink('event',event.id);
   return ['BEGIN:VEVENT',
   `UID:${escapeText(event.id)}@${window.location.hostname}`,
   `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g,'')}`,
   `SEQUENCE:${Number.isSafeInteger(event.revision)&&event.revision>=0?event.revision:0}`,
   `DTSTART:${eventCalendarDateTime(event,event.time)}`,
   ...(eventEndTime(event)?[`DTEND:${eventCalendarDateTime(event,event.endTime)}`]:[]),
   `SUMMARY:${escapeText(event.title)}`,`LOCATION:${escapeText(eventFormat(event)==='online'?'Online':eventLocationWithCity(event))}`,
   `DESCRIPTION:${escapeText([event.description,link].filter(Boolean).join('\n'))}`,`URL:${link}`,'END:VEVENT'];
 }),'END:VCALENDAR'];
 const encoder=new TextEncoder();
 return lines.map(line=>{
   let folded='',bytes=0;
   for(const character of line){
     const size=encoder.encode(character).length;
     if(bytes+size>75){folded+='\r\n ';bytes=1;}
     folded+=character;bytes+=size;
   }
   return folded;
 }).join('\r\n')+'\r\n';
}
function isEventTime(time){
 return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}
function eventEndTime(event){
 return isEventTime(event.time)&&isEventTime(event.endTime)&&event.endTime>event.time?event.endTime:'';
}
function eventTimeInstant(event,time=event.time){
 if(!isEventTime(time))return NaN;
 const input=`${event.date}T${time}:00`;
 if(!Object.hasOwn(eventTimeZones,event.timeZone))return Date.parse(input);
 const wallTime=Date.parse(input+'Z');
 if(!Number.isFinite(wallTime))return NaN;
 if(!eventZoneFormatters.has(event.timeZone)){
   eventZoneFormatters.set(event.timeZone,new Intl.DateTimeFormat('en-US',{timeZone:event.timeZone,timeZoneName:'longOffset'}));
 }
 const parts=eventZoneFormatters.get(event.timeZone);
 const offsetAt=instant=>{
   const name=parts.formatToParts(instant).find(part=>part.type==='timeZoneName')?.value;
   const offset=/^GMT([+-])(\d\d):(\d\d)$/.exec(name);
   return offset?(offset[1]==='-'?-1:1)*(Number(offset[2])*60+Number(offset[3]))*60000:0;
 };
 return wallTime-offsetAt(wallTime-offsetAt(wallTime));
}
function viewerEventSchedule(event){
 const finish=eventEndTime(event);
 const original={date:event.date,time:event.time||'',endTime:finish,endDate:event.date};
 if(!Object.hasOwn(eventTimeZones,event.timeZone)||!hasCalendarSchedule(event))return original;
 const start=new Date(eventTimeInstant(event));
 if(!Number.isFinite(start.getTime()))return original;
 const end=finish?new Date(eventTimeInstant(event,finish)):null;
 return {date:localDateKey(start),time:start.toTimeString().slice(0,5),endTime:end?end.toTimeString().slice(0,5):'',endDate:end?localDateKey(end):localDateKey(start)};
}
function eventScheduleKey(event){
 const {date,time}=viewerEventSchedule(event);
 return `${date||''} ${time||'24:00'}`;
}
function eventTimeLabel(event,schedule=viewerEventSchedule(event)){
 if(!schedule.endTime)return schedule.time;
 return `${schedule.time}–${schedule.endTime}${schedule.endDate!==schedule.date?` (${dateLabel(schedule.endDate)})`:''}`;
}
function eventCalendarDateTime(event,time){
 const instant=Object.hasOwn(eventTimeZones,event.timeZone)?eventTimeInstant(event,time):NaN;
 if(Number.isFinite(instant))return new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g,'');
 return `${event.date.replace(/-/g,'')}T${time.replace(':','')}00`;
}
function validateEventEndTime(time,endTime){
 if(endTime&&!eventEndTime({time,endTime}))throw new Error('O término deve ser depois do início, no mesmo dia.');
}
function hasCalendarSchedule(event){
 return /^\d{4}-\d{2}-\d{2}$/.test(event.date)&&isEventTime(event.time);
}
function canExportEventCalendar(event){
 return Boolean(event&&me()&&event.cancelled!==true&&event.attendees?.includes(me())&&hasCalendarSchedule(event));
}
function eventCalendarButton(event){
 return canExportEventCalendar(event)?`<button class="btn btn-soft btn-small" data-action="event-calendar" data-id="${esc(event.id)}">${event.revision>0?'Baixar calendário atualizado':'Adicionar ao calendário'}</button>`:'';
}
function googleCalendarButton(event){
 if(!canExportEventCalendar(event))return '';
 const start=eventTimeInstant(event);
 const end=eventEndTime(event)?eventTimeInstant(event,event.endTime):start+3600000;
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return '';
 const date=instant=>new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g,'');
 const link=new URL('https://calendar.google.com/calendar/render');
 link.search=new URLSearchParams({
   action:'TEMPLATE',
   text:event.title,
   dates:`${date(start)}/${date(end)}`,
   details:contentLink('event',event.id),
   location:eventFormat(event)==='online'?'Online':eventLocationWithCity(event)
 }).toString();
 return `<a class="btn btn-outline btn-small" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">Adicionar ao Google Agenda</a>`;
}
function downloadEventCalendar(event) {
 if(!hasCalendarSchedule(event)){
   showToast('O evento precisa de uma data e um horário válidos.',true);return;
 }
 downloadCalendar(calendarFile(event),'evento-hobbyhub.ics');
}
function downloadCalendar(file,name){
 downloadFile(file,name,'text/calendar;charset=utf-8');
}
function downloadFile(content,name,type){
 const url=URL.createObjectURL(new Blob([content],{type}));
 const link=document.createElement('a');
 link.href=url;link.download=name;
 document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function focusPostComment(id){
 const target=document.getElementById('post-comment-'+id);
 if(!target)return false;
 target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
 return true;
}
function openComments(postId,focusCommentId=''){
 if(!state.posts.some(p=>p.id===postId))return;
 state.commentEditor=null;
 state.commentReplyId=null;
 state.expandedCommentReplies.clear();
 if(state.commentUnsub)state.commentUnsub();
 state.selectedPost=postId;state.modal='comments';state.comments=[];
 state.commentUnsub=firebase.onSnapshot(col('posts',postId,'comments'),(snap)=>{
   if(state.selectedPost!==postId)return;
   state.comments=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
   const focused=focusCommentId&&state.modal==='comments'?state.comments.find(item=>item.id===focusCommentId):null;
   if(focused?.parentId)state.expandedCommentReplies.add(focused.parentId);
   render();
   if(focused&&focusPostComment(focusCommentId))focusCommentId='';
 },(error)=>{showToast(`Comentários: ${friendlyError(error)}`,true);});
 render();
}
function redirectToExplore(view='people'){
 state.exploreView=Object.hasOwn(exploreViews,view)?view:'people';
 setTab('explore');
}
function openReport(type,id,media='') {
 if(!id||!me())return;
 let target={targetType:type,targetId:id};
 if(type==='contactRequest'){
   if(!contactPilot.enabled||state.modal!=='contact-requests'||!contactPilot.pending.includes(id)||id===me())return;
   target={...target,parentId:'',targetUserId:id,targetText:'Pedido de contato',status:'pending'};
 }else if(type==='post'){
   const post=state.posts.find(item=>item.id===id);
   if(!post||post.userId===me())return;
   if(media&&!((media==='photo'&&(post.photoAsset||mediaUrl(post.photoUrl)))||(media==='video'&&(post.videoAsset||mediaUrl(post.videoUrl)))))return;
   if(state.groups.find(group=>group.id===post.groupId)?.members?.includes(me())){
     target={targetType:'post',groupId:post.groupId,postId:post.id,commentId:'',targetText:post.content};
   }
 }else if(type==='comment'){
   const post=state.posts.find(item=>item.id===state.selectedPost);
   const comment=state.comments.find(item=>item.id===id);
   if(!post||!comment||comment.userId===me()||!state.groups.find(group=>group.id===post.groupId)?.members?.includes(me()))return;
   target={targetType:'comment',groupId:post.groupId,postId:post.id,commentId:id,targetText:comment.text};
 }else{
   let item;
   let parentId='';
   if(type==='profile'){
     const profile=member(id);
     if(media&&!((media==='photo'&&(profile?.photoAsset||mediaUrl(profile?.photoUrl)))||(media==='video'&&(profile?.videoAsset||mediaUrl(profile?.videoUrl)))))return;
     if(profile)item={author:id,text:profile.name};
   }else if(type==='testimonial'){
     const owner=state.modal!=='person';
     parentId=owner?me():state.viewUser;
     const entry=(owner?state.receivedTestimonials:state.visibleTestimonials).find(record=>record.id===id);
     if(entry)item={author:entry.id,text:entry.text};
   }else if(type==='privateMessage'||type==='communityMessage'){
     const direct=type==='privateMessage';
     if(direct&&!state.chatTarget?.uid)return;
     if(direct)parentId=threadId(me(),state.chatTarget.uid);
     if(!direct&&protectedLocalChat&&state.chatMode==='community')parentId=pilotLocalRoom.id;
     const message=(direct?state.directMessages:chatMessages()).find(record=>record.id===id);
     if(media&&!(direct&&media==='audio'&&message?.audioAsset===true&&!message.deletedAt))return;
     if(message)item={author:message.senderId,text:message.text};
   }
   if(!item?.author||item.author===me()||!item.text)return;
   target={...target,parentId,targetUserId:item.author,targetText:item.text,status:'pending'};
 }
 state.reportTarget=Object.hasOwn(mediaReportLabels,media)?{...target,media}:target;
 openModal('report');
}
function trackGroupMediaReport(write,groupId,id,report,status){
 if(report.targetType!=='post'||!report.reporterId||!(/^(foto|vídeo) · .+/.test(report.reason)))return;
 write.set(ref('members',report.reporterId,'groupMediaReportStatuses',id),
   {groupId,status,updatedAt:firebase.serverTimestamp()});
}
async function loadPersonTestimonials(uid) {
 const author=me();
 try {
   const [published,mine]=await Promise.all([
     firebase.getDocs(firebase.query(col('members',uid,'testimonials'),firebase.where('approved','==',true))),
     firebase.getDoc(ref('members',uid,'testimonials',author))
   ]);
   if(me()!==author||state.modal!=='person'||state.viewUser!==uid)return;
   state.visibleTestimonials=published.docs.map(d=>({...d.data(),id:d.id}));
   state.sentTestimonial=mine.exists()?mine.data():null;
   state.testimonialStatus='';
 } catch(error) {
   if(me()!==author||state.modal!=='person'||state.viewUser!==uid)return;
   state.testimonialStatus=friendlyError(error);
 }
 render();
}
async function onAction(btn) {
 const action=btn.dataset.action;
 const id=btn.dataset.id;
 switch(action){
  case 'age-voluntary-enrollment':await attempt(async()=>{
    const user=auth.currentUser,notice=state.ageTransitionStatus;
    if(!ageTransitionClientEnabled||state.ageEntryRequired||!user||state.user!==user||!['notice','grace'].includes(notice?.state)||notice.required!==false)return;
    const result=await requestAgeEnrollment(user,'voluntary');
    if(auth.currentUser!==user||state.user!==user)return;
    if(result.state==='confirm-email'){showToast('Confirme seu e-mail no perfil antes de iniciar a aferição.',true);return;}
    if(result.enrolled===true&&['notice','grace','required'].includes(result.state)){
      window.location.assign(result.required?'./kai-live.html?return=entry':'./kai-live.html');return;
    }
    showToast('Não foi possível iniciar a aferição. Tente novamente ou consulte o suporte.',true);
  });return;
  case 'start-voice':await startVoiceRecording(btn);return;
  case 'retry-operations-access':await loadOperationsAccess();return;
  case 'load-age-operations':await loadAgeOperations();return;
  case 'trust-center-open':
    if(privacyCenterAvailable()&&!state.modal)openModal('trust-center');
    return;
  case 'trust-center-go':{
    if(!privacyCenterAvailable()||state.modal!=='trust-center')return;
    const target=btn.dataset.value;
    if(target==='privacy'){openModal('privacy-center');return;}
    if(target==='feedback'){openModal('product-feedback');return;}
    if(target==='reports')await onAction({dataset:{action:'my-audio-reports'}});
    return;
  }
  case 'privacy-center-open':
    if(privacyCenterAvailable()&&!state.modal)openModal('privacy-center');
    return;
  case 'privacy-center-go':{
    if(!privacyCenterAvailable()||state.modal!=='privacy-center')return;
    const target=btn.dataset.value;
    if(target==='blocks'){closeModal();document.getElementById('privacy-blocks-heading')?.focus();return;}
    if(target==='notices'){openModal('notification-settings');return;}
    if(target==='contacts'&&contactPilot.enabled){openModal('contact-requests');return;}
    if(target==='closure'){await loadClosureView();return;}
    if(target==='profile'){
      const user=state.user,uid=me();
      await attempt(async()=>{
        const city=await firebase.getDoc(privateProfileCityRef(uid));
        if(state.user!==user||!privacyCenterAvailable()||state.modal!=='privacy-center')return;
        state.editProfileCity=city.data()?.location||(myLocation()==='Brasil'?'':myLocation());
        openModal('edit-profile');
      });
    }
    return;
  }
  case 'my-account-closure':await loadClosureView();return;
  case 'submit-account-closure':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.user?.emailVerified||state.modal!=='account-closure'||closureView?.status||closureView?.loading||closureView?.error)return;
    await firebase.setDoc(closureRequestRef(uid),{status:'received',createdAt:firebase.serverTimestamp(),updatedAt:firebase.serverTimestamp()});
    if(me()===uid){closureView={status:'received'};showToast('Pedido de exclusão registrado.');}
  });return;
  case 'load-closure-queue':if(closureReviewPage)await loadClosureView(true);return;
  case 'advance-closure':await attempt(async()=>{
    const item=closureReviewPage&&closureView?.items?.find(record=>record.id===id);
    if(!item||id===me())return;
    const next={received:'verified',verified:'blocked',blocked:'completed'}[item.status];
    if(!next)return;
    const prompts={verified:'Confirma que verificou a titularidade com a pessoa?',blocked:'Bloquear a conta solicitante e encerrar o acesso das sessões abertas?',completed:'Confirma que a conta, os dados selecionados e os registros de aferição foram tratados, incluindo a revisão das sessões k-ID aplicáveis?'};
    if(!window.confirm(prompts[next]))return;
    const fields={status:next,updatedAt:firebase.serverTimestamp()};
    if(next==='blocked'){
      const batch=firebase.writeBatch(db);
      batch.update(closureRequestRef(id),fields);
      batch.set(firebase.doc(db,'artifacts',PROJECT,'closedAccounts',id),{blockedAt:firebase.serverTimestamp()});
      await batch.commit();
    }else await firebase.updateDoc(closureRequestRef(id),fields);
    await loadClosureView(true);
  });return;
  case 'my-audio-reports':{
    const uid=me();
    if(!uid)return;
    const loading={loading:true};
    myAudioReports=loading;openModal('my-audio-reports');
    try{
      const snapshots=await Promise.all(['audioReportStatuses','groupMediaReportStatuses'].map(collection=>
        firebase.getDocsFromServer(firebase.query(col('members',uid,collection),firebase.orderBy('updatedAt','desc'),firebase.limit(25)))));
      if(myAudioReports===loading&&me()===uid)myAudioReports={items:snapshots.flatMap(snapshot=>snapshot.docs.map(doc=>doc.data()))
        .sort((a,b)=>(b.updatedAt?.toMillis?.()||0)-(a.updatedAt?.toMillis?.()||0)).slice(0,25)};
    }catch{if(myAudioReports===loading)myAudioReports={error:true};}
    if(me()===uid&&state.modal==='my-audio-reports')render();
    return;
  }
  case 'load-audio-review-queue':await loadAudioReviewQueue();return;
  case 'load-audio-review-history':await loadAudioReviewQueue('reviewed');return;
  case 'load-audio-review-followup':await loadAudioReviewQueue('followup');return;
  case 'load-more-audio-reviews':if(audioReviewQueue?.cursor)await loadAudioReviewQueue(audioReviewQueue.status,audioReviewQueue.cursor);return;
  case 'play-audio-review-item':if(btn.form)await reviewReportedAudio(btn.form,id);return;
  case 'stop-voice':if(voiceDraft?.recorder?.state==='recording')voiceDraft.recorder.stop();return;
  case 'discard-voice':if(!state.busy){clearVoiceDraft();render();}return;
  case 'preview-shared-media':previewSharedMedia(btn.form);return;
  case 'choose-post-file':
  case 'remove-post-file':{
    if(state.modal!=='compose'||state.busy||!postComposer||!galleryPilotAllowed()||!Object.hasOwn(postGalleryFields,id))return;
    if(btn.form?.id!=='post-form')return;
    if(action==='choose-post-file'){btn.form.elements[id].click();return;}
    delete postComposer.files[id];
    postComposer.error='';
    render();document.querySelector(`[data-action="choose-post-file"][data-id="${id}"]`)?.focus();return;
  }
  case 'load-private-audio':await loadPrivateAudio(btn);return;
  case 'load-uploaded-media':await loadGalleryMedia(btn);return;
  case 'discard-private-audio':await attempt(async()=>{
    const message=state.directMessages.find(item=>item.id===id);
    if(!privateAudioAllowed()||!message?.deletedAt||message.audioAsset!==true||message.senderId!==me())return;
    const cleaned=await discardPrivateAudio(privateAudioThread,id);
    showToast(cleaned?'Arquivo de áudio limpo.':'Não foi possível limpar o arquivo. Tente novamente.',!cleaned);
  });return;
  case 'load-video-captions':await loadVideoCaptions(btn);return;
  case 'toggle-video-transcript':await toggleVideoTranscript(btn);return;
  case 'seek-video-transcript':seekVideoTranscript(btn);return;
  case 'reload':window.location.reload();return;
  case 'toggle-auth':state.authMode=!ageEntryPilot&&state.authMode==='login'?'register':'login';state.drafts.clear();render();return;
  case 'forgot-password':state.authMode='reset';state.drafts.clear();render();return;
  case 'theme':changeTheme();return;
  case 'tab':setTab(btn.dataset.tab);return;
  case 'home-discover-preview':
    if(!me()||!state.profile||state.tab!=='home'||state.modal||!homeDiscoveryExpanded()||!homeDiscoverSuggestions().some(group=>group.id===id))return;
    state.selectedGroup=id;openModal('group-preview');return;
  case 'home-discovery-toggle':
    if(!me()||!state.profile||state.tab!=='home'||state.modal)return;
    homeDiscoveryOwner=homeDiscoveryExpanded()?'':me();render();return;
  case 'home-discover':if(me()&&state.profile){state.search='';state.exploreCommunityHobby='';redirectToExplore('communities');}return;
  case 'home-local-events':await openHomeLocalAgenda();return;
  case 'home-recommended-events':
    if(me()&&state.profile&&state.tab==='home'){
      state.eventFilter='recommended';state.eventSearch='';state.eventHobby='';state.eventCommunity='';state.eventFormat='';state.eventCityFilter='';state.eventFiltersOpen=false;state.eventAgendaView='list';setTab('events');
    }return;
  case 'explore':redirectToExplore(btn.dataset.value);return;
  case 'explore-posts':redirectToExplore('posts');return;
  case 'home-feed-more':{
    if(!me()||!state.profile||state.tab!=='home'||state.modal)return;
    const feed=filteredPosts(),previous=homeFeedLimit();
    if(previous>=feed.length)return;
    homeFeedWindow={key:homeFeedScope(),limit:Math.min(previous+HOME_FEED_PAGE_SIZE,HOME_FEED_MAX)};
    render();
    const next=document.getElementById('home-feed-posts')?.children[previous];
    if(next){next.setAttribute('tabindex','-1');next.focus();}
    else document.getElementById('home-feed-status')?.focus();
    return;
  }
  case 'feed':if(state.feed!==btn.dataset.value)resetHomeFeedWindow();state.feed=btn.dataset.value;render();return;
  case 'topic':if(state.topic!==btn.dataset.topic)resetHomeFeedWindow();state.topic=btn.dataset.topic;render();return;
  case 'group-view':state.groupView=['discover','news'].includes(btn.dataset.value)?btn.dataset.value:'mine';state.groupNewsLimit=20;render();return;
  case 'open-group-news':
  case 'open-unseen-group-news':state.groupView='news';state.groupNewsLimit=20;state.groupNewsGroup='';state.groupNewsSearch='';state.groupNewsUnseenOnly=action==='open-unseen-group-news';setTab('groups');return;
  case 'toggle-group-news-unseen':state.groupNewsUnseenOnly=!state.groupNewsUnseenOnly;state.groupNewsLimit=20;render();return;
  case 'clear-group-news-filters':
    if(state.tab!=='groups'||state.groupView!=='news')return;
    state.groupNewsGroup='';state.groupNewsSearch='';state.groupNewsUnseenOnly=false;state.groupNewsLimit=20;
    render();
    (document.getElementById('group-news-search')||document.getElementById('group-news-heading'))?.focus();
    return;
  case 'mark-group-news':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.groups.some(group=>group.id===id&&group.members?.includes(uid)))return;
    const entry=groupUnreadNews().get(id);
    if(!entry)return;
    await markGroupNewsSeen(uid,[[id,entry]]);
    if(me()===uid)showToast('Novidades marcadas como vistas.');
  },'markingGroupNews');return;
  case 'mark-group-news-list':await attempt(async()=>{
    const uid=me();
    if(!uid||state.tab!=='groups'||state.groupView!=='news'||norm(state.groupNewsSearch))return;
    const groups=new Map(state.groups.filter(group=>group.members?.includes(uid)).map(group=>[group.id,group]));
    const entries=groupNewsListReads(groups,groupNewsFilter(groups,false),groupUnreadNews());
    if(!entries.length)return;
    await markGroupNewsSeen(uid,entries);
    if(me()===uid)showToast('Lista marcada como vista.');
  },'markingGroupNews');return;
  case 'toggle-pinned-group':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.pinnedGroupsLoaded||!state.groups.some(group=>group.id===id&&group.members?.includes(uid)))return;
    const target=ref('members',uid,'pinnedGroups',id);
    const pinned=state.pinnedGroupIds.has(id);
    if(pinned)await firebase.deleteDoc(target);
    else await firebase.setDoc(target,{});
    if(me()===uid)showToast(pinned?'Grupo desafixado.':'Grupo fixado.');
  },'changingPinnedGroup');return;
  case 'more-group-news':state.groupNewsLimit+=20;render();return;
  case 'toggle-group-my-interests':if(state.tab==='groups'&&state.groupView==='discover'){state.groupMyInterests=!state.groupMyInterests;render();}return;
  case 'toggle-saved-discovery-filter':if(state.tab==='groups'&&state.groupView==='discover'){state.savedDiscoveryOnly=!state.savedDiscoveryOnly;render();}return;
  case 'toggle-saved-discovery-group':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.savedDiscoveryGroupsLoaded||!state.groups.some(group=>group.id===id))return;
    const target=ref('members',uid,'savedDiscoveryGroups',id),saved=state.savedDiscoveryGroupIds.has(id);
    if(saved)await firebase.deleteDoc(target);
    else await firebase.setDoc(target,{});
    if(me()===uid)showToast(saved?'Grupo removido dos guardados.':'Grupo guardado para conhecer depois.');
  },'changingSavedDiscoveryGroup');return;
  case 'discover-groups':state.groupView='discover';setTab('groups');return;
  case 'clear-welcome-hobby':
    if(state.modal==='first-visit'){
      state.welcomeHobby='';
      render();
      document.getElementById('welcome-hobby')?.focus();
    }
    return;
  case 'welcome-discover-groups':
    if(state.modal==='first-visit'){
      state.groupHobby=state.welcomeHobby;state.groupMyInterests=false;state.savedDiscoveryOnly=false;
      state.groupView='discover';setTab('groups');
    }
    return;
  case 'save-welcome-hobby':await attempt(async()=>{
    const uid=me(),hobby=state.welcomeHobby;
    if(!uid||state.modal!=='first-visit'||!hobby||!state.groups.some(group=>group.hobby===hobby))return;
    const target=memberRef(uid);
    await firebase.runTransaction(db,async transaction=>{
      const profile=(await transaction.get(target)).data();
      if(!profile)throw new Error('O perfil ainda está carregando. Tente novamente.');
      const hobbies=Array.isArray(profile.hobbies)?profile.hobbies:[];
      if(hobbies.some(item=>norm(item)===norm(hobby)))return;
      if(hobbies.length>=10)throw new Error('Seu perfil já tem 10 hobbies. Edite o perfil para trocar um deles.');
      transaction.update(target,{hobbies:[...hobbies,hobby]});
    });
    if(me()===uid)showToast('Hobby adicionado ao seu perfil.');
  });return;
  case 'record-event-checkin':
  case 'undo-event-checkin':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent),uid=me();
    if(state.modal!=='event-detail'||!canCheckInEvent(event)||state.eventCheckins?.eventId!==event.id)return;
    const recording=action==='record-event-checkin';
    if(recording&&!event.attendees?.includes(id))return;
    const record=ref('events',event.id,'checkins',id);
    await firebase.runTransaction(db,async transaction=>{
      const exists=(await transaction.get(record)).exists();
      if(recording&&!exists)transaction.set(record,{checkedAt:firebase.serverTimestamp()});
      if(!recording&&exists)transaction.delete(record);
    });
    if(me()===uid&&state.selectedEvent===event.id&&state.modal==='event-detail')await loadEventCheckins(event.id);
  });return;
  case 'refresh-event-questions':
    if(state.modal==='event-detail')await loadEventQuestions(state.selectedEvent);
    return;
  case 'answer-event-question':{
    const event=state.events.find(item=>item.id===state.selectedEvent);
    if(state.modal==='event-detail'&&event?.createdBy===me()&&!event.cancelled&&state.eventDiscussion?.questions.some(item=>item.id===id)){
      state.eventAnswerId=id;render();
    }
    return;
  }
  case 'pin-event-question':
  case 'unpin-event-question':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent);
    if(state.modal!=='event-detail'||event?.createdBy!==me()||event.cancelled)return;
    if(!state.eventDiscussion?.questions.some(item=>item.id===id&&item.answer))return;
    const pin=ref('events',event.id,'discussion','pinned');
    const uid=me();
    if(action==='pin-event-question')await firebase.setDoc(pin,{questionId:id});
    else await firebase.runTransaction(db,async transaction=>{
      if((await transaction.get(pin)).data()?.questionId===id)transaction.delete(pin);
    });
    if(me()===uid&&state.selectedEvent===event.id&&state.modal==='event-detail')await loadEventQuestions(event.id);
  });return;
  case 'filter-dismissed-event-invites':
    state.showDismissedEventInvites=btn.dataset.value==='dismissed';
    if(state.receivedEventInvites)state.receivedEventInvites.limit=25;
    render();
    return;
  case 'filter-event-invite-status':
    if(state.receivedEventInvites&&eventInviteStatusFilters.some(([value])=>value===btn.dataset.value)){
      state.receivedEventInvites.status=btn.dataset.value;
      state.receivedEventInvites.limit=25;
      render();
    }
    return;
  case 'dismiss-event-invite':await updateDismissedEventInvite(id,btn.dataset.value,true);return;
  case 'restore-event-invite':await updateDismissedEventInvite(id,btn.dataset.value,false);return;
  case 'refresh-event-invitations':
    if(state.tab==='events'&&['invites','sent-invites'].includes(state.eventFilter))await loadEventInvitations();
    return;
  case 'more-event-invitations':
    {const list=activeEventInvitationList();if(list){list.limit+=25;render();}}
    return;
  case 'open-event-invitation-chat':
    if(activeEventInvitationList()?.entries.some(entry=>entry.peer===btn.dataset.value&&entry.id===id))await startDirect(btn.dataset.value,id);
    return;
  case 'event-filter':
    state.eventFilter=btn.dataset.value;
    if(['invites','sent-invites'].includes(state.eventFilter))await loadEventInvitations();
    else{render();await loadPersonalHistory();}
    return;
  case 'event-agenda-view':state.eventAgendaView=btn.dataset.value==='week'?'week':'list';render();return;
  case 'event-week':{
    const direction=btn.dataset.value;
    if(direction==='current')state.eventWeekOffset=0;
    if(direction==='previous')state.eventWeekOffset--;
    if(direction==='next')state.eventWeekOffset++;
    render();return;
  }
  case 'export-event-week':{
    if(state.tab!=='events'||state.eventFilter!=='mine'||state.eventAgendaView!=='week')return;
    const days=eventWeek(new Date(),state.eventWeekOffset),events=exportableWeekEvents(days);
    if(events.length)downloadCalendar(calendarEventsFile(events),`hobbyhub-semana-${localDateKey(days[0])}.ics`);
    return;
  }
  case 'refresh-event-history':await loadPersonalHistory();return;
  case 'upcoming-events':
    state.eventFilter='upcoming';
    if(state.tab!=='events')setTab('events');else render();
    return;
  case 'saved-event-searches':openModal('saved-event-searches');return;
  case 'view-saved-event-search-news':
    if(!['saved-event-searches','notifications'].includes(state.modal)||!state.savedEventSearches.get(id)?.alertSince)return;
    state.savedEventSearchNews={id,previous:state.modal,limit:25};
    openModal('saved-event-search-news');
    return;
  case 'back-saved-event-search-news':
    if(state.modal==='saved-event-search-news'){
      const previous=state.savedEventSearchNews?.previous||'saved-event-searches';
      state.savedEventSearchNews=null;
      openModal(previous);
    }
    return;
  case 'more-saved-event-search-news':
    if(state.modal==='saved-event-search-news'&&state.savedEventSearchNews){state.savedEventSearchNews.limit+=25;render();}
    return;
  case 'review-saved-event-search-news':await attempt(async()=>{
    const uid=me(),panel=state.savedEventSearchNews;
    const search=state.savedEventSearches.get(panel?.id);
    if(!uid||state.modal!=='saved-event-search-news'||!search?.alertSince||!savedEventSearchNews(search).length)return;
    await firebase.updateDoc(ref('members',uid,'savedEventSearches',panel.id),{reviewedAt:firebase.serverTimestamp()});
    if(me()===uid)showToast('Novidades marcadas como vistas.');
  });return;
  case 'apply-event-search':{
    const entry=state.savedEventSearches.get(id);
    if(state.modal!=='saved-event-searches'||!entry)return;
    state.eventSearch=entry.query;state.eventHobby=entry.hobby;state.eventCommunity=entry.community;
    state.eventFormat=entry.format;state.eventCityFilter=entry.city;
    closeModal();
    return;
  }
  case 'toggle-event-search-alert':await attempt(async()=>{
    const uid=me(),entry=state.savedEventSearches.get(id);
    if(!uid||state.modal!=='saved-event-searches'||!entry)return;
    await firebase.updateDoc(ref('members',uid,'savedEventSearches',id),{
      alertSince:entry.alertSince?firebase.deleteField():firebase.serverTimestamp()
    });
    if(me()===uid)showToast(entry.alertSince?'Aviso desligado.':'Aviso ativado.');
  });return;
  case 'delete-event-search':await attempt(async()=>{
    const uid=me();
    if(!uid||state.modal!=='saved-event-searches'||!state.savedEventSearches.has(id))return;
    await firebase.deleteDoc(ref('members',uid,'savedEventSearches',id));
    if(me()===uid)showToast('Busca removida.');
  });return;
  case 'clear-event-filters':state.eventSearch='';state.eventHobby='';state.eventCommunity='';state.eventFormat='';state.eventCityFilter='';render();return;
  case 'toggle-event-filters':
    state.eventFiltersOpen=!state.eventFiltersOpen;
    render();
    return;
  case 'retry-event-room':await loadEventRoom(true);return;
  case 'mission-open':{
    if(!me()||!state.profile||state.tab!=='home'||state.modal)return;
    const mission=missionSuggestions().find(m=>m.key===btn.dataset.value&&(m.target||'')===(id||''));
    if(!mission)return;
    if(mission.key==='community'){state.selectedGroup=mission.target;openModal('group-detail');}
    else if(mission.key==='interests'){await onAction({dataset:{action:'edit-profile'}});}
    else if(mission.key==='discover'){state.search='';state.exploreCommunityHobby='';redirectToExplore('communities');}
    else if(mission.key==='read'){state.search='';redirectToExplore('posts');}
    return;
  }
  case 'weekly-digest':
    if(me()&&state.profile&&state.tab==='home'&&!state.modal)openModal('weekly-digest');
    return;
  case 'weekly-open-event':
  case 'weekly-agenda':
  case 'weekly-news':
  case 'weekly-challenge':{
    if(!me()||!state.profile||state.tab!=='home'||state.modal!=='weekly-digest')return;
    if(action==='weekly-open-event'){
      if(weeklyDigest()?.events?.some(item=>item.event.id===id))openEventDetail(id);
    }else if(action==='weekly-agenda'){
      state.eventFilter='upcoming';state.eventSearch='';state.eventHobby='';state.eventCommunity='';state.eventFormat='';state.eventCityFilter='';state.eventFiltersOpen=false;state.eventAgendaView='list';setTab('events');
    }else if(action==='weekly-news'){
      await onAction({dataset:{action:'open-group-news'}});
    }else{
      state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;openPostComposer(weeklyChallengePrompt());
    }
    return;
  }
  case 'creators-open':
    if(me()&&state.profile&&state.tab==='profile'&&!state.modal)openModal('creators-studio');
    return;
  case 'creator-compose':{
    if(!me()||!state.profile||state.tab!=='profile'||state.modal!=='creators-studio')return;
    const idea=creatorIdeas.find(item=>item.id===btn.dataset.value);
    if(!idea)return;
    state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;openPostComposer(idea.prompt);return;
  }
  case 'challenge-compose':
    if(!me()||!state.profile||state.tab!=='home'||state.modal)return;
    state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;openPostComposer(weeklyChallengePrompt());return;
  case 'daily-compose':
    if(!me()||!state.profile||state.tab!=='home')return;
    state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;openPostComposer(dailyConversationPrompt());return;
  case 'compose':state.composingGroup=null;state.composingIntroduction=false;state.composingRecapId=null;openPostComposer();return;
  case 'continue-post-draft':
  case 'discard-post-draft':{
    const key=postDraftKey();
    if(!key||state.modal!=='compose'||state.pendingPostDraft!==key)return;
    const discard=btn.dataset.action==='discard-post-draft';
    if(discard)removePostDraft(key);
    else{
      const draft=readPostDraft(key);
      if(draft)state.drafts.set(key,draft);
    }
    state.pendingPostDraft=null;render();
    document.getElementById('post-content')?.focus();
    return;
  }
  case 'compose-event-recap':{
    const event=state.events.find(item=>item.id===id);
    if(state.modal!=='event-detail'||state.selectedEvent!==id||!canComposeEventRecap(event))return;
    state.composingGroup=event.groupId;state.composingIntroduction=false;state.composingRecapId=id;
    openModal('compose');return;
  }
  case 'group':openModal(action);return;
  case 'event':state.eventGroupId=null;state.eventTemplate=null;openModal('event');return;
  case 'view-event':openEventDetail(id);return;
  case 'repeat-event':{
    const event=state.events.find(item=>item.id===id);
    if(!canRepeatEvent(event))return;
    state.eventGroupId=event.groupId||null;state.eventTemplate=event;
    openModal('event');return;
  }
  case 'view-event-notice':{
    const event=state.events.find(item=>item.id===id);
    const uid=me();
    if(!event?.attendees?.includes(uid))return;
    openEventDetail(id);
    try {
      if(event.revision>(state.eventReads.get(id)||0)){
        await firebase.setDoc(ref('members',uid,'eventReads',id),{revision:event.revision});
        if(me()===uid){
          state.eventReads.set(id,Math.max(event.revision,state.eventReads.get(id)||0));
          render();
        }
      }
    } catch(error){console.error('Salvar aviso visto:',error);}
    return;
  }
  case 'edit-event':{
    const event=state.events.find(item=>item.id===id);
    if(event?.createdBy===me()&&event.cancelled!==true){state.selectedEvent=id;openModal('event-edit');void loadEventRoom();}
    return;
  }
  case 'cancel-event':await attempt(async()=>{
    const event=state.events.find(item=>item.id===id);
    if(!event||event.createdBy!==me()||event.cancelled===true||!confirm('Cancelar este evento? Quem abrir o convite verá o aviso de cancelamento.'))return;
    await firebase.updateDoc(ref('events',id),{cancelled:true,revision:firebase.increment(1),scheduleChangedAt:firebase.serverTimestamp()});
    showToast('Evento cancelado.');
  });return;
  case 'share-event-in-chat':
    if(state.modal==='event-detail'&&state.events.some(event=>event.id===state.selectedEvent&&!event.cancelled)){
      if(!state.eventChatShares.has(state.selectedEvent)){
        state.eventChatShares.set(state.selectedEvent,{query:'',selected:new Set(),deliveries:new Map(),previous:new Map(),unknown:new Set(),sending:false,loading:false,confirmResend:null});
      }
      openModal('event-chat-share');
      await loadEventChatShareHistory();
    }
    return;
  case 'select-event-chat-recipient':{
    const panel=state.eventChatShares.get(state.selectedEvent);
    if(state.modal!=='event-chat-share'||!panel||panel.sending||panel.loading||panel.previous.has(id)||panel.unknown.has(id)||panel.deliveries.has(id)||!eventChatRecipients().some(item=>item.peer===id))return;
    if(panel.selected.has(id))panel.selected.delete(id);
    else panel.selected.add(id);
    render();
    return;
  }
  case 'reload-event-invite-history':await loadEventChatShareHistory();return;
  case 'prepare-event-invite-resend':{
    const panel=state.eventChatShares.get(state.selectedEvent);
    if(state.modal!=='event-chat-share'||!panel||panel.sending||panel.loading||!panel.previous.has(id)||panel.unknown.has(id))return;
    panel.confirmResend=id;render();return;
  }
  case 'cancel-event-invite-resend':{
    const panel=state.eventChatShares.get(state.selectedEvent);
    if(panel){panel.confirmResend=null;render();}
    return;
  }
  case 'confirm-event-invite-resend':await sendEventChatInvites(false,id);return;
  case 'retry-event-chat-share':await sendEventChatInvites(true);return;
  case 'copy-event-link':
    if(state.events.some(event=>event.id===id))await copyContentLink(contentLink('event',id),'Link do evento copiado!','Copie o link do evento:');
    return;
  case 'share-event':{
    const event=state.events.find(item=>item.id===id);
    if(event&&event.cancelled!==true)await shareEvent(event);
    return;
  }
  case 'event-calendar':{
    const event=state.events.find(item=>item.id===id);
    if(canExportEventCalendar(event))downloadEventCalendar(event);
    return;
  }
  case 'group-event':{
    const group=state.groups.find(item=>item.id===id);
    if(!group?.members?.includes(me()))return;
    state.eventGroupId=id;state.eventTemplate=null;openModal('event');return;
  }
  case 'group-polls':{
    if(!pollMember(id))return;
    state.selectedGroup=id;
    openModal('group-polls');
    await loadGroupPolls(id);return;
  }
  case 'create-poll':{
    const group=state.groups.find(item=>item.id===state.selectedGroup);
    if(pollMember(group?.id)&&canManageGroup(group))openModal('poll-create');
    return;
  }
  case 'view-poll':{
    const groupId=state.selectedGroup;
    const listed=state.groupPolls?.groupId===groupId&&state.groupPolls.entries?.find(item=>item.id===id);
    const detail=state.pollDetail;
    const poll=listed||(detail?.groupId===groupId&&detail.poll.id===id?detail.poll:null);
    if(poll&&pollMember(groupId))await openPoll(groupId,poll);
    return;
  }
  case 'event-from-poll':{
    const detail=state.pollDetail;
    if(state.modal!=='poll-detail'||!canDraftPollEvent(detail))return;
    state.eventGroupId=detail.groupId;
    state.eventTemplate={source:'poll',title:pollEventTitle(detail)};
    openModal('event');return;
  }
  case 'vote-poll':await attempt(async()=>{
    const detail=state.pollDetail;
    if(!detail||detail.loading||!pollOptions.includes(id))return;
    const {groupId,poll}=detail;
    if(!pollMember(groupId))return;
    if(pollClosed(poll)){await openPoll(groupId,poll);showToast('Esta enquete já encerrou.');return;}
    if(!poll.options[id])return;
    const uid=me(),path=['groups',groupId,'polls',poll.id];
    const ballot=ref(...path,'votes',uid),totals=ref(...path,'totals','main');
    await firebase.runTransaction(db,async transaction=>{
      const previous=(await transaction.get(ballot)).data()?.option;
      if(previous===id)return;
      const changes={[id]:firebase.increment(1)};
      if(previous)changes[previous]=firebase.increment(-1);
      transaction.set(ballot,{option:id});
      transaction.update(totals,changes);
    });
    if(me()===uid&&state.pollDetail===detail&&state.modal==='poll-detail')await openPoll(groupId,poll);
    if(me()===uid)showToast('Voto registrado!');
  });return;
  case 'view-group':state.selectedGroup=id;openModal(btn.dataset.preview==='true'?'group-preview':'group-detail');return;
  case 'moderation-history':{
    const group=state.groups.find(item=>item.id===id);
    if(!canManageGroup(group))return;
    state.selectedGroup=id;state.moderationHistory=null;openModal('moderation-history');
    await loadModerationHistory(id);return;
  }
  case 'group-report-queue':{
    const group=state.groups.find(item=>item.id===id);
    if(!canManageGroup(group))return;
    state.selectedGroup=id;state.moderationQueue=null;openModal('group-report-queue');
    await loadGroupReportQueue(id);return;
  }
  case 'keep-group-report':
  case 'remove-group-report':await attempt(async()=>{
    const queue=state.moderationQueue,uid=me();
    const group=state.groups.find(item=>item.id===state.selectedGroup);
    const report=queue?.groupId===group?.id?queue?.entries?.find(item=>item.id===id&&item.status==='pending'):null;
    if(!canManageGroup(group)||!report)return;
    if(action==='remove-group-report'){
      state.groupRemoval={groupId:group.id,postId:report.postId,commentId:report.commentId,reportId:id,preview:report.text};
      openModal('moderate-post');return;
    }
    const reportRef=ref('groups',group.id,'reports',id);
    const status=await firebase.runTransaction(db,async transaction=>{
      const current=(await transaction.get(reportRef)).data();
      if(current?.status!=='pending')throw new Error('Esta denúncia já foi revisada.');
      const post=(await transaction.get(ref('posts',report.postId))).data();
      const visible=post?.groupId===group.id
        && (!report.commentId||(await transaction.get(ref('posts',report.postId,'comments',report.commentId))).exists());
      const status=visible?'kept':'unavailable';
      transaction.update(reportRef,{status,reviewedBy:uid,reviewedAt:firebase.serverTimestamp(),moderationId:''});
      trackGroupMediaReport(transaction,group.id,id,current,'completed');
      return status;
    });
    if(me()!==uid)return;
    if(state.modal==='group-report-queue'&&state.selectedGroup===group.id)await loadGroupReportQueue(group.id);
    showToast(status==='kept'?'Denúncia revisada. Conteúdo mantido.':'Conteúdo indisponível. Denúncia encerrada.');
  });return;
  case 'moderate-post':
  case 'moderate-comment':{
    const commentId=action==='moderate-comment'?id:null;
    const post=state.posts.find(item=>item.id===(commentId?state.selectedPost:id));
    const group=state.groups.find(item=>item.id===post?.groupId);
    if(!post||!canManageGroup(group)||(commentId&&!state.comments.some(comment=>comment.id===commentId)))return;
    state.groupRemoval={groupId:group.id,postId:post.id,commentId};openModal('moderate-post');return;
  }
  case 'restore-group-post':await attempt(async()=>{
    const uid=me(),groupId=state.selectedGroup;
    if(state.groups.find(group=>group.id===groupId)?.createdBy!==uid)return;
    const entryRef=ref('groups',groupId,'moderationLog',id);
    const isComment=await firebase.runTransaction(db,async transaction=>{
      const entry=(await transaction.get(entryRef)).data();
      if(!entry||entry.restoredAt)throw new Error('Este conteúdo já foi restaurado ou está indisponível.');
      if(entry.commentId&&!(await transaction.get(ref('posts',entry.postId))).exists())throw new Error('Restaure a publicação antes deste comentário.');
      const {content,pointer}=moderationTargetRefs(entry.postId,entry.commentId);
      transaction.set(content,entry.commentId?entry.comment:entry.post);
      transaction.delete(pointer);
      transaction.update(entryRef,{restoredBy:uid,restoredAt:firebase.serverTimestamp()});
      return Boolean(entry.commentId);
    });
    if(me()!==uid)return;
    if(state.modal==='moderation-history'&&state.selectedGroup===groupId)await loadModerationHistory(groupId);
    showToast(isComment?'Comentário restaurado.':'Publicação restaurada com os comentários.');
  });return;
  case 'invite-group-role':
  case 'revoke-group-role':await attempt(async()=>{
    const selection=state.moderationSelection;
    const group=state.groups.find(item=>item.id===selection?.groupId);
    if(!selection||selection.loading||group?.createdBy!==me()||state.selectedGroup!==group.id)return;
    const target=ref('members',selection.targetId,'moderation',group.id);
    if(action==='invite-group-role'){
      if(selection.status||!group.members?.includes(selection.targetId))return;
      await firebase.setDoc(target,{status:'pending'});
      showToast('Convite para moderar enviado.');
    }else{
      if(!selection.status)return;
      await firebase.deleteDoc(target);
      showToast('Função ou convite revogado.');
    }
    if(state.moderationSelection===selection)await loadModerationSelection(group.id,selection.targetId);
  });return;
  case 'accept-group-role':
  case 'leave-group-role':await attempt(async()=>{
    const status=state.groupRoles.get(id);
    const target=ref('members',me(),'moderation',id);
    if(action==='accept-group-role'){
      if(status!=='pending')return;
      await firebase.updateDoc(target,{status:'active'});
      showToast('Convite aceito. Você agora é moderador.');
    }else{
      if(!status)return;
      await firebase.deleteDoc(target);
      showToast(status==='pending'?'Convite recusado.':'Você deixou a moderação.');
    }
  });return;
  case 'view-welcome-group':
    if(!state.groups.some(group=>group.id===id))return;
    state.tab='groups';state.selectedGroup=id;state.invitedGroupId=id;openModal('group-preview');return;
  case 'back-first-visit':
    if(state.modal==='group-preview'&&state.selectedGroup===state.invitedGroupId){
      state.invitedGroupId=null;state.selectedGroup=null;openModal('first-visit');
    }
    return;
  case 'copy-group-invite':await copyGroupInvite(id);return;
  case 'restore-community-notices':
  case 'toggle-community-notices':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.mutedCommunitiesLoaded)return;
    const muted=state.mutedCommunityIds.has(id);
    if(action==='restore-community-notices'){
      if(state.modal!=='notification-settings'||!muted)return;
    }else if(!pollMember(id))return;
    const target=ref('members',uid,'mutedCommunities',id);
    await firebase.runTransaction(db,async transaction=>{
      const exists=(await transaction.get(target)).exists();
      if(muted&&exists)transaction.delete(target);
      if(!muted&&!exists)transaction.set(target,{mutedAt:firebase.serverTimestamp()});
    });
    if(me()===uid)showToast(muted?'Avisos da comunidade reativados.':'Avisos de enquetes, perguntas da semana, recados e mudanças de eventos salvos foram silenciados.');
  });return;
  case 'pin-group-post':
  case 'unpin-group-post':await attempt(async()=>{
    const group=state.groups.find(g=>g.id===state.selectedGroup);
    if(!canManageGroup(group))return;
    const groupRef=ref('groups',group.id);
    if(action==='pin-group-post'){
      if(!state.posts.some(post=>post.id===id&&post.groupId===group.id))return;
      await firebase.updateDoc(groupRef,{pinnedPostId:id});
      showToast('Publicação fixada na comunidade.');
    }else{
      await firebase.runTransaction(db,async tx=>{
        const current=await tx.get(groupRef);
        if(current.data()?.pinnedPostId===id)tx.update(groupRef,{pinnedPostId:''});
      });
    }
  });return;
  case 'open-weekly-question-history':await openWeeklyQuestionHistory(id);return;
  case 'share-weekly-question':{
    if(!me()||!['group-detail','group-preview'].includes(state.modal))return;
    const group=state.groups.find(item=>item.id===state.selectedGroup);
    if(!group?.members?.includes(me())||group.weeklyQuestionPostId!==id)return;
    const post=state.posts.find(item=>item.id===id&&item.groupId===group.id&&!state.blockedIds.includes(item.userId));
    if(!post)return;
    const url=contentLink('post',post.id);
    if(navigator.share){
      try{await navigator.share({title:'Pergunta da semana no HobbyHub',url});return;}
      catch(error){if(error?.name==='AbortError')return;}
    }
    await copyContentLink(url,'Link da pergunta copiado!','Copie o link da pergunta');
    return;
  }
  case 'open-all-weekly-questions':
    if(me()){state.weeklyAnswers=null;openModal('all-weekly-questions');await refreshWeeklyAnswers();}
    return;
  case 'set-weekly-answer-filter':
    if(state.modal==='all-weekly-questions'&&['all','unanswered','answered'].includes(btn.dataset.value)){
      if(state.weeklyAnswerFilter===btn.dataset.value)return;
      state.weeklyAnswerFilter=btn.dataset.value;state.weeklyAnswers=null;render();
      await refreshWeeklyAnswers();
    }
    return;
  case 'retry-weekly-answers':state.weeklyAnswers=null;render();await refreshWeeklyAnswers(true);return;
  case 'set-weekly-question':
  case 'clear-weekly-question':await attempt(async()=>{
    const group=state.groups.find(item=>item.id===state.selectedGroup),clear=action==='clear-weekly-question';
    if(!canManageGroup(group)||(!clear&&!state.posts.some(post=>post.id===id&&post.groupId===group.id)))return;
    await changeWeeklyQuestion(group.id,id,clear);
    showToast(clear?'Destaque retirado.':'Pergunta da semana destacada.');
  });return;
  case 'group-post':
  case 'introduce-group':{
    const group=state.groups.find(g=>g.id===(id||state.selectedGroup));
    if(!group||!(group.members||[]).includes(me()))return;
    state.composingGroup=group.id;state.composingIntroduction=action==='introduce-group';state.composingRecapId=null;openPostComposer();return;
  }
  case 'browse-group-conversations':
    if(state.selectedGroup!==id||!['group-detail','group-preview'].includes(state.modal))return;
    if(state.groupFirstStepsId===id)state.groupFirstStepsId=null;
    if(state.invitedGroupId===id)state.invitedGroupId=null;
    render();
    document.getElementById('group-conversations')?.focus();
    return;
  case 'browse-group-activities':
    if(state.selectedGroup!==id||!['group-detail','group-preview'].includes(state.modal))return;
    document.getElementById('group-activities')?.focus();
    return;
  case 'toggle-group-welcome':await attempt(async()=>{
    const post=state.posts.find(item=>item.id===id);
    if(!post||!canWelcomeGroupPost(post))return;
    const uid=me(),welcomed=Array.isArray(post.welcomedBy)&&post.welcomedBy.includes(uid);
    await firebase.updateDoc(ref('posts',id),welcomed?{welcomedBy:firebase.arrayRemove(uid)}
      :{welcomedBy:firebase.arrayUnion(uid),welcomesChangedAt:firebase.serverTimestamp()});
  },'changingGroupWelcome');return;
  case 'notifications':
    if(state.modal!=='notification-settings')state.notificationFilter=notificationItems().some(item=>!isNotificationRead(item))?'unread':'all';
    openModal('notifications');void refreshNowNotices();return;
  case 'quick-install':await requestQuickInstall();return;
  case 'quick-hide-install':quickWrite('hobbyhub-install-card','hidden');render();return;
  case 'quick-later-push':if(me()&&!currentPushDevice(me())&&pushChoice(me())!=='off')quickWrite(quickChoiceKey(me()),'later');render();return;
  case 'enable-mobile-push':await attempt(enableMobilePush);return;
  case 'toggle-reconnect':await attempt(async()=>{
    const user=state.user,uid=me();
    if(!uid||!pushSessionActive(user)||!state.notificationSettingsLoaded||state.modal!=='notification-settings')return;
    const enable=state.notificationSettings.pushReconnect!==true;
    if(enable&&!reconnectClientEnabled)return;
    const target=ref('members',uid,'notificationSettings','main');
    await firebase.runTransaction(db,async transaction=>{
      await transaction.get(target);
      if(!pushSessionActive(user)||state.modal!=='notification-settings')return;
      transaction.set(target,{pushReconnect:enable},{merge:true});
    });
  });return;
  case 'toggle-mobile-push-category':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.notificationSettingsLoaded||state.modal!=='notification-settings'||!Object.hasOwn(mobilePushCategories,id))return;
    const settingsRef=ref('members',uid,'notificationSettings','main');
    await firebase.runTransaction(db,async transaction=>{
      const current=(await transaction.get(settingsRef)).data()||{};
      const settings={[id]:!mobilePushCategoryEnabled(id,current)};
      if(id==='pushCommunities'&&current.pushNow===undefined){
        settings.pushNow=mobilePushCategoryEnabled('pushNow',current);
      }
      transaction.set(settingsRef,settings,{merge:true});
    });
  });return;
  case 'repair-mobile-push':await attempt(repairMobilePush);return;
  case 'test-mobile-push-display':await attempt(testMobilePushDisplay);return;
  case 'test-mobile-push-remote':await attempt(testMobilePushRemote);return;
  case 'disable-mobile-push':await attempt(async()=>{
    await disableMobilePush(me());showToast('Avisos neste aparelho desativados.');
  });return;
  case 'notification-settings':openModal('notification-settings');return;
  case 'event-hobby-alerts':openModal('event-hobby-alerts');return;
  case 'edit-event-hobby-alert':{
    const form=document.getElementById('event-hobby-alert-form'),alert=state.eventHobbyAlerts.get(id);
    if(form&&alert){
      form.elements.hobby.value=id;
      form.elements.scope.value=alert.scope;
      form.elements.scope.focus();
    }
    return;
  }
  case 'remove-event-hobby-alert':await attempt(async()=>{
    const uid=me();
    if(!uid||state.modal!=='event-hobby-alerts'||!state.eventHobbyAlerts.has(id))return;
    await firebase.deleteDoc(ref('members',uid,'eventHobbyAlerts',id));
    if(me()===uid)showToast('Alerta desligado.');
  });return;
  case 'set-event-reminders':await attempt(async()=>{
    const uid=me(),value=btn.dataset.value;
    if(!uid||!state.notificationSettingsLoaded||state.modal!=='notification-settings'||
       !Object.hasOwn(eventReminderOptions,value)||(state.notificationSettings.eventReminders||'eve')===value)return;
    await firebase.setDoc(ref('members',uid,'notificationSettings','main'),{eventReminders:value},{merge:true});
    if(me()===uid)showToast('Preferência salva.');
  });return;
  case 'toggle-notification-setting':await attempt(async()=>{
    const uid=me();
    if(!uid||!state.notificationSettingsLoaded||state.modal!=='notification-settings'||!Object.hasOwn(notificationCategories,id))return;
    const updated={[id]:state.notificationSettings[id]===false};
    await firebase.setDoc(ref('members',uid,'notificationSettings','main'),updated,{merge:true});
    if(me()===uid)showToast('Preferência salva.');
  });return;
  case 'notification-filter':state.notificationFilter=btn.dataset.value==='unread'?'unread':'all';render();return;
  case 'read-notification':{
    const item=notificationItems().find(notice=>notice.readKey===id);
    if(!item)return;
    markNotificationsRead([item]);render();
    const dialog=document.querySelector('.modal');
    const target=state.notificationFilter==='unread'?dialog?.querySelector('[data-action="read-notification"]'):
      [...(dialog?.querySelectorAll('[data-action="open-notification"]')||[])].find(button=>button.dataset.id===id);
    (target||document.getElementById('notification-filter-'+state.notificationFilter))?.focus();
    return;
  }
  case 'read-notifications':
    markNotificationsRead(notificationItems());render();
    document.getElementById('notification-filter-'+state.notificationFilter)?.focus();return;
  case 'open-notification':{
    const notice=notificationItems().find(item=>item.readKey===id);
    if(!notice)return;
    if(notice.type==='now-mutual'&&state.busy)return;
    if(notice.type==='event-answer'&&!state.eventsLoaded){showToast('Aguarde a agenda carregar para abrir a resposta.');return;}
    markNotificationsRead([notice]);
    if(notice.type==='direct-inbound'){closeModal();await startDirect(notice.actorId);return;}
    if(notice.type==='now-mutual'){
      await onAction({dataset:{action:'open-hobbyhub-now',id:notice.groupId,matchId:notice.matchId}});
      if(state.modal==='hobbyhub-now')document.getElementById('now-selected-match')?.focus();
      return;
    }
    if(notice.type==='community-inbound'){closeModal();await onAction({dataset:{action:'chat-community',value:notice.mode}});return;}
    if(['group-publication','followed-publication'].includes(notice.type)){openComments(notice.postId);return;}
    if(notice.type==='product-news'){openModal('product-news');return;}
    if(notice.type==='feedback-resolved'||notice.type==='feedback-resumed'){openMyProductFeedback(notice.feedbackId);return;}
    if(notice.type==='event-bulletin'){
      openEventDetail(notice.eventId);
      const item=document.getElementById('event-bulletin-'+notice.bulletinId);
      if(item){item.focus({preventScroll:true});item.scrollIntoView({block:'center'});}
      return;
    }
    if(['event-seat','event-reminder','event-hobby-alert','saved-event-change','confirmed-event-cancellation'].includes(notice.type)){openEventDetail(notice.eventId);return;}
    if(notice.type==='event-answer'){
      openEventDetail(notice.eventId,notice.questionId);return;
    }
    if(notice.type==='poll-open'||notice.type==='poll-result'){
      state.selectedGroup=notice.groupId;
      await openPoll(notice.groupId,notice.poll);return;
    }
    if(notice.type==='report'){
      state.selectedGroup=notice.groupId;state.moderationQueue=null;openModal('group-report-queue');
      await loadGroupReportQueue(notice.groupId);return;
    }
    if(notice.type==='testimonial'){
      state.profileView='testimonials';
      setTab('profile');document.getElementById('received-testimonials')?.focus();return;
    }
    if(['comment','comment-reply','followed-comment','group-welcome'].includes(notice.type)&&state.posts.some(post=>post.id===notice.postId)){
      openComments(notice.postId,notice.type==='group-welcome'?'':notice.commentId||'');return;
    }
    if(notice.type==='weekly-question'&&state.posts.some(post=>post.id===notice.postId)){
      openComments(notice.postId);return;
    }
    if(notice.type==='follow'&&member(notice.actorId)){
      state.viewUser=notice.actorId;state.personProfileView='posts';state.visibleTestimonials=[];state.sentTestimonial=null;state.testimonialStatus='Carregando depoimentos…';
      openModal('person');await loadPersonTestimonials(notice.actorId);return;
    }
    render();showToast('Este conteúdo está indisponível.');return;
  }
  case 'close':closeModal();return;
  case 'edit-profile':await attempt(async()=>{
    const uid=me();
    if(!uid)return;
    const city=await firebase.getDoc(privateProfileCityRef(uid));
    if(me()!==uid)return;
    state.editProfileCity=city.data()?.location||(myLocation()==='Brasil'?'':myLocation());
    openModal('edit-profile');
  });return;
  case 'product-feedback-admin':{
    if(!state.feedbackAdmin)return;
    resetProductFeedbackQueue();
    openModal('product-feedback-admin');await loadProductFeedback();return;
  }
  case 'product-news':if(me())openModal('product-news');return;
  case 'my-product-feedback':if(me())openModal('my-product-feedback');return;
  case 'view-my-feedback':openMyProductFeedback(id);return;
  case 'view-admin-feedback-detail':
    if(state.feedbackAdmin&&state.modal==='product-feedback-admin'&&state.productFeedbackQueue?.entries.some(item=>item.id===id)){
      openFeedbackSupplements(id,'feedback-admin-detail');
    }
    return;
  case 'back-feedback-admin':
    if(state.feedbackAdmin&&state.modal==='feedback-admin-detail')openModal('product-feedback-admin');
    return;
  case 'load-feedback-supplements':await loadFeedbackSupplements();return;
  case 'answer-feedback-resolution':await answerFeedbackResolution(id,btn.dataset.value);return;
  case 'feedback-admin-verification':if(hasFeedbackAdminRole())openModal('feedback-admin-verification');return;
  case 'run-enrollment-pilot':await runEnrollmentPilot();return;
  case 'dismiss-age-preparation':if(state.user?.uid){agePreparationDismissedUid=state.user.uid;render();}return;
  case 'dismiss-email-preparation':if(state.user?.uid){emailPreparationDismissedUid=state.user.uid;render();}return;
  case 'verify-account-email':await attempt(async()=>{
    const user=auth.currentUser;
    if(!user?.email||user.emailVerified)return;
    await sendAccountVerification(user);
    if(me()===user.uid)showToast('Link de confirmação enviado.');
  },'changingEmailVerification');return;
  case 'refresh-account-email':await attempt(async()=>{
    const user=auth.currentUser;
    if(!user)return;
    await user.reload();
    await user.getIdToken(true);
    if(auth.currentUser!==user||me()!==user.uid)return;
    if((ageEntryPilot||state.ageEntryRequired)&&state.ageEntryState!=='verified_adult_live'){
      if(user.emailVerified)window.location.reload();
      else showToast('Seu e-mail ainda aguarda confirmação.');
      return;
    }
    updateFeedbackAdminAccess();
    showToast(user.emailVerified?'E-mail confirmado.':'Seu e-mail ainda aguarda confirmação.');
  },'changingEmailVerification');return;
  case 'open-contact-requests':if(contactPilot.enabled)openModal('contact-requests');return;
  case 'send-contact-request':await attempt(sendContactRequest,'changingContactApproval','Este pedido está indisponível agora. Tente novamente mais tarde.');return;
  case 'accept-contact-request':
  case 'dismiss-contact-request':
  case 'revoke-contact':await attempt(()=>changeContactApproval(action,id),'changingContactApproval');return;
  case 'send-feedback-verification':await attempt(async()=>{
    if(!hasFeedbackAdminRole()||state.feedbackAdmin)return;
    await sendAccountVerification(auth.currentUser);
    showToast('E-mail de confirmação enviado.');
  });return;
  case 'refresh-feedback-verification':await attempt(async()=>{
    if(!hasFeedbackAdminRole())return;
    const user=auth.currentUser;
    await user.reload();
    await user.getIdToken(true);
    if(me()!==user.uid)return;
    updateFeedbackAdminAccess();
    if(state.feedbackAdmin){
      resetProductFeedbackQueue();
      openModal('product-feedback-admin');await loadProductFeedback();
    }else showToast('Confirme o e-mail pelo link recebido e tente novamente.');
  });return;
  case 'cancel-feedback-resolution':{
    const queue=state.productFeedbackQueue;
    if(state.modal!=='product-feedback-admin'||!queue?.resolutionId||state.busy)return;
    const id=queue.resolutionId;
    queue.resolutionId=null;
    render();
    state.drafts.delete('feedback-resolution-'+id);
    document.getElementById('feedback-status-'+id)?.focus();
    return;
  }
  case 'product-feedback-category':{
    const queue=state.productFeedbackQueue,category=btn.dataset.value;
    if(!state.feedbackAdmin||state.modal!=='product-feedback-admin'||!queue||state.busy||
       !['','problem','suggestion','attention','supplements'].includes(category)||category===queue.category)return;
    if(['attention','supplements'].some(filter=>filter===category||filter===queue.category)){
      resetProductFeedbackQueue(category);await loadProductFeedback();return;
    }
    queue.category=category;render();return;
  }
  case 'refresh-feedback-queue':
    if(state.feedbackAdmin&&state.modal==='product-feedback-admin'&&['attention','supplements'].includes(state.productFeedbackQueue?.category)&&
       !state.productFeedbackQueue.loading&&!state.busy){
      resetProductFeedbackQueue(state.productFeedbackQueue.category);await loadProductFeedback();
    }
    return;
  case 'resume-feedback-review':await resumeFeedbackReview(id);return;
  case 'read-feedback-supplements':await markFeedbackSupplementsRead();return;
  case 'load-product-feedback':await loadProductFeedback();return;
  case 'match-info':if(me()&&state.profile&&state.tab==='explore'&&state.exploreView==='people')openModal('match-info');return;
  case 'founders-info':if(me()&&state.profile&&state.tab==='home')openModal('founders-info');return;
  case 'send-feedback':if(me())openModal('product-feedback');return;
  case 'quiz':state.quizMood=null;openModal('quiz');return;
  case 'quiz-mood':state.quizMood=btn.dataset.value;render();return;
  case 'explore-view':{
    const view=btn.dataset.value;
    if(!Object.hasOwn(exploreViews,view))return;
    state.exploreView=view;
    render();document.getElementById('explore-view-'+view)?.focus();return;
  }
  case 'remove-explore-filter':
    if(state.tab!=='explore'||!Object.hasOwn(exploreFilterKeys,id))return;
    state[exploreFilterKeys[id]]='';
    if(id.startsWith('post-search-'))state.postSearchLimit=20;
    render();document.getElementById(id)?.focus();return;
  case 'more-post-results':state.postSearchLimit+=20;render();return;
  case 'quiz-topic':{const value=btn.dataset.topic;closeModal();state.exploreView='people';state.search=value;setTab('explore');return;}
  case 'profile-view':{
    const {scope,value}=btn.dataset;
    if(!Object.hasOwn(profileViews,value))return;
    if(scope==='person'&&state.modal==='person')state.personProfileView=value;
    else if(scope==='own'&&state.tab==='profile'&&!state.modal)state.profileView=value;
    else return;
    render();return;
  }
  case 'person':{
    if(id===me()){setTab('profile');return;}
    if(!id||!me())return;
    state.viewUser=id;state.personProfileView='posts';state.visibleTestimonials=[];state.sentTestimonial=null;state.testimonialStatus='Carregando depoimentos…';
    openModal('person');await loadPersonTestimonials(id);return;
  }
  case 'testimonial-visibility':await attempt(async()=>{
    const entry=state.receivedTestimonials.find(item=>item.id===id);
    if(!entry)return;
    await firebase.updateDoc(ref('members',me(),'testimonials',id),{approved:!entry.approved});
  });return;
  case 'testimonial-remove':await attempt(async()=>{
    if(!confirm('Remover este depoimento do seu perfil?'))return;
    await firebase.deleteDoc(ref('members',me(),'testimonials',id));
  });return;
  case 'testimonial-withdraw':await attempt(async()=>{
    const recipient=state.viewUser;
    if(!recipient||!confirm('Retirar o depoimento enviado?'))return;
    await firebase.deleteDoc(ref('members',recipient,'testimonials',me()));
    await loadPersonTestimonials(recipient);
  });return;
  case 'open-all-saved-direct':await openAllSavedDirectMessages();return;
  case 'open-community-attention':
    if(!me())return;
    state.communityAttentionLimit=25;openModal('community-attention');return;
  case 'more-community-attention':
    if(state.modal==='community-attention'){state.communityAttentionLimit+=25;render();}
    return;
  case 'open-community-attention-message':{
    if(state.modal!=='community-attention')return;
    const entry=communityAttentionEntries().find(item=>item.message.id===id&&item.mode===btn.dataset.value);
    if(!entry)return;
    state.modal=null;
    showCommunityChat(entry.mode,true,id);
    return;
  }
  case 'close-all-saved-direct':
    closeAllSavedDirectMessages();render();
    document.querySelector('[data-action="open-all-saved-direct"]')?.focus();
    return;
  case 'more-all-saved-direct':
    if(state.allSavedDirect){state.allSavedDirect.limit+=25;render();}
    return;
  case 'open-all-saved-direct-message':
    if(state.allSavedDirect?.entries.some(entry=>entry.id===id&&entry.peer===btn.dataset.value))await startDirect(btn.dataset.value,id);
    return;
  case 'open-dm':await startDirect(id);return;
  case 'now-home':
    if(auth?.currentUser?.emailVerified)openModal('hobbyhub-now-communities');
    return;
  case 'open-hobbyhub-now':{
    const group=state.groups.find(item=>item.id===id&&item.members?.includes(me()));
    if(state.busy||!group||!auth?.currentUser?.emailVerified)return;
    nowView={group,user:auth.currentUser,opening:true};
    openModal('hobbyhub-now');
    const view=nowView;
    await attempt(async()=>{
      try{
        await refreshNow(view);
        if(currentNowView()!==view)return;
        const matchId=btn.dataset.matchId;
        if(matchId){
          const match=await nowRequest(view,'status',{matchId});
          if(currentNowView()!==view)return;
          if(match.state==='mutual'){
            const selected=view.results.find(item=>item.id===matchId)||{id:matchId,mutual:true};
            view.selectedMatch=matchId;
            view.results=[{...selected,mutual:true},...view.results.filter(item=>item.id!==matchId)];
          }else{
            view.results=view.results.filter(item=>item.id!==matchId);
            showToast('Esta sugestão não está mais disponível.');
          }
        }
        const key=`hobbyhub-now-introduction:${view.user.uid}`;
        let seen=nowIntroductionSeen.has(key);
        try{seen=seen||localStorage.getItem(key)==='1';}catch{}
        view.introduction=!matchId&&!seen&&!view.intent&&!view.results?.length;
        nowIntroductionSeen.add(key);
        try{localStorage.setItem(key,'1');}catch{}
      }finally{
        view.opening=false;
      }
    });
    return;
  }
  case 'now-start-intention':{
    const view=currentNowView();
    if(!view?.introduction)return;
    view.introduction=false;
    render();
    document.querySelector('#now-intent-form [name="activity"]')?.focus();
    return;
  }
  case 'now-accept':case 'now-dismiss':case 'now-open-match':case 'now-refresh':case 'now-cancel':await attempt(async()=>{
    const view=currentNowView();
    if(!view)return;
    if(action==='now-refresh')return refreshNow(view);
    const requests={'now-accept':'accepted','now-dismiss':'dismissed','now-open-match':'status','now-cancel':'cancel'};
    const result=await nowRequest(view,requests[action],{matchId:id});
    if(currentNowView()!==view)return;
    if(action==='now-open-match'&&result.state==='mutual'){
      const activity=view.intent?.activity?.trim();
      const period={now:'para agora',today:'para hoje',week:'para esta semana'}[view.intent?.time];
      const introduction=activity
        ?`Oi! Minha ideia no HobbyHub Now${period?' '+period:''}: ${activity.replace(/[.!?]+$/,'')}. Que horário funciona para você?`
        :'Oi! A gente combinou no HobbyHub Now. Que horário funciona para você?';
      return startDirect(result.peer,'',introduction);
    }
    if(action==='now-cancel'){view.intent=null;view.results=[];showToast('Intenção cancelada.');return;}
    await refreshNow(view);
    if(currentNowView()===view&&result.state==='waiting')showToast('Aguardando o aceite da outra pessoa.');
    if(currentNowView()===view&&result.state==='unavailable'&&action!=='now-dismiss')showToast('Esta sugestão não está mais disponível.');
  });return;
  case 'filter-direct-threads':
    state.directThreadFilter=['unread','archived'].includes(btn.dataset.value)?btn.dataset.value:'all';
    render();
    return;
  case 'toggle-direct-mute':await toggleMutedDirectThread();return;
  case 'set-direct-mute-duration':await toggleMutedDirectThread(btn.dataset.value);return;
  case 'toggle-direct-archive':await toggleArchivedDirectThread();return;
  case 'mark-direct-unread':await markDirectThreadUnread();return;
  case 'toggle-pinned-direct-thread':await togglePinnedDirectThread();return;
  case 'toggle-direct-search':
    state.mobileChatOptions=false;
    state.directEventLimit=0;
    state.directSavedLimit=0;
    state.directLinksLimit=0;
    state.directSearch=state.directSearch?null:{query:'',limit:20};
    render();
    document.getElementById('direct-search')?.focus();
    return;
  case 'toggle-direct-links':
    state.mobileChatOptions=false;
    state.directEventLimit=0;
    state.directSavedLimit=0;
    if(state.chatMode!=='direct'||!state.chatTarget)return;
    state.directSearch=null;
    state.directLinksLimit=state.directLinksLimit?0:25;
    render();
    if(state.directLinksLimit){const log=document.getElementById('chat-log');if(log)log.scrollTop=0;}
    return;
  case 'toggle-direct-saved-message':await toggleSavedDirectMessage(id);return;
  case 'toggle-direct-saved-panel':{
    if(state.chatMode!=='direct'||!state.chatTarget)return;
    state.mobileChatOptions=false;
    state.directSearch=null;state.directLinksLimit=0;state.directEventLimit=0;
    state.directSavedLimit=state.directSavedLimit?0:25;
    render();
    const log=document.getElementById('chat-log');if(log&&state.directSavedLimit)log.scrollTop=0;
    return;
  }
  case 'more-direct-saved-messages':{
    if(!state.directSavedLimit)return;
    const scroll=document.getElementById('chat-log')?.scrollTop||0;
    state.directSavedLimit+=25;
    render();
    const log=document.getElementById('chat-log');if(log)log.scrollTop=scroll;
    return;
  }
  case 'toggle-shared-direct-events':{
    if(state.chatMode!=='direct'||!state.chatTarget)return;
    state.mobileChatOptions=false;
    state.directSearch=null;state.directSavedLimit=0;state.directLinksLimit=0;
    state.directEventLimit=state.directEventLimit?0:25;
    render();
    const log=document.getElementById('chat-log');if(log&&state.directEventLimit)log.scrollTop=0;
    return;
  }
  case 'more-shared-direct-events':{
    if(!state.directEventLimit)return;
    const scroll=document.getElementById('chat-log')?.scrollTop||0;
    state.directEventLimit+=25;
    render();
    const log=document.getElementById('chat-log');if(log)log.scrollTop=scroll;
    return;
  }
  case 'more-direct-links':{
    if(!state.directLinksLimit)return;
    const scroll=document.getElementById('chat-log')?.scrollTop||0;
    state.directLinksLimit+=25;
    render();
    const log=document.getElementById('chat-log');if(log)log.scrollTop=scroll;
    return;
  }
  case 'more-direct-matches':
    if(state.directSearch){state.directSearch.limit+=20;render();}
    return;
  case 'jump-direct-message':showDirectMessage(id);return;
  case 'toggle-direct-reaction':
    if(state.chatMode!=='direct'||!state.chatTarget||state.blockedIds.includes(state.chatTarget.uid)||!state.directMessages.some(message=>message.id===id))return;
    state.directReactionPicker=state.directReactionPicker===id?null:id;
    render();
    return;
  case 'set-direct-reaction':await setDirectReaction(id,btn.dataset.value);return;
  case 'delete-direct-message':
  case 'edit-direct-message':{
    if(state.chatMode!=='direct'||!state.chatTarget||state.blockedIds.includes(state.chatTarget.uid))return;
    const message=state.directMessages.find(item=>item.id===id);
    if(!canEditDirectMessage(message)){showToast('O prazo para editar esta mensagem terminou.',true);return;}
    state.directMessageEditor={id,peer:state.chatTarget.uid,text:message.text};
    openModal(btn.dataset.action);
    return;
  }
  case 'reply-direct-message':
    if(state.chatMode!=='direct'||!state.chatTarget||state.blockedIds.includes(state.chatTarget.uid)||!state.directMessages.some(message=>message.id===id))return;
    state.directReply={id};state.directMessageMenu=null;state.directReactionPicker=null;
    saveCurrentPrivateMessageDraft();
    render();
    document.getElementById('message-text')?.focus();
    return;
  case 'cancel-direct-reply':
    state.directReply=null;
    saveCurrentPrivateMessageDraft();
    render();
    document.getElementById('message-text')?.focus();
    return;
  case 'latest-direct-messages':
    state.directHistoryAnchor=null;
    render();
    document.getElementById('chat-log')?.lastElementChild?.scrollIntoView({block:'nearest'});
    return;
  case 'block-member':
  case 'unblock-member':await attempt(async()=>{
    const uid=me();
    if(!uid||!id||id===uid)return;
    const target=ref('members',uid,'blocked',id);
    if(action==='unblock-member'){
      await firebase.deleteDoc(target);
      showToast('Pessoa desbloqueada.');
    }else if(confirm('Bloquear novas mensagens privadas entre vocês? O histórico será preservado.')){
      await firebase.setDoc(target,{createdAt:now()});
      showToast('Pessoa bloqueada.');
    }
  },'updatingBlock');return;
  case 'back-mobile-chats':
    state.communitySearch=null;state.communitySavedPanel=null;
    state.mobileChatOpen=false;state.mobileChatOptions=false;state.directMessageMenu=null;state.directMuteMenu=null;
    render();
    document.getElementById('mobile-chat-list-title')?.focus({preventScroll:true});
    window.scrollTo({top:state.mobileChatListScroll,behavior:'instant'});
    return;
  case 'toggle-mobile-chat-options':
    state.mobileChatOptions=!state.mobileChatOptions;
    state.directMessageMenu=null;
    if(!state.mobileChatOptions)state.directMuteMenu=null;
    render();
    return;
  case 'toggle-direct-message-menu':{
    const scope=chatMessageMenuScope();
    if(!scope||!chatMessages().some(message=>message.id===id&&!message.deletedAt))return;
    const open=state.directMessageMenu?.scope===scope&&state.directMessageMenu?.id===id;
    state.mobileChatOptions=false;state.directMuteMenu=null;state.directReactionPicker=null;
    state.directMessageMenu=open?null:{scope,id};render();return;
  }
  case 'copy-direct-message':{
    if(!chatMessageMenuScope())return;
    const message=chatMessages().find(item=>item.id===id&&!item.deletedAt);
    if(message&&typeof message.text==='string')await copyContentLink(message.text,'Mensagem copiada.','Copie a mensagem:');
    return;
  }
  case 'mention-community-author':{
    if(state.chatMode==='direct')return;
    const message=chatMessages().find(item=>item.id===id&&item.senderId!==me());
    const handle=message&&communityMentionHandles(message.senderId)[0];
    if(!handle)return;
    state.directMessageMenu=null;
    render();
    const input=document.getElementById('message-text');
    if(!input)return;
    const prefix=input.value.replace(/\s+$/,'');
    const draft=prefix+(prefix?' ':'')+'@'+handle+' ';
    if(draft.length>input.maxLength){showToast('A mensagem atingiu o limite de texto.',true);return;}
    input.value=draft;
    input.focus();
    return;
  }
  case 'reply-community-message':
  case 'cancel-community-reply':
    if(state.chatMode==='direct')return;
    if(action==='reply-community-message'&&(!id||!chatMessages().some(message=>message.id===id)))return;
    state.communityReply=action==='cancel-community-reply'?null:{key:communityReadingKey(),id};
    state.directMessageMenu=null;
    render();
    document.getElementById('message-text')?.focus();
    return;
  case 'toggle-community-search':{
    if(state.chatMode==='direct')return;
    const key=communityReadingKey();
    state.communitySavedPanel=null;
    state.communitySearch=state.communitySearch?.key===key?null:{key,query:'',limit:20};
    state.directMessageMenu=null;
    render();
    document.getElementById(state.communitySearch?'community-search':'toggle-community-search')?.focus();
    return;
  }
  case 'toggle-community-saved':{
    if(state.chatMode==='direct')return;
    const key=communityReadingKey();
    state.communitySearch=null;
    state.communitySavedPanel=state.communitySavedPanel===key?null:key;
    state.directMessageMenu=null;
    render();
    document.getElementById(state.communitySavedPanel?'community-saved-title':'toggle-community-saved')?.focus();
    return;
  }
  case 'toggle-community-saved-message':{
    if(!me()||state.chatMode==='direct'||!id||!chatMessages().some(message=>message.id===id))return;
    const uid=me(),saved=!readCommunitySaved().has(id);
    await attempt(async()=>{
      await firebase.setDoc(ref('members',uid,'communitySaved',id),{saved});
      if(me()===uid)showToast(saved?'Mensagem salva.':'Mensagem removida dos salvos.');
    },'changingCommunitySaved','Não foi possível sincronizar esta mensagem salva.');
    return;
  }
  case 'more-community-matches':
    if(state.chatMode!=='direct'&&state.communitySearch?.key===communityReadingKey()){
      state.communitySearch.limit+=20;render();
    }
    return;
  case 'jump-community-message':{
    if(state.chatMode==='direct'||!id||!chatMessages().some(message=>message.id===id))return;
    const targetId='community-message-'+id;
    if(state.communitySearch||state.communitySavedPanel||!document.getElementById(targetId)){
      state.communitySearch=null;state.communitySavedPanel=null;
      state.communityHistoryAnchor={key:communityReadingKey(),id};
      render();
    }
    focusCommunityMessage(id);
    return;
  }
  case 'latest-community-messages':{
    if(state.communityHistoryAnchor){state.communityHistoryAnchor=null;render();}
    const log=document.getElementById('chat-log');
    if(log?.dataset.communityReading){log.scrollTop=log.scrollHeight;rememberCommunityReading(log);}
    return;
  }
  case 'request-pilot-room':await attempt(requestPilotRoom,'changingPilotRoom');return;
  case 'open-pilot-city-review':await attempt(openPilotCityReview,'changingPilotRoom');return;
  case 'approve-pilot-city':await attempt(()=>approvePilotCity(id,btn.dataset.value),'changingPilotRoom');return;
  case 'chat-community':showCommunityChat(btn.dataset.value==='global'?'global':'community',true);return;
  case 'spotlight-open':
    if(!state.modal&&spotlightSuggestions().some(item=>item.post.id===id))openComments(id);
    return;
  case 'comments':openComments(id);return;
  case 'my-comment-activity':
    if(me()){
      state.myCommentActivity={entries:[],last:null,more:true,loading:false,error:'',type:'all',groupId:''};
      openModal('my-comment-activity');await loadMyCommentActivity();
    }
    return;
  case 'load-my-comments':await loadMyCommentActivity();return;
  case 'my-comment-type':
    if(['all','comments','replies'].includes(btn.dataset.value))await filterMyComments(btn.dataset.value,state.myCommentActivity?.groupId||'');
    return;
  case 'open-my-comment':{
    if(!me()||state.modal!=='my-comment-activity')return;
    const item=state.myCommentActivity?.entries.find(entry=>entry.key===id&&entry.userId===me());
    if(item)openComments(item.postId,item.commentId);
    return;
  }
  case 'toggle-comment-replies':
    if(state.modal==='comments'&&state.comments.filter(comment=>comment.parentId===id).length>=3){
      if(!state.expandedCommentReplies.delete(id))state.expandedCommentReplies.add(id);
      render();
    }
    return;
  case 'reply-to-comment':
    if(state.modal==='comments'&&!state.busy&&me()&&state.comments.some(item=>item.id===id&&!item.parentId)){
      state.commentReplyId=id;render();document.getElementById('comment-text')?.focus();
    }
    return;
  case 'view-replied-comment':
    if(state.modal==='comments'&&state.commentReplyId===id)focusPostComment(id);
    return;
  case 'cancel-comment-reply':
    if(state.modal==='comments'&&!state.busy){
      state.commentReplyId=null;render();document.getElementById('comment-text')?.focus();
    }
    return;
  case 'share-post':{
    if(!state.posts.some(post=>post.id===id))return;
    const link=contentLink('post',id);
    try{
      if(navigator.share) await navigator.share({title:'Publicação no HobbyHub',url:link});
      else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(link);showToast('Link da publicação copiado!');}
      else window.prompt('Copie o link da publicação:',link);
    }catch(error){if(error?.name!=='AbortError'){console.error(error);showToast('Não foi possível compartilhar esta publicação.',true);}}
    return;
  }
  case 'logout':await attempt(async()=>{
    try{await disableMobilePush(me(),{rememberChoice:false});}catch{ /* O aparelho pode estar offline. */ }
    unsubscribeAll();await firebase.signOut(auth);showToast('Você saiu da sua conta. Até logo!');
  });return;
  case 'follow':await attempt(async()=>{
    if(!id||id===me())return;
    const target=ref('members',me(),'following',id);
    if(state.followingIds.includes(id)){await firebase.deleteDoc(target);showToast('Você deixou de seguir esta pessoa.');}
    else{
      const batch=firebase.writeBatch(db);
      batch.set(target,{createdAt:now()});
      batch.set(ref('members',id,'notifications',`follow-${me()}`),notificationFields('follow'));
      await batch.commit();showToast('Agora você está seguindo esta pessoa!');
    }
  },'updatingFollow');return;
  case 'save-event':await attempt(async()=>{
    const uid=me(),intent=btn.dataset.value;
    if(!uid||!state.events.some(event=>event.id===id)||!['save','remove'].includes(intent))return;
    const target=ref('members',uid,'savedEvents',id);
    await firebase.runTransaction(db,async transaction=>{
      const saved=(await transaction.get(target)).exists();
      if(intent==='save'&&!saved)transaction.set(target,{savedAt:firebase.serverTimestamp()});
      if(intent==='remove'&&saved)transaction.delete(target);
    });
    if(me()===uid)showToast(intent==='save'?'Evento salvo.':'Evento removido dos salvos.');
  });return;
  case 'save':await attempt(async()=>{
    const uid=me(),target=ref('members',uid,'saved',id);
    const editor=state.modal==='post-options'&&state.postEditor?.fromSaved&&state.postEditor.id===id?state.postEditor:null;
    if(editor||state.savedIds.includes(id)){
      await firebase.deleteDoc(target);
      if(me()!==uid)return;
      if(editor&&state.postEditor===editor&&state.modal==='post-options')returnFromPostEditor();
      showToast('Removido dos seus salvos.');
    }
    else{await firebase.setDoc(target,{savedAt:now()});showToast('Publicação salva!');}
  });return;
  case 'like':await attempt(async()=>{
    const post=state.posts.find(p=>p.id===id);if(!post)return;
    const liked=(post.likes||[]).includes(me());
    await firebase.updateDoc(ref('posts',id),{likes:liked?firebase.arrayRemove(me()):firebase.arrayUnion(me())});
  });return;
  case 'join-group':await attempt(async()=>{
    const group=state.groups.find(g=>g.id===id);if(!group)return;
    const uid=me();if(!uid)return;
    const joined=group.members?.includes(uid),target=ref('groups',id);
    const origin={tab:state.tab,modal:state.modal,group:state.selectedGroup};
    if(joined){
      const batch=firebase.writeBatch(db);
      batch.update(target,{members:firebase.arrayRemove(uid)});
      batch.delete(ref('members',uid,'moderation',id));
      await batch.commit();
    }else await firebase.updateDoc(target,{members:firebase.arrayUnion(uid)});
    if(me()!==uid)return;
    watchPollNotices();
    if(joined&&state.groupFirstStepsId===id)state.groupFirstStepsId=null;
    if(!joined&&state.tab===origin.tab&&state.modal===origin.modal&&state.selectedGroup===origin.group){
      state.groupFirstStepsId=id;state.tab='groups';state.selectedGroup=id;openModal('group-detail');
    }
    showToast(joined?'Você saiu da comunidade.':'Bem-vindo à comunidade!');
  },'updatingGroup');return;
  case 'release-event-seat':await attempt(async()=>{
    const event=state.events.find(item=>item.id===id),uid=me();
    if(!event||!eventSeatOffer(event,uid))return;
    const status=await changeEventSeat(id,'leave-queue',uid);
    if(me()===uid&&status==='left-queue')showToast('Vaga liberada. Você saiu da lista de espera.');
  });return;
  case 'cancel-event-conflict':
    if(state.modal==='event-conflict')leaveEventConflict();
    return;
  case 'confirm-event-conflict':
  case 'rsvp':await attempt(async()=>{
    const override=btn.dataset.action==='confirm-event-conflict';
    if(override&&(state.modal!=='event-conflict'||state.eventConflict?.id!==id))return;
    const event=state.events.find(e=>e.id===id);if(!event)return;
    if(event.cancelled===true)return;
    const attending=(event.attendees||[]).includes(me());
    if(override&&attending){leaveEventConflict();return;}
    if(!attending&&(viewerEventSchedule(event).date<today()||(event.groupId&&!pollMember(event.groupId)&&!event.waitlist?.includes(me()))))return;
    const uid=me(),limited=Number.isInteger(event.capacity),queued=event.waitlist?.includes(uid),offered=eventSeatOffer(event);
    if(!uid)return;
    const eligible=!event.groupId||pollMember(event.groupId);
    const invitation=btn.dataset.value==='invitation';
    if(invitation&&(!eligible||attending||(queued&&!offered)))return;
    const intent=attending?'leave':queued&&(!offered||!eligible)?'leave-queue':'join';
    const willConfirm=intent==='join'&&(!limited||
      ((event.attendees||[]).length<event.capacity&&(!event.waitlist.length||offered)));
    if(!override&&willConfirm&&conflictingEvents(event).length){
      state.eventConflict={id,fromDetail:state.modal==='event-detail'};
      openModal('event-conflict');return;
    }
    if(override){
      leaveEventConflict();
      if(!willConfirm){showToast('A vaga não está mais disponível. Confira a lista de espera.');return;}
    }
    if(limited){
      const status=await changeEventSeat(id,intent,uid,override);
      if(me()!==uid)return;
      if(status==='conflict'){
        state.eventConflict={id,fromDetail:state.modal==='event-detail'};
        openModal('event-conflict');return;
      }
      const messages={left:'Participação removida.',confirmed:'Presença confirmada!',queued:'Você entrou na lista de espera.',
        'left-queue':'Você saiu da lista de espera.',expired:'A lista de espera foi atualizada. Confira a disponibilidade.',
        unavailable:'A vaga não está mais disponível. Confira a lista de espera.'};
      if(messages[status]){watchEventBulletins();showToast(messages[status]);}
      return;
    }
    await firebase.updateDoc(ref('events',id),{attendees:attending?firebase.arrayRemove(me()):firebase.arrayUnion(me())});
    watchEventBulletins();
    showToast(attending?'Participação removida.':event.groupId||invitation?'Presença confirmada!':'Sua participação foi marcada como interesse!');
  });return;
  case 'saved-post-options':
  case 'post-options':{
    if(!me()||!state.posts.some(post=>post.id===id))return;
    const fromSaved=action==='saved-post-options';
    if(fromSaved&&(state.tab!=='saved'||state.savedView!=='saved'||state.savedSelection||!state.savedIds.includes(id)))return;
    state.postEditor={id,fromSaved,previous:['comments','group-detail'].includes(state.modal)?state.modal:null,
      discussionScroll:document.getElementById('post-discussion')?.scrollTop};
    state.modal='post-options';render();return;
  }
  case 'saved-view':
    if(state.tab==='saved'&&Object.hasOwn(savedViews,btn.dataset.value)){
      if(state.savedView!==btn.dataset.value)state.savedSelection=null;
      state.savedView=btn.dataset.value;render();document.getElementById('saved-view-'+state.savedView)?.focus();
    }
    return;
  case 'resume-local-post-draft':{
    if(state.tab!=='saved'||state.savedView!=='drafts')return;
    const item=myPostDrafts().find(draft=>draft.key===id&&draft.available);
    if(!item)return;
    state.composingGroup=item.groupId||null;state.composingIntroduction=item.introduction;state.composingRecapId=null;
    state.pendingPostDraft=null;state.drafts.clear();state.drafts.set(item.key,item.draft);
    postComposer={files:{}};
    state.modal='compose';render();document.getElementById('post-content')?.focus();
    return;
  }
  case 'discard-local-post-draft':
    if(state.tab==='saved'&&state.savedView==='drafts'&&myPostDrafts().some(draft=>draft.key===id)){
      state.localDraftToDiscard=id;openModal('discard-local-post-draft');
    }
    return;
  case 'confirm-discard-local-post-draft':
    if(state.modal==='discard-local-post-draft'&&myPostDrafts().some(draft=>draft.key===state.localDraftToDiscard)){
      removePostDraft(state.localDraftToDiscard);state.localDraftToDiscard=null;closeModal();
    }
    return;
  case 'toggle-saved-reading-filter':
    if(state.tab==='saved'&&state.savedView==='saved'){
      state.savedReadingOnly=!state.savedReadingOnly;state.savedSelection=null;render();
    }
    return;
  case 'toggle-saved-reading-status':await attempt(async()=>{
    const uid=me();
    if(!uid||state.tab!=='saved'||state.savedView!=='saved'||!state.savedIds.includes(id))return;
    const read=!state.readSavedPosts.has(id);
    await firebase.updateDoc(ref('members',uid,'saved',id),{read});
    if(me()===uid)showToast(read?'Publicação marcada como lida.':'Publicação marcada para ler.');
  });return;
  case 'open-saved-comment':{
    const saved=state.savedComments.get(id);
    if(state.tab==='saved'&&state.savedView==='comments'&&saved&&state.savedCommentWatches.get(id)?.comment){
      openComments(saved.postId,saved.commentId);
    }
    return;
  }
  case 'remove-saved-comment':
  case 'toggle-saved-comment':await attempt(async()=>{
    const uid=me(),fromSaved=btn.dataset.action==='remove-saved-comment';
    if(!uid)return;
    const postId=state.selectedPost,key=fromSaved?id:savedCommentKey(postId,id);
    const saved=state.savedComments.has(key);
    if(fromSaved?state.tab!=='saved'||state.savedView!=='comments'||!saved:
       state.modal!=='comments'||!postId||!state.comments.some(comment=>comment.id===id))return;
    const target=ref('members',uid,'savedComments',key);
    if(saved)await firebase.deleteDoc(target);
    else await firebase.setDoc(target,{postId,commentId:id,savedAt:firebase.serverTimestamp()});
    if(me()===uid)showToast(saved?'Comentário removido dos salvos.':'Comentário salvo.');
  });return;
  case 'export-saved-posts':{
    if(!me()||state.tab!=='saved'||state.savedView!=='saved'||state.savedSelection)return;
    const collection=state.savedCollections.find(item=>item.id===state.selectedSavedCollection);
    if(!savedPostIdsForCollection(collection?.id).size)return;
    downloadFile(savedPostsExport(collection),collection?'hobbyhub-colecao.txt':'hobbyhub-salvos.txt','text/plain;charset=utf-8');
    return;
  }
  case 'edit-saved-note':
    if(me()&&state.tab==='saved'&&state.savedView==='saved'&&state.savedIds.includes(id)){
      state.savedNotePostId=id;openModal('edit-saved-note');
    }
    return;
  case 'toggle-saved-selection':
    if(state.tab==='saved'&&state.savedView==='saved'&&!state.busy){
      state.savedSelection=state.savedSelection?null:new Set();render();
    }
    return;
  case 'select-saved-post':
    if(state.tab==='saved'&&state.savedView==='saved'&&state.savedSelection&&!state.busy&&state.savedIds.includes(id)&&
       (!state.selectedSavedCollection||state.savedMemberships.get(id)?.includes(state.selectedSavedCollection))){
      if(!state.savedSelection.delete(id))state.savedSelection.add(id);
      render();
    }
    return;
  case 'choose-bulk-collection':
    if(state.tab==='saved'&&state.savedView==='saved'&&state.savedSelection?.size&&!state.busy)openModal('bulk-saved-collection');
    return;
  case 'add-selected-to-collection':await updateSavedSelection(id,false);return;
  case 'mark-selected-saved-read':await markSelectedSavedRead();return;
  case 'remove-selected-from-collection':await updateSavedSelection(id,true);return;
  case 'manage-saved-collections':
    if(state.tab==='saved'&&state.savedView==='saved'&&state.savedIds.includes(id)){
      state.collectionPostId=id;openModal('manage-saved-collections');
    }
    return;
  case 'create-saved-collection':
    if(state.tab==='saved'&&state.savedView==='saved'){
      if(state.modal!=='manage-saved-collections')state.collectionPostId=null;
      openModal('create-saved-collection');
    }
    return;
  case 'rename-saved-collection':
  case 'delete-saved-collection':
    if(me()&&state.tab==='saved'&&state.savedView==='saved'&&state.selectedSavedCollection===id&&state.savedCollections.some(item=>item.id===id)){
      state.editingSavedCollectionId=id;openModal(btn.dataset.action);
    }
    return;
  case 'confirm-delete-saved-collection':await attempt(async()=>{
    const uid=me();
    if(!uid||state.modal!=='delete-saved-collection'||state.editingSavedCollectionId!==id||
       !state.savedCollections.some(item=>item.id===id))return;
    await firebase.deleteDoc(ref('members',uid,'savedCollections',id));
    if(me()!==uid)return;
    if(state.selectedSavedCollection===id)state.selectedSavedCollection='';
    if(state.editingSavedCollectionId===id&&state.modal==='delete-saved-collection')closeModal();
    showToast('Coleção excluída.');
  });return;
  case 'toggle-saved-collection':await attempt(async()=>{
    const uid=me(),postId=state.collectionPostId;
    if(!uid||state.modal!=='manage-saved-collections'||!state.savedIds.includes(postId)||
       !state.savedCollections.some(item=>item.id===id))return;
    const selected=state.savedMemberships.get(postId)?.includes(id);
    await firebase.updateDoc(ref('members',uid,'saved',postId),{
      collectionIds:selected?firebase.arrayRemove(id):firebase.arrayUnion(id)
    });
    if(me()===uid)showToast(selected?'Publicação retirada da coleção.':'Publicação adicionada à coleção.');
  });return;
  case 'clear-saved-search':
    if(state.tab==='saved'){
      state.savedSearch='';render();document.getElementById('saved-search')?.focus();
    }
    return;
  case 'followed-posts-filter':
    if(state.tab==='saved'&&state.savedView==='following'&&['all','unread'].includes(btn.dataset.value)){
      state.followedPostsFilter=btn.dataset.value;render();
    }
    return;
  case 'read-followed-comments':{
    if(state.tab!=='saved'||state.savedView!=='following'||!state.followedPosts.has(id))return;
    const unread=unreadFollowedComments(id);
    if(!unread.length)return;
    markNotificationsRead(unread.map(comment=>({type:'followed-comment',readKey:followedCommentReadKey(id,comment.id)})));
    render();
    document.querySelector('[data-action="followed-posts-filter"][aria-pressed="true"]')?.focus();
    return;
  }
  case 'open-followed-conversation':{
    if(!state.followedPosts.has(id)||!state.posts.some(post=>post.id===id))return;
    const newest=unreadFollowedComments(id)[0];
    if(newest)markNotificationsRead([{type:'followed-comment',readKey:followedCommentReadKey(id,newest.id)}]);
    openComments(id,newest?.id);return;
  }
  case 'stop-followed-post':
  case 'toggle-followed-weekly-question':
  case 'toggle-followed-post':await attempt(async()=>{
    const uid=me();
    const following=state.followedPosts.has(id),stop=btn.dataset.action==='stop-followed-post';
    if(!uid)return;
    if(stop){
      if(state.tab!=='saved'||state.savedView!=='following'||!following)return;
    }else if(action==='toggle-followed-weekly-question'){
      if(state.modal!=='all-weekly-questions'||!myActiveWeeklyQuestions().some(({post})=>post.id===id))return;
    }else if(state.modal!=='post-options'||state.postEditor?.id!==id||!state.posts.some(post=>post.id===id))return;
    const target=ref('members',uid,'followedPosts',id);
    if(following)await firebase.deleteDoc(target);
    else await firebase.setDoc(target,{followedAt:firebase.serverTimestamp()});
    if(me()===uid)showToast(following?'Você parou de acompanhar a publicação.':'Você está acompanhando a publicação.');
  });return;
  case 'edit-post':
    if(state.modal!=='post-options'||state.postEditor?.id!==id||!state.posts.some(post=>post.id===id&&post.userId===me()))return;
    state.drafts.delete('edit-post:'+id);
    state.modal='edit-post';render();document.getElementById('edit-post-content')?.focus();return;
  case 'return-to-post':
    if(['post-options','edit-post'].includes(state.modal))returnFromPostEditor();
    return;
  case 'delete-post':if(!state.posts.some(post=>post.id===id&&post.userId===me())||!confirm('Excluir esta publicação definitivamente?'))return;
    await attempt(async()=>{
      const uid=me(),post=state.posts.find(item=>item.id===id);
      await firebase.deleteDoc(ref('posts',id));
      if(me()===uid&&post?.userId===uid)await discardUnlinkedGalleryMedia(galleryBase(uid,id),post);
      if(me()!==uid)return;
      if(state.modal==='post-options'&&state.postEditor?.id===id){
        if(state.postEditor.previous==='comments')closeModal();else returnFromPostEditor();
      }
      showToast('Publicação excluída.');
    });return;
  case 'comment-options':
    if(state.modal!=='comments'||state.busy||!me()||!state.comments.some(item=>item.id===id))return;
    state.commentEditor=state.commentEditor?.id===id?null:{id,editing:false};
    render();return;
  case 'copy-comment-link':
    if(me()&&state.modal==='comments'&&state.selectedPost&&state.comments.some(comment=>comment.id===id)){
      await copyContentLink(contentLink('comment',state.selectedPost,id),'Link do comentário copiado!','Copie o link do comentário:');
    }
    return;
  case 'edit-comment':
    if(state.modal!=='comments'||state.busy||state.commentEditor?.id!==id||!state.comments.some(item=>item.id===id&&item.userId===me()))return;
    state.drafts.delete('edit-comment:'+state.selectedPost+':'+id);
    state.commentEditor.editing=true;
    render();document.getElementById('edit-comment-text')?.focus();return;
  case 'close-comment-options':
    if(state.modal==='comments'&&!state.busy){state.commentEditor=null;render();}
    return;
  case 'delete-comment':if(state.modal!=='comments'||!state.comments.some(item=>item.id===id&&item.userId===me())||!confirm('Excluir este comentário?'))return;
    await attempt(async()=>{await firebase.deleteDoc(ref('posts',state.selectedPost,'comments',id));showToast('Comentário excluído.');});return;
  case 'report-post':openReport('post',id);return;
  case 'report-group-comment':openReport('comment',id);return;
  case 'report-content':openReport(btn.dataset.type,id,btn.dataset.media);return;
  default:return;
 }
}
document.addEventListener('click',async(event)=>{
 if(state.mobileChatOptions&&!event.target.closest('#mobile-chat-options, #chat-options-toggle')){
   state.mobileChatOptions=false;state.directMuteMenu=null;
   const options=document.getElementById('mobile-chat-options');
   if(options)options.hidden=true;
   document.getElementById('chat-options-toggle')?.setAttribute('aria-expanded','false');
 }
 const button=event.target.closest('[data-action]');if(button){event.preventDefault();await onAction(button);return;}
 if(event.target.matches('[data-overlay="true"]'))closeModal();
});
document.addEventListener('keydown',handleDialogKey);
document.addEventListener('toggle',event=>{
 const section=event.target,id=section.dataset?.groupIntroductions;
 if(id&&section.isConnected)state.openGroupIntroductions=section.open?id:null;
},true);
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'){void syncNotificationReads();void refreshNowNotices();if(me())renewMobilePush(me());}
 if(document.visibilityState==='visible'&&state.user){watchPollNotices();watchEventBulletins();scheduleEventOffers();scheduleEventReminderRefresh();loadHomeEventRooms();void loadPersonalHistory();render();}
 void markOpenConversationRead();
});
document.addEventListener('change',(event)=>{
 if(event.target.id==='my-comment-community'){
   void filterMyComments(state.myCommentActivity?.type||'all',event.target.value);return;
 }
 if(event.target.form?.id==='post-form'){
   const input=event.target;
   if(input.type==='file'&&Object.hasOwn(postGalleryFields,input.name)){
     const file=input.files?.[0],{kind}=postGalleryFields[input.name];
     if(!file||!postComposer||!galleryPilotAllowed()||state.busy)return;
     try{
       selectedMediaFile({[input.name]:file},input.name,kind);
       postComposer.files[input.name]=file;
       postComposer.error='';
       render();
     }catch(error){
       input.value='';
       showToast(error.message,true);
     }
     return;
   }
   savePostDraft(input.form);
 }
 if(['format','timeZone'].includes(event.target.name)&&['event-form','event-edit-form'].includes(event.target.form?.id)){
   syncEventFormatFields(event.target.form);return;
 }
 if(event.target.dataset?.feedbackStatus){
   const id=event.target.dataset.feedbackStatus,status=event.target.value,queue=state.productFeedbackQueue;
   if(status==='resolved'&&state.feedbackAdmin&&state.modal==='product-feedback-admin'&&queue?.entries.some(item=>item.id===id&&item.status!==status)){
     queue.resolutionId=id;
     render();
     document.getElementById('feedback-resolution-text')?.focus();
   }else{
     void updateProductFeedbackStatus(id,status);
   }
   return;
 }
 if(event.target.id==='moderation-member'){
   void loadModerationSelection(event.target.dataset.group,event.target.value);return;
 }
 if(Object.hasOwn(exploreFilterKeys,event.target.id)){
   state[exploreFilterKeys[event.target.id]]=event.target.value;
   if(event.target.id.startsWith('post-search-'))state.postSearchLimit=20;
 }
 else if(event.target.id==='welcome-hobby')state.welcomeHobby=event.target.value;
 else if(event.target.id==='event-hobby')state.eventHobby=event.target.value;
 else if(event.target.id==='event-community')state.eventCommunity=event.target.value;
 else if(event.target.id==='event-format-filter')state.eventFormat=event.target.value;
 else if(event.target.id==='event-city-filter')state.eventCityFilter=event.target.value;
 else if(event.target.id==='saved-post-order')state.savedPostOrder=event.target.value==='oldest'?'oldest':'recent';
 else if(event.target.id==='saved-group-filter'){
   state.savedGroup=event.target.value;
   state.savedSelection=null;
 }
 else if(event.target.id==='saved-collection-filter'){
   state.selectedSavedCollection=event.target.value;state.savedSelection=null;
 }
 else if(event.target.id==='group-hobby')state.groupHobby=event.target.value;
 else if(event.target.id==='group-city')state.groupCity=event.target.value;
 else if(event.target.id==='group-discovery-order')state.groupDiscoveryOrder=event.target.value==='active'?'active':'default';
 else if(event.target.id==='group-news-group'){state.groupNewsGroup=event.target.value;state.groupNewsLimit=20;}
 else return;
 render();
});
window.addEventListener('hashchange',openLinkedContent);
window.addEventListener('pagehide',clearVoiceDraft);
window.addEventListener('online',()=>{
 if(me())renewMobilePush(me());
 void syncNotificationReads();
 void migrateCommunitySaved(me());
 scheduleCommunityReadingSync();
 if(galleryPilotAllowed())void retryInterruptedGalleryUploads();
 else if(me())void refreshGalleryPilot(me());
});
window.visualViewport?.addEventListener('resize',updateMobileViewport);
window.visualViewport?.addEventListener('scroll',updateMobileViewport);
document.addEventListener('error',(event)=>{
 const media=event.target;
 if(!media.matches?.('[data-shared-media]'))return;
 const status=media.nextElementSibling;
 status.textContent=media.tagName==='IMG'
   ?'A foto não carregou. Confira se o link abre a imagem diretamente.'
   :'O vídeo não carregou. Confira se o link abre o arquivo de vídeo diretamente.';
 status.hidden=false;
 if(media.tagName==='VIDEO'&&media.parentElement.querySelector('[data-video-transcript]'))media.style.display='none';
 else media.remove();
},true);

document.addEventListener('input',(event)=>{
 if(operationsPage&&operationsAccess?.age&&event.target?.matches?.('[data-age-cost-sessions],[data-age-cost-fx]')){updateAgeCost(event.target);return;}
 if(Object.hasOwn(sharedMediaFieldsLimits,event.target.name)){
   const form=event.target.form;
   if(form?.id==='post-form'&&event.target.name==='photoDescription'){
     const photo=form.querySelector('[data-post-file-preview="photoFile"] img');
     if(photo)photo.alt=event.target.value.trim()||postGalleryFields.photoFile.previewLabel;
   }
   form?.querySelector('[data-media-preview]')?.replaceChildren();
   const status=form?.querySelector('[data-media-preview-status]');
   if(status)status.textContent='';
 }
 if(event.target.id==='sent-event-invite-search'&&state.sentEventInvites){
   state.sentEventInvites.query=event.target.value;
   state.sentEventInvites.limit=25;
   render();
   return;
 }
 if(event.target.id==='received-event-invite-search'&&state.receivedEventInvites){
   state.receivedEventInvites.query=event.target.value;
   state.receivedEventInvites.limit=25;
   render();
   return;
 }
 if(event.target.id==='event-chat-share-search'){
   const panel=state.eventChatShares.get(state.selectedEvent);
   if(state.modal==='event-chat-share'&&panel){panel.query=event.target.value;render();}
   return;
 }
 if(event.target.id==='all-saved-direct-search'&&state.allSavedDirect){
   state.allSavedDirect.query=event.target.value;state.allSavedDirect.limit=25;render();return;
 }
 if(event.target.id==='direct-thread-search'){state.directThreadSearch=event.target.value;render();return;}
 if(event.target.id==='message-text'){saveCurrentPrivateMessageDraft(event.target.value);return;}
 if(event.target.id==='community-search'&&state.chatMode!=='direct'&&state.communitySearch?.key===communityReadingKey()){
   state.communitySearch.query=event.target.value;
   state.communitySearch.limit=20;
   render();
   const log=document.getElementById('chat-log');if(log)log.scrollTop=0;
   return;
 }
 if(event.target.id==='direct-search'&&state.directSearch){
   state.directSearch.query=event.target.value;
   state.directSearch.limit=20;
   render();
   const log=document.getElementById('chat-log');if(log)log.scrollTop=0;
   return;
 }
 if(event.target.form?.id==='post-form')savePostDraft(event.target.form);
 if(event.target.id==='event-search'){state.eventSearch=event.target.value;render();return;}
 if(event.target.id==='saved-search'){state.savedSearch=event.target.value;render();return;}
 if(event.target.id==='group-news-search'){state.groupNewsSearch=event.target.value;state.groupNewsLimit=20;render();return;}
 if(event.target.matches('[data-live-search="true"]')){state.search=event.target.value;state.postSearchLimit=20;render();}
});
document.addEventListener('submit',async(event)=>{
 const form=event.target;
 if(!form.id)return;
 event.preventDefault();
 const data=Object.fromEntries(new FormData(form));
 const val=(key)=>String(data[key]||'').trim();
 if(form.hasAttribute?.('data-audio-review-item')){
   const id=form.id.slice('review-audio-item-form-'.length),decision=val('decision');
   await attempt(async()=>{
     const queue=audioReviewQueue;
     const item=queue?.items.find(item=>item.id===id);
     if(!audioReviewPage||!me()||!item)return;
     const saveStatus=async(fields,status)=>{
       const batch=firebase.writeBatch(db);
       batch.update(ref('reports',id),fields);
       batch.set(ref('members',item.reporterId,'audioReportStatuses',id),{status,updatedAt:firebase.serverTimestamp()});
       await batch.commit();
     };
     if(queue.status==='followup'){
       const resolve=event.submitter?.value==='resolve',note=val('followupNote');
       if(note.length>500)return;
       const fields={followupNote:note,followupAt:firebase.serverTimestamp(),followupBy:me()};
       if(resolve)await saveStatus({...fields,status:'resolved'},'completed');
       else await firebase.updateDoc(ref('reports',id),fields);
       await loadAudioReviewQueue('followup');
       showToast(resolve?'Caso marcado como resolvido.':'Nota interna salva.');
       return;
     }
     if(queue.status!=='pending'||!Object.hasOwn(audioReviewDecisions,decision))return;
     await saveStatus({status:'reviewed',decision,reviewedAt:firebase.serverTimestamp(),reviewedBy:me()},decision==='refer'?'in_review':'completed');
     await loadAudioReviewQueue();
     showToast('Decisão registrada.');
   });
   return;
 }
 switch(form.id){
  case 'review-audio-form':await reviewReportedAudio(form,val('reportId'));return;
  case 'reset-form':await attempt(async()=>{
    await firebase.sendPasswordResetEmail(auth,val('email'),accountEmailSettings());
    state.authMode='login';state.drafts.clear();
    showToast('Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha.');
  });return;
  case 'auth-form':await attempt(async()=>{
    const email=val('email'),password=String(data.password||'');
    if(state.authMode==='login'||ageEntryPilot)await firebase.signInWithEmailAndPassword(auth,email,password);
    else{
      if(ageTransitionClientEnabled)state.pendingSignup=null;
      else{
        const name=val('name'),location=val('location');if(name.length<2||!location||!validProfileCity(location))throw new Error('Informe seu nome e uma cidade válida.');
        state.pendingSignup={name,location};
      }
      let account;
      try {account=await firebase.createUserWithEmailAndPassword(auth,email,password);}
      catch(error){state.pendingSignup=null;throw error;}
      try{
        await sendAccountVerification(account.user);
        showToast('Conta criada. Enviamos um link para confirmar seu e-mail.');
      }catch(error){
        console.warn('HobbyHub: falha no envio da confirmação de e-mail.',error);
        showToast(ageTransitionClientEnabled?'Conta criada. Use a opção de confirmação na entrada ou no perfil.':'Conta criada. Use Enviar confirmação no seu perfil.',true);
      }
    }
  });return;
  case 'age-profile-form':await attempt(async()=>{
    const user=auth.currentUser;
    if(!ageTransitionClientEnabled||!user||state.user!==user||state.ageProfileSetup?.uid!==user.uid||
      ((ageEntryPilot||state.ageEntryRequired)&&state.ageEntryState!=='verified_adult_live'))return;
    const name=val('name'),location=val('location');
    if(name.length<2||name.length>60||!location||!validProfileCity(location))throw new Error('Informe seu nome e uma cidade válida.');
    const profile=await ensureMember(user,{deferMissing:true,profileDetails:{name,location}});
    if(auth.currentUser!==user||state.user!==user||!profile)return;
    state.welcomePending=true;openMemberSession(user,profile);
  });return;
  case 'edit-comment-form':await attempt(async()=>{
    const editor=state.commentEditor,postId=state.selectedPost,uid=me(),text=val('text');
    const comment=state.comments.find(item=>item.id===editor?.id&&item.userId===uid);
    if(!uid||!postId||!comment||state.modal!=='comments'||!editor.editing||!text||text.length>800)return;
    if(text!==comment.text){
      await firebase.updateDoc(ref('posts',postId,'comments',comment.id),{text,editedAt:firebase.serverTimestamp()});
      if(me()!==uid)return;
      showToast('Comentário atualizado.');
    }
    if(state.commentEditor===editor&&state.selectedPost===postId)state.commentEditor=null;
  });return;
  case 'edit-post-form':await attempt(async()=>{
    const editor=state.postEditor,uid=me(),content=val('content');
    const post=state.posts.find(item=>item.id===editor?.id&&item.userId===uid);
    if(!uid||!post||state.modal!=='edit-post'||content.length>2000)return;
    const media=galleryPilotAllowed()?await readGalleryMedia(data,val,post,galleryBase(uid,post.id)):readSharedMediaFields(val);
    if(me()!==uid)return;
    if(!content&&!media.photoUrl&&!media.videoUrl&&!media.photoAsset&&!media.videoAsset)throw new Error('Inclua texto, uma foto ou um vídeo.');
    const updates={};
    if(content!==post.content)updates.content=content;
    for(const [key,value] of Object.entries(media))if(value!==(post[key]||''))updates[key]=value;
    if(Object.keys(updates).length){
      await writeGalleryMedia(galleryBase(uid,post.id),post,updates,
        ()=>firebase.updateDoc(ref('posts',post.id),{...updates,editedAt:firebase.serverTimestamp()}),true);
      if(me()!==uid)return;
      showToast('Publicação atualizada.');
    }
    if(state.postEditor===editor&&state.modal==='edit-post')returnFromPostEditor();
  });return;
  case 'post-form':{
   if(state.modal!=='compose')return;
   const editor=postComposer??={files:{}};
   Object.assign(data,editor.files);
   savePostDraft(form);
   await attempt(async()=>{
    editor.error='';
    editor.progress=Object.keys(editor.files).length?'Enviando mídia…':'Publicando…';
    render();
    try{
      const content=val('content');
      if(content.length>2000)throw new Error('A publicação aceita até 2.000 caracteres.');
      const uid=me(),key=postDraftKey(),originalDraft=readPostDraft(key);
      const groupId=state.composingGroup,eventRecapId=state.composingRecapId,introduction=state.composingIntroduction;
      if(eventRecapId){
        const event=state.events.find(item=>item.id===eventRecapId);
        if(!canComposeEventRecap(event)||event.groupId!==groupId)throw new Error('Este encontro não está mais disponível para publicar um relato.');
      }
      const destination=galleryPilotAllowed()?firebase.doc(col('posts')):null;
      const media=destination?await readGalleryMedia(data,val,{},galleryBase(uid,destination.id)):readSharedMediaFields(val);
      if(!content&&!media.photoUrl&&!media.videoUrl&&!media.photoAsset&&!media.videoAsset)throw new Error('Inclua texto, uma foto ou um vídeo.');
      if(me()!==uid)return;
      const mediaFields=Object.fromEntries(Object.entries(media).filter(([,value])=>value));
      const payload={userId:uid,userName:myName(),userAvatar:state.profile.avatar,location:myLocation(),hobby:val('hobby'),content,...mediaFields,format:val('format'),likes:[],createdAt:now(),...(groupId?{groupId}:{}),...(eventRecapId?{eventRecapId}:{}),...(groupId&&introduction?{groupIntroduction:true}:{})};
      if(editor.progress!=='Publicando…'){
        editor.progress='Publicando…';
        if(postComposer===editor)render();
      }
      if(destination)await writeGalleryMedia(galleryBase(uid,destination.id),{},media,()=>firebase.setDoc(destination,payload));
      else await firebase.addDoc(col('posts'),payload);
      const saved=readPostDraft(key);
      if(key&&originalDraft?.content===data.content&&Object.keys(sharedMediaFieldsLimits).every(name=>originalDraft[name]===(data[name]||''))&&JSON.stringify(saved)===JSON.stringify(originalDraft))removePostDraft(key);
      if(me()!==uid||postComposer!==editor||state.modal!=='compose')return;
      if(groupId===state.invitedGroupId)state.invitedGroupId=null;
      if(groupId===state.groupFirstStepsId&&introduction)state.groupFirstStepsId=null;
      closeModal();setTab(groupId?'groups':'home');
      if(groupId){state.selectedGroup=groupId;openModal('group-detail');}
      showToast('Sua publicação está no ar!');
    }catch(error){
      if(postComposer===editor)editor.error=friendlyError(error);
      else throw error;
    }finally{
      editor.progress='';
    }
   });return;
  }
  case 'saved-note-form':await attempt(async()=>{
    const uid=me(),id=state.savedNotePostId,note=val('note');
    if(!uid||state.modal!=='edit-saved-note'||!state.savedIds.includes(id)||note.length>500)return;
    if(note!==(state.savedNotes.get(id)||'')){
      await firebase.updateDoc(ref('members',uid,'saved',id),{note});
      if(me()!==uid)return;
      showToast(note?'Nota salva.':'Nota apagada.');
    }
    if(state.savedNotePostId===id&&state.modal==='edit-saved-note')closeModal();
  });return;
  case 'rename-saved-collection-form':await attempt(async()=>{
    const uid=me(),id=state.editingSavedCollectionId,name=val('name');
    const collection=state.savedCollections.find(item=>item.id===id);
    if(!uid||state.modal!=='rename-saved-collection'||!collection||!name||name.length>60)return;
    if(name!==collection.name){
      await firebase.updateDoc(ref('members',uid,'savedCollections',id),{name});
      if(me()!==uid)return;
      showToast('Coleção renomeada.');
    }
    if(state.editingSavedCollectionId===id&&state.modal==='rename-saved-collection')closeModal();
  });return;
  case 'saved-collection-form':await attempt(async()=>{
    const uid=me(),name=val('name'),postId=state.collectionPostId;
    if(!uid||state.modal!=='create-saved-collection'||!name||name.length>60)return;
    await firebase.addDoc(col('members',uid,'savedCollections'),{name,createdAt:firebase.serverTimestamp()});
    if(me()===uid&&state.modal==='create-saved-collection'){
      if(state.savedSelection?.size)openModal('bulk-saved-collection');
      else if(postId&&state.savedIds.includes(postId))openModal('manage-saved-collections');
      else closeModal();
      showToast('Coleção criada.');
    }
  });return;
  case 'group-form':await attempt(async()=>{
    const name=val('name');if(name.length<3)return;
    await firebase.addDoc(col('groups'),{name,hobby:val('hobby'),description:val('description'),location:val('location'),createdBy:me(),members:[me()],createdAt:now()});
    closeModal();state.groupView='mine';setTab('groups');showToast('Comunidade criada com sucesso!');
  });return;
  case 'save-event-search-form':await attempt(async()=>{
    const uid=me(),name=val('name'),search=currentEventSearch();
    if(!uid||state.modal!=='saved-event-searches'||!state.savedEventSearchesLoaded||!name||name.length>60||!Object.values(search).some(Boolean))return;
    await firebase.addDoc(col('members',uid,'savedEventSearches'),{name,...search});
    if(me()!==uid)return;
    clearSubmittedDraft(form.id,form.id,'name',data.name);
    showToast('Busca salva.');
  });return;
  case 'event-hobby-alert-form':await attempt(async()=>{
    const uid=me(),hobby=val('hobby'),scope=val('scope');
    if(!uid||state.modal!=='event-hobby-alerts'||!state.eventHobbyAlertsLoaded||
       !TOPICS.some(topic=>topic.name===hobby)||!Object.hasOwn(eventHobbyAlertScopes,scope))return;
    if(state.eventHobbyAlerts.get(hobby)?.scope===scope)return;
    await firebase.setDoc(ref('members',uid,'eventHobbyAlerts',hobby),{scope,since:firebase.serverTimestamp()});
    if(me()===uid)showToast('Alerta salvo.');
  });return;
  case 'now-intent-form':{
    const view=currentNowView();
    if(!view)return;
    const hobby=val('hobby');
    if(!TOPICS.some(topic=>topic.name===hobby))return;
    view.draft={activity:val('activity'),hobby,time:val('time'),goal:val('goal'),optIn:data.optIn==='on'};
    await attempt(async()=>{
      await nowRequest(view,'publish',{intent:view.draft});
      if(currentNowView()===view){
        await refreshNow(view);
        if(currentNowView()===view)showToast('Intenção criada.');
      }
    });return;
  }
  case 'event-form':await attempt(async()=>{
    const groupId=state.eventGroupId;
    const fromPoll=state.eventTemplate?.source==='poll';
    if(fromPoll&&(!canDraftPollEvent(state.pollDetail)||state.pollDetail.groupId!==groupId))throw new Error('A criação por enquete exige permissão de moderação na comunidade.');
    const uid=me(),isRepeat=Boolean(state.eventTemplate&&!fromPoll);
    const limit=val('capacity'),capacity=Number(limit);
    if(limit&&(!Number.isInteger(capacity)||capacity<2||capacity>200))throw new Error('Escolha entre 2 e 200 vagas.');
    const time=val('time'),endTime=val('endTime'),format=val('format')||'in-person',roomUrl=val('roomUrl');
    const timeZone=format==='online'?(val('timeZone')||defaultEventTimeZone()):'';
    if(timeZone&&!Object.hasOwn(eventTimeZones,timeZone))throw new Error('Escolha um fuso horário válido.');
    if(val('date')<eventZoneToday(timeZone))throw new Error('A data deve ser hoje ou no futuro.');
    const location=format==='online'?'Online':val('location');
    const city=format==='online'?'':val('city');
    if(format==='online'&&!validEventRoomUrl(roomUrl))throw new Error('Informe um link HTTPS válido para a sala.');
    if(!location)throw new Error('Informe o local do encontro.');
    validateEventEndTime(time,endTime);
    const fields={...(limit?{capacity,waitlist:[],offerAt:null}:{}),title:val('title'),date:val('date'),time,...(endTime?{endTime}:{}),...(timeZone?{timeZone}:{}),hobby:val('hobby'),format,location,...(city?{city}:{}),description:val('description'),createdBy:uid,attendees:[uid],createdAt:now(),...(groupId?{groupId}:{})};
    let created;
    if(format==='online'){
      if(fields.description.includes(roomUrl))throw new Error('Use apenas o campo privado para o link da sala.');
      created=firebase.doc(col('events'));
      const batch=firebase.writeBatch(db);
      batch.set(created,fields);
      batch.set(ref('events',created.id,'private','room'),{url:roomUrl,ownerId:uid});
      await batch.commit();
    }else{
      created=await firebase.addDoc(col('events'),fields);
    }
    if(me()!==uid)return;
    state.eventTemplate=null;
    closeModal();setTab(groupId?'groups':'events');
    if(isRepeat)openEventDetail(created.id);
    else if(groupId){state.selectedGroup=groupId;openModal('group-detail');}
    showToast(isRepeat?'Nova edição criada! Copie o novo convite.':'Evento criado! Convide sua comunidade.');
  });return;
  case 'event-edit-form':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent);
    if(!event||event.createdBy!==me()||event.cancelled===true)return;
    const date=val('date'),time=val('time'),endTime=val('endTime'),format=val('format')||eventFormat(event),roomUrl=val('roomUrl');
    const timeZone=format==='online'?(val('timeZone')||defaultEventTimeZone()):'';
    if(timeZone&&!Object.hasOwn(eventTimeZones,timeZone))throw new Error('Escolha um fuso horário válido.');
    const location=format==='online'?'Online':val('location');
    const city=format==='online'?'':val('city');
    if(date<eventZoneToday(timeZone)||!time||!location)throw new Error('Informe data, horário e local válidos.');
    if(format==='online'&&!validEventRoomUrl(roomUrl))throw new Error('Informe um link HTTPS válido para a sala.');
    validateEventEndTime(time,endTime);
    const target=ref('events',event.id);
    const changed=await firebase.runTransaction(db,async transaction=>{
      const latest=(await transaction.get(target)).data();
      if(!latest||latest.cancelled===true)throw new Error('Este evento já foi cancelado ou removido.');
      const roomRef=ref('events',event.id,'private','room');
      const previousRoom=latest.format==='online'?(await transaction.get(roomRef)).data()?.url:'';
      if(format==='online'&&latest.description?.includes(roomUrl))throw new Error('Escolha um link que não esteja na descrição pública do evento.');
      const cityChanged=city!==(latest.city||'');
      if(!cityChanged&&date===latest.date&&time===latest.time&&endTime===(latest.endTime||'')&&timeZone===(latest.timeZone||'')&&location===latest.location&&format===latest.format&&
         (format!=='online'||previousRoom===roomUrl))return false;
      const revision=(latest.revision||0)+1;
      const previousLocation=format==='online'&&/https?:\/\/|www\./i.test(latest.location)?'Online':latest.location;
      const previousSchedule={date:latest.date,time:latest.time,endTime:latest.endTime||'',timeZone:latest.timeZone||'',location:previousLocation,revision,...(cityChanged?{city:latest.city||''}:{})};
      transaction.update(target,{date,time,endTime,timeZone,format,location,...(cityChanged?{city}:{}),previousSchedule,revision,scheduleChangedAt:firebase.serverTimestamp()});
      if(format==='online')transaction.set(roomRef,{url:roomUrl,ownerId:latest.createdBy});
      else if(latest.format==='online')transaction.delete(roomRef);
      return true;
    });
    if(state.modal==='event-edit'&&state.selectedEvent===event.id)openEventDetail(event.id);
    showToast(changed?'Evento atualizado.':'Nenhuma alteração no evento.');
  });return;
  case 'event-bulletin-form':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent),uid=me();
    const text=val('text');
    if(!uid||event?.createdBy!==uid||event.cancelled||state.modal!=='event-detail'||text.length<3||text.length>500)return;
    await firebase.addDoc(col('events',event.id,'bulletins'),{text,createdAt:firebase.serverTimestamp()});
    if(me()===uid&&state.selectedEvent===event.id&&state.modal==='event-detail'){
      clearSubmittedDraft(form.id,form.dataset.draftKey,'text',data.text);
      watchEventBulletins();showToast('Recado publicado para quem confirmou presença.');
    }
  });return;
  case 'event-question-form':
  case 'event-answer-form':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent),uid=me();
    if(!event||event.cancelled||!uid||state.modal!=='event-detail')return;
    const answering=form.id==='event-answer-form';
    const field=answering?'answer':'question';
    const content=val(field);
    if(answering){
      const questionId=state.eventAnswerId;
      if(event.createdBy!==uid||!content||!state.eventDiscussion?.questions.some(item=>item.id===questionId))return;
      const questionRef=ref('events',event.id,'questions',questionId);
      await firebase.runTransaction(db,async transaction=>{
        const question=(await transaction.get(questionRef)).data();
        if(!question)throw new Error('Esta pergunta está indisponível.');
        transaction.update(questionRef,{answer:content,answeredAt:firebase.serverTimestamp()});
        if(!question.answer&&question.authorId!==uid){
          const notice=ref('members',question.authorId,'notifications',`event-answer-${event.id}:${questionId}`);
          transaction.set(notice,{type:'event-answer',actorId:uid,eventId:event.id,questionId,createdAt:firebase.serverTimestamp()});
        }
      });
      if(state.eventAnswerId===questionId)state.eventAnswerId=null;
    }else{
      if(content.length<3)return;
      await firebase.addDoc(col('events',event.id,'questions'),{authorId:uid,question:content,createdAt:firebase.serverTimestamp()});
    }
    if(me()===uid&&state.selectedEvent===event.id&&state.modal==='event-detail'){
      clearSubmittedDraft(form.id,form.dataset.draftKey,field,data[field]);
      await loadEventQuestions(event.id);
      showToast(answering?'Resposta publicada.':'Pergunta enviada.');
    }
  });return;
  case 'event-feedback-form':await attempt(async()=>{
    const event=state.events.find(item=>item.id===state.selectedEvent);
    const uid=me(),answer=val('attended'),comment=val('comment');
    if(!feedbackAvailable(event)||!canReviewEvent(event,uid)||!['yes','no'].includes(answer)||comment.length>500)return;
    await firebase.setDoc(ref('events',event.id,'feedback',uid),{
      attended:answer==='yes',comment,updatedAt:firebase.serverTimestamp()
    });
    if(me()===uid&&state.modal==='event-detail'&&state.selectedEvent===event.id)await loadEventFeedback(event);
    showToast('Avaliação salva.');
  });return;
  case 'poll-form':await attempt(async()=>{
    const group=state.groups.find(item=>item.id===state.selectedGroup);
    if(!pollMember(group?.id)||!canManageGroup(group))return;
    const question=val('question'),days=Number(val('days'));
    const choices=pollOptions.map(val).filter(Boolean);
    if(question.length<3||choices.length<2||!([1,3,7].includes(days)))throw new Error('Informe uma pergunta e pelo menos duas opções.');
    if(new Set(choices.map(norm)).size!==choices.length)throw new Error('Escreva opções diferentes entre si.');
    const options=Object.fromEntries(pollOptions.map((key,index)=>[key,choices[index]||'']));
    const poll=firebase.doc(col('groups',group.id,'polls')),uid=me();
    const batch=firebase.writeBatch(db);
    batch.set(poll,{question,options,createdBy:uid,createdAt:firebase.serverTimestamp(),endsAt:firebase.Timestamp.fromMillis(now()+days*86400000)});
    batch.set(ref('groups',group.id,'polls',poll.id,'totals','main'),{a:0,b:0,c:0,d:0});
    await batch.commit();
    if(me()===uid&&state.selectedGroup===group.id&&state.modal==='poll-create'){
      openModal('group-polls');await loadGroupPolls(group.id);
    }
    if(me()===uid)showToast('Enquete publicada!');
  });return;
  case 'moderate-post-form':await attempt(async()=>{
    const uid=me(),target=state.groupRemoval,reason=val('reason');
    if(!target||!reason||reason.length>300||!canManageGroup(state.groups.find(group=>group.id===target.groupId)))return;
    const postRef=ref('posts',target.postId),entryRef=firebase.doc(col('groups',target.groupId,'moderationLog'));
    const {content,pointer}=moderationTargetRefs(target.postId,target.commentId);
    await firebase.runTransaction(db,async transaction=>{
      const post=(await transaction.get(postRef)).data();
      if(!post||post.groupId!==target.groupId)throw new Error('Esta publicação já está indisponível.');
      const snapshot=target.commentId?(await transaction.get(content)).data():post;
      if(!snapshot)throw new Error('Este comentário já está indisponível.');
      const reportRef=target.reportId?ref('groups',target.groupId,'reports',target.reportId):null;
      const report=reportRef?(await transaction.get(reportRef)).data():null;
      if(reportRef&&report?.status!=='pending')throw new Error('Esta denúncia já foi revisada.');
      transaction.set(entryRef,{postId:target.postId,...(target.commentId?{commentId:target.commentId,comment:snapshot}:{post}),reason,removedBy:uid,removedAt:firebase.serverTimestamp()});
      transaction.set(pointer,{groupId:target.groupId,entryId:entryRef.id});
      transaction.delete(content);
      if(reportRef){
        transaction.update(reportRef,{status:'removed',reviewedBy:uid,reviewedAt:firebase.serverTimestamp(),moderationId:entryRef.id});
        trackGroupMediaReport(transaction,target.groupId,target.reportId,report,'completed');
      }
    });
    if(me()!==uid)return;
    if(state.groupRemoval===target&&state.modal==='moderate-post'){
      state.groupRemoval=null;state.selectedGroup=target.groupId;
      if(target.reportId){openModal('group-report-queue');await loadGroupReportQueue(target.groupId);}
      else if(target.commentId)openComments(target.postId);
      else openModal('group-detail');
    }
    showToast(target.commentId?'Comentário retirado. O registro está no histórico de moderação.':'Publicação retirada. O registro está no histórico de moderação.');
  });return;
  case 'profile-form':await attempt(async()=>{
    const name=val('name'),location=val('location'),avatarValue=val('avatar');
    if(!name||!avatarValue)throw new Error('Nome e avatar são obrigatórios.');
    if(!validProfileCity(location))throw new Error('Informe uma cidade válida.');
    const hobbies=[...new Set(val('hobbies').split(',').map(s=>s.trim()).filter(Boolean))].slice(0,10);
    const uid=me();
    if(!uid)return;
    if(!location&&state.editProfileCity)throw new Error('Informe sua cidade para manter o acesso à sala local.');
    const profile=state.profile||{},base=galleryBase(uid);
    const media=galleryPilotAllowed()?await readGalleryMedia(data,val,profile,base):readSharedMediaFields(val);
    if(me()!==uid)return;
    for(const [,field] of galleryAssetKinds){
      if(media[field]===(profile[field]||''))delete media[field];
    }
    const batch=firebase.writeBatch(db);
    batch.update(memberRef(uid),{name,location:'Brasil',avatar:avatarValue,bio:val('bio'),hobbies,...media});
    if(location&&location!=='Brasil')batch.set(privateProfileCityRef(uid),{location});
    await writeGalleryMedia(base,profile,media,()=>batch.commit(),true);
    if(me()!==uid)return;
    closeModal();showToast('Perfil atualizado!');
  });return;
  case 'testimonial-form':await attempt(async()=>{
    const recipient=state.viewUser,text=val('text');
    if(!recipient||recipient===me()||!text)return;
    await firebase.setDoc(ref('members',recipient,'testimonials',me()),{text,createdAt:now(),approved:false});
    clearSubmittedDraft(form.id,form.dataset.draftKey,'text',data.text);
    await loadPersonTestimonials(recipient);
    showToast('Depoimento enviado para aprovação.');
  });return;
  case 'comment-form':await attempt(async()=>{
    const text=val('text'),postId=state.selectedPost,uid=me(),parentId=state.commentReplyId;
    if(!uid||!text||text.length>800||!postId||state.modal!=='comments')return;
    const parent=parentId&&state.comments.find(item=>item.id===parentId&&!item.parentId);
    if(parentId&&!parent)throw new Error('Este comentário não está mais disponível.');
    const comment=firebase.doc(col('posts',postId,'comments'));
    const owner=parent?parent.userId:state.posts.find(post=>post.id===postId)?.userId;
    const type=parent?'comment-reply':'comment';
    const batch=firebase.writeBatch(db);
    batch.set(comment,{userId:uid,userName:myName(),text,createdAt:now(),...(parent?{parentId}:{})});
    if(owner&&owner!==uid)batch.set(ref('members',owner,'notifications',`${type}-${postId}:${comment.id}`),notificationFields(type,postId,comment.id));
    await batch.commit();
    if(me()!==uid)return;
    const group=state.groups.find(item=>item.id===state.invitedGroupId);
    if(group?.pinnedPostId===postId)state.invitedGroupId=null;
    clearSubmittedDraft(form.id,form.dataset.draftKey,'text',data.text);
    if(state.selectedPost===postId&&state.modal==='comments'){
      if(parentId)state.expandedCommentReplies.add(parentId);
      if(state.commentReplyId===parentId)state.commentReplyId=null;
    }
    showToast(parent?'Resposta publicada!':'Comentário publicado!');
  });return;
  case 'delete-direct-message-form':await attempt(async()=>{
    const editor=state.directMessageEditor,uid=me();
    if(!editor||state.modal!=='delete-direct-message'||state.chatMode!=='direct'||state.chatTarget?.uid!==editor.peer)return;
    const target=firebase.doc(directMessagesCol(threadId(uid,editor.peer)),editor.id);
    await firebase.runTransaction(db,async transaction=>{
      const message=(await transaction.get(target)).data();
      if(message?.deletedAt)return;
      if(!canEditDirectMessage(message))throw new Error('O prazo para apagar esta mensagem terminou.');
      transaction.update(target,{text:'',deletedAt:firebase.serverTimestamp()});
    });
    if(me()!==uid)return;
    if(state.directMessageEditor===editor&&state.modal==='delete-direct-message')closeModal();
    const removed=state.directMessages.find(item=>item.id===editor.id);
    const needsCleanup=removed?.audioAsset===true&&privateAudioAllowed();
    const cleaned=!needsCleanup||await discardPrivateAudio(threadId(uid,editor.peer),editor.id);
    if(me()===uid)showToast(cleaned?'Mensagem apagada para todos.':'Mensagem apagada. A limpeza do áudio pode ser repetida na conversa.',!cleaned);
  },'busy','Não foi possível apagar esta mensagem.');return;
  case 'edit-direct-message-form':await attempt(async()=>{
    const editor=state.directMessageEditor,uid=me(),text=val('text');
    if(!editor||state.modal!=='edit-direct-message'||state.chatMode!=='direct'||state.chatTarget?.uid!==editor.peer||!text||text.length>1500)return;
    if(text!==editor.text){
      const target=firebase.doc(directMessagesCol(threadId(uid,editor.peer)),editor.id);
      await firebase.runTransaction(db,async transaction=>{
        const current=await transaction.get(target);
        const message=current.data();
        if(!canEditDirectMessage(message))throw new Error('O prazo para editar esta mensagem terminou.');
        if(message.text!==editor.text)throw new Error('A mensagem mudou em outro dispositivo. Feche a edição e abra novamente.');
        transaction.update(target,{text,editedAt:firebase.serverTimestamp()});
      });
      if(me()===uid)showToast('Mensagem editada.');
    }
    if(me()===uid&&state.directMessageEditor===editor&&state.modal==='edit-direct-message')closeModal();
  },'busy','Não foi possível editar esta mensagem.');return;
  case 'event-chat-share-form':await sendEventChatInvites();return;
  case 'message-form':await attempt(async()=>{
    const recording=voiceDraft?.thread===voiceConversation()?voiceDraft:null;
    if(recording&&!recording.audio)return;
    const audio=state.chatMode==='direct'?(recording?.audio||selectedPrivateAudio(data.audioFile)):null;
    const text=val('message')||(audio?'Mensagem de áudio':'');if(!text)return;
    const key=form.dataset.draftKey;
    const payload={senderId:me(),senderName:myName(),text,createdAt:now()};
    if(state.chatMode==='direct'){
      if(!state.chatTarget?.uid||state.blockedIds.includes(state.chatTarget.uid))return;
      const peer=state.chatTarget.uid,draftStorageKey=privateMessageDraftKey(peer);
      const replyTo=state.directReply?.id||'';
      if(replyTo)payload.replyTo=replyTo;
      savePrivateMessageDraft(draftStorageKey,data.message,replyTo);
      try{
        const id=threadId(payload.senderId,peer),target=directMessagesCol(id);
        if(audio)await sendPrivateAudio(id,firebase.doc(target).id,audio,text,replyTo);
        else await firebase.addDoc(target,payload);
        if(recording&&voiceDraft===recording)clearVoiceDraft();
      }
      catch(error){
        if(contactPilot.enabled&&error?.code==='permission-denied'&&me()===payload.senderId&&state.chatTarget?.uid===peer){openContactRequest(peer);return;}
        throw error;
      }
      const saved=readPrivateMessageDraft(draftStorageKey);
      if(!saved||(saved.message===data.message&&saved.replyTo===replyTo)){
        savePrivateMessageDraft(draftStorageKey,'','');
        if(me()===payload.senderId&&state.chatMode==='direct'&&state.chatTarget?.uid===peer&&(state.directReply?.id||'')===replyTo){
          const current=document.getElementById(form.id);
          if(!current||current.dataset.draftKey!==key||current.elements.message.value===data.message)state.directReply=null;
        }
        clearSubmittedDraft(form.id,key,'message',data.message);
      }
    }else{
      const reply=state.communityReply;
      if(reply?.key===communityReadingKey()&&chatMessages().some(message=>message.id===reply.id))payload.replyTo=reply.id;
      if(protectedLocalChat&&state.chatMode==='community'){
        if(!pilotLocalRoom.id){showToast('Entre na sala local antes de enviar mensagens.',true);return;}
        await firebase.addDoc(pilotRoomMessages(pilotLocalRoom.id),payload);
      }else{
        await firebase.addDoc(col('messages'),{...payload,location:myLocation(),scope:state.chatMode==='global'?'global':'local'});
      }
      if(state.communityReply===reply)state.communityReply=null;
      clearSubmittedDraft(form.id,key,'message',data.message);
    }
    if(me()===payload.senderId)showToast(audio?'Áudio enviado.':'Mensagem enviada.');
  },'busy',state.chatMode==='direct'?'Não foi possível enviar uma mensagem nesta conversa.':undefined);return;
  case 'feedback-supplement-form':await attempt(async()=>{
    const detail=state.feedbackSupplements,uid=me(),message=val('message');
    if(!uid||state.modal!=='my-feedback-detail'||detail?.id!==state.selectedFeedbackId||
       !state.myProductFeedback?.some(item=>item.id===detail.id&&item.status==='in-review'))return;
    if(message.length<3||message.length>600)throw new Error('Escreva um complemento de 3 a 600 caracteres.');
    const saved=firebase.doc(feedbackSupplementsRef(detail.id));
    const feedback=firebase.doc(db,'artifacts',PROJECT,'productFeedback',detail.id);
    const batch=firebase.writeBatch(db);
    batch.set(saved,{message,createdAt:firebase.serverTimestamp()});
    batch.update(feedback,{hasUnreadSupplements:true,lastSupplementId:saved.id});
    await batch.commit();
    if(me()!==uid||state.feedbackSupplements!==detail||state.modal!==detail.modal)return;
    if(!detail.entries.some(item=>item.id===saved.id)){
      detail.entries.unshift({id:saved.id,message,createdAt:{toMillis:()=>Date.now()}});
    }
    clearSubmittedDraft(form.id,form.dataset.draftKey,'message',data.message);
    showToast('Complemento enviado.');
  });return;
  case 'product-feedback-resolution-form':
    await updateProductFeedbackStatus(state.productFeedbackQueue?.resolutionId,'resolved',val('resolution'));return;
  case 'product-feedback-form':await attempt(async()=>{
    const uid=me(),category=val('category'),message=val('message');
    if(!uid||state.modal!=='product-feedback'||!['problem','suggestion'].includes(category))return;
    if(message.length<3||message.length>600)throw new Error('Escreva uma mensagem de 3 a 600 caracteres.');
    await firebase.addDoc(firebase.collection(db,'artifacts',PROJECT,'productFeedback'),{
      authorId:uid,category,message,createdAt:firebase.serverTimestamp(),status:'new'
    });
    if(me()===uid&&state.modal==='product-feedback'){closeModal();showToast('Feedback enviado à administração.');}
  });return;
  case 'report-form':await attempt(async()=>{
    const target=state.reportTarget;
    if(!target||!me())return;
    const {media,...record}=target;
    const reason=media?`${mediaReportLabels[media]} · ${val('reason')}`:val('reason');
    const fields={reporterId:me(),reason,details:val('details')};
    if(target.groupId){
      const reports=col('groups',target.groupId,'reports');
      const payload={...fields,targetType:target.targetType,postId:target.postId,commentId:target.commentId,
        text:target.targetText,createdAt:firebase.serverTimestamp(),status:'pending'};
      if(media==='photo'||media==='video'){
        const report=firebase.doc(reports),batch=firebase.writeBatch(db);
        batch.set(report,payload);
        trackGroupMediaReport(batch,target.groupId,report.id,payload,'received');
        await batch.commit();
      }else await firebase.addDoc(reports,payload);
    }
    else if(record.targetType==='privateMessage'&&media==='audio'){
      const report=firebase.doc(col('reports'));
      const batch=firebase.writeBatch(db);
      batch.set(report,{...record,...fields,createdAt:now()});
      batch.set(ref('members',me(),'audioReportStatuses',report.id),{status:'received',updatedAt:firebase.serverTimestamp()});
      await batch.commit();
    }else await firebase.addDoc(col('reports'),{...record,...fields,createdAt:now()});
    if(state.modal==='report'&&state.reportTarget===target)closeModal();
    showToast('Denúncia registrada para análise.');
  });return;
  default:return;
 }
});
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();quickInstallEvent=event;if(!state.boot&&!state.busy)render();
});
window.addEventListener('appinstalled',()=>{
 quickInstalled=true;quickInstallEvent=null;quickInstallHelp=false;if(!state.boot&&!state.busy)render();
});
if ('serviceWorker' in navigator) {window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Service Worker:',error)));}
init();
