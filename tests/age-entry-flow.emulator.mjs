import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {accountFromSelfLookup,createLiveEnrollmentStore,createLiveEnrollmentService,liveEnrollmentHandler} from '../functions/age-enrollment-live.mjs';
import {createEnrollmentVerificationGate,createEnrollmentRequestGate,combineVerificationEligibility} from '../functions/age-enrollment-bridge.mjs';
import {createLiveAgeStore,createLiveAgeService,kaiAgeLiveHandler} from '../functions/kai-age-live.mjs';
import {createAgeGrantSynchronizer} from '../functions/age-access-sync.mjs';
import {prepareGraceMarker} from '../scripts/age-transition-grace.mjs';

// This test may use the production modules, but cannot connect to a real
// Firebase project, send email, or call Kai. All credentials are fictitious.
const {FIRESTORE_EMULATOR_HOST:storeHost,FIREBASE_AUTH_EMULATOR_HOST:authHost,GCLOUD_PROJECT:projectId}=process.env;
assert.match(storeHost||'',/^127\.0\.0\.1:\d+$/);
assert.match(authHost||'',/^127\.0\.0\.1:\d+$/);
assert.match(projectId||'',/^demo-/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId,credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'age-entry-flow');
// The installed emulator cannot reliably load rules/transactions in multiple
// named databases. Those two private stores are deterministic fixtures; real
// Firebase Auth and the social Firestore (including rules and transactions)
// still run locally. Production isolation is checked separately.
const auth=getAuth(app);
const root='artifacts/hubbyhub-98c71';
const authBase='http://'+authHost+'/identitytoolkit.googleapis.com/v1/';
const emulatorAuth='http://'+authHost+'/emulator/v1/projects/'+projectId;
const docBase='http://'+storeHost+'/v1/projects/'+projectId+'/databases/';
const localCheck='emulator-app-check-fixture'; // accepted solely in this local adapter
const enrollmentUrl='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeEnrollment';
const liveUrl='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeLive';
const sourceRules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
assert.match(sourceRules,/return false; \/\/ AGE_TRANSITION_SWITCH/);
const activeRules=sourceRules.replace(/return false; \/\/ AGE_TRANSITION_SWITCH/,'return true; // AGE_TRANSITION_SWITCH');
const request=(method,token,body)=>({method,headers:{'Content-Type':'application/json',connection:'close',...(token?{Authorization:'Bearer '+token}:{})},
  ...(body?{body:JSON.stringify(body)}:{})});
// Local-only REST adapter for genuine social Firestore transactions.
// Loopback REST avoids credential discovery.
function timestamp(text){
  const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(text||'');
  assert.ok(match,'Local transaction read time missing');
  return {seconds:Math.floor(Date.parse(match[1]+'Z')/1000),nanoseconds:Number((match[2]||'').padEnd(9,'0'))};
}
function localStore(databaseId){
  const base=docBase+databaseId+'/documents';
  const name=path=>'projects/'+projectId+'/databases/'+databaseId+'/documents/'+path;
  async function admin(method,body){
    const response=await fetch(base+':'+method,{...request('POST','owner',body),signal:AbortSignal.timeout(90000)});
    if(!response.ok)throw Error('Local Firestore '+method+' returned '+response.status);
    return response.text();
  }
  async function snapshot(path,transaction){
    const raw=await admin('batchGet',{documents:[name(path)],...(transaction?{transaction}:{})});
    let parsed;
    try{parsed=JSON.parse(raw);}catch{parsed=raw.trim().split(/\r?\n/).map(line=>JSON.parse(line));}
    const record=Array.isArray(parsed)?parsed.find(row=>row.found||row.missing):parsed;
    assert.ok(record&&(record.found||record.missing),'Local Firestore snapshot missing');
    return {exists:Boolean(record.found),data:()=>record.found?unpack(record.found.fields):undefined,readTime:timestamp(record.readTime)};
  }
  const write=(path,data,create=false)=>({update:{name:name(path),fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]))},
    ...(create?{currentDocument:{exists:false}}:{})});
  const ref=path=>({path,collection:key=>({doc:id=>ref(path+'/'+key+'/'+id)}),
    get:()=>snapshot(path),set:async data=>{
      const response=await fetch(base+'/'+path,{...request('PATCH','owner',{fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]))}),signal:AbortSignal.timeout(90000)});
      assert.equal(response.status,200,'Local fixture write');
    }});
  return {databaseId,doc:path=>ref(path),collection:key=>({doc:id=>ref(key+'/'+id)}),
    async runTransaction(fn,options={}){
      const {transaction}=JSON.parse(await admin('beginTransaction',{options:options.readOnly?{readOnly:{}}:{readWrite:{}}}));
      assert.ok(transaction);
      const writes=[];
      try{
        const output=await fn({get:doc=>snapshot(doc.path,transaction),create:(doc,data)=>writes.push(write(doc.path,data,true)),set:(doc,data)=>writes.push(write(doc.path,data))});
        if(writes.length)await admin('commit',{transaction,writes});
        else await admin('rollback',{transaction});
        return output;
      }catch(error){await admin('rollback',{transaction}).catch(()=>{});throw error;}
    }};
}
function privateFixtureStore(databaseId){
  const rows=new Map();let sequence=0;
  const snapshot=path=>({exists:rows.has(path),data:()=>structuredClone(rows.get(path)),
    readTime:{seconds:Math.floor(Date.now()/1000),nanoseconds:++sequence}});
  const ref=path=>({path,collection:key=>({doc:id=>ref(path+'/'+key+'/'+id)}),get:async()=>snapshot(path),
    set:async data=>{rows.set(path,structuredClone(data));}});
  let previous=Promise.resolve();
  return {databaseId,doc:path=>ref(path),collection:key=>({doc:id=>ref(key+'/'+id)}),runTransaction(fn){
    const task=previous.then(async()=>{
      const writes=new Map();
      const result=await fn({get:async doc=>snapshot(doc.path),
        create:(doc,value)=>{assert.ok(!rows.has(doc.path)&&!writes.has(doc.path));writes.set(doc.path,structuredClone(value));},
        set:(doc,value)=>writes.set(doc.path,structuredClone(value))});
      for(const [path,value] of writes)rows.set(path,value);
      return result;
    });
    previous=task.catch(()=>{});return task;
  }};
}
const social=localStore('(default)'),enrollment=privateFixtureStore('hobbyhub-age-enrollment'),live=privateFixtureStore('hobbyhub-age-live');
async function authApi(path,body){
  const res=await fetch(authBase+path+'?key=demo',{...request('POST',null,body),signal:AbortSignal.timeout(90000)});
  assert.equal(res.status,200,'Auth emulator: '+path);
  return res.json();
}
async function rawDoc(path,token,database='(default)',method='GET',body){
  return fetch(docBase+database+'/documents/'+path,{...request(method,token,body),signal:AbortSignal.timeout(90000)});
}
async function assertDoc(path,token,expected,database='(default)'){
  const res=await rawDoc(path,token,database);assert.equal(res.status,expected,'Firestore access: '+path.split('/').slice(0,-1).join('/'));
  return res;
}
async function loadRules(rules){
  const res=await fetch('http://'+storeHost+'/emulator/v1/projects/'+projectId+':securityRules',
    request('PUT',null,{rules:{files:[{content:rules}]}}));
  assert.equal(res.status,200,'Local rules publication');
}
async function selfRecord(token){
  const {users}=await authApi('accounts:lookup',{idToken:token});
  assert.equal(users.length,1);return users[0];
}
async function signIn(credentials){
  return authApi('accounts:signInWithPassword',{...credentials,returnSecureToken:true});
}
async function verifiedEmail(credentials,token){
  await authApi('accounts:sendOobCode',{requestType:'VERIFY_EMAIL',idToken:token});
  const response=await fetch(emulatorAuth+'/oobCodes');
  assert.equal(response.status,200);
  const {oobCodes}=await response.json();
  const code=oobCodes.find(c=>c.email===credentials.email&&c.requestType==='VERIFY_EMAIL');
  assert.ok(code,'Local email verification code created');
  await authApi('accounts:update',{oobCode:code.oobCode});
  const result=await signIn(credentials);
  assert.equal((await auth.verifyIdToken(result.idToken)).email_verified,true);
  return result;
}
const credentials=()=>({email:randomUUID()+'@example.test',password:randomUUID()});
const asUser=async result=>{
  const decoded=await auth.verifyIdToken(result.idToken);
  return {uid:decoded.uid,emailVerified:decoded.email_verified===true,email:result.email,getIdToken:async()=>result.idToken};
};
async function activeAccount(uid,token){
  const res=await rawDoc(root+'/accountClosureRequests/'+uid,token);
  return res.status===200||res.status===404;
}
async function enrollmentIdentity(token,check){
  if(check!==localCheck)return null;
  const decoded=await auth.verifyIdToken(token).catch(()=>null);
  if(!decoded)return null;
  const account=accountFromSelfLookup(decoded,await selfRecord(token));
  return account&&await activeAccount(account.uid,token)?{...account,active:true}:null;
}
const enrollmentService=createLiveEnrollmentService({store:createLiveEnrollmentStore(enrollment,'hubbyhub-98c71'),enabled:()=>true});
const enrollmentHandler=liveEnrollmentHandler({enabled:()=>true,verify:enrollmentIdentity,serviceFor:()=>enrollmentService});
const automatic=createEnrollmentVerificationGate(enrollment,{enabled:()=>true});
const requestGate=createEnrollmentRequestGate(()=>false,automatic,activeAccount);
const sync=createAgeGrantSynchronizer(live,social,{permitted:combineVerificationEligibility(()=>false,automatic)});

// Simulated responses from the provider, deliberately not a real k-ID SDK,
// secret, network request or age verification of a real person.
const minorSession=randomUUID(),adultSession=randomUUID(),challengeId=randomUUID();
let challenge={status:'PENDING'},adultStatus='ACTIVE',providerCalls=0;
const provider={mode:'live',
  claim:async token=>{providerCalls++;
    if(token==='simulated-minor')return {type:'session',status:'PASS',sessionId:minorSession};
    if(token==='simulated-challenge')return {type:'challenge',status:'PENDING',challengeId};
    return null;
  },
  challenge:async id=>{providerCalls++;assert.equal(id,challengeId);return challenge;},
  session:async id=>{providerCalls++;
    if(id===minorSession)return {sessionId:id,status:'ACTIVE',jurisdiction:'BR',ageStatus:'DIGITAL_YOUTH',ageVerification:{verifiedAge:17}};
    assert.equal(id,adultSession);return {sessionId:id,status:adultStatus,jurisdiction:'BR',ageStatus:'LEGAL_ADULT',ageVerification:{verifiedAge:35}};
  }
};
const ageService=createLiveAgeService(provider,createLiveAgeStore(live,'hubbyhub-98c71'));
const ageHandler=kaiAgeLiveHandler({verify:token=>auth.verifyIdToken(token).catch(()=>null),permitted:requestGate,serviceFor:()=>ageService});
async function invoke(handler,token,body,check=localCheck){
  const req={method:'POST',body,get:key=>key.toLowerCase()==='authorization'?(token?'Bearer '+token:undefined):key.toLowerCase()==='x-firebase-appcheck'?check:undefined};
  const res={code:0,body:null,set(){return this;},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
  await handler(req,res);return res;
}
function encode(value){
  if(typeof value==='string')return {stringValue:value};
  if(typeof value==='boolean')return {booleanValue:value};
  if(Number.isSafeInteger(value))return {integerValue:String(value)};
  if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
  if(value&&typeof value==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
  if(value===null)return {nullValue:null};
  throw Error('Unexpected fixture field type');
}
function decode(value){
  if(Object.hasOwn(value,'stringValue'))return value.stringValue;
  if(Object.hasOwn(value,'booleanValue'))return value.booleanValue;
  if(Object.hasOwn(value,'integerValue'))return Number(value.integerValue);
  if(Object.hasOwn(value,'arrayValue'))return (value.arrayValue.values||[]).map(decode);
  if(Object.hasOwn(value,'mapValue'))return unpack(value.mapValue.fields);
  return null;
}
const unpack=fields=>Object.fromEntries(Object.entries(fields||{}).map(([k,v])=>[k,decode(v)]));
let currentUser=null,profileCommits=0,uiFetches=0;
const uiHandlers={},context=vm.createContext({
  console,Date,URL,URLSearchParams,TextEncoder,Blob,AbortSignal,setTimeout,clearTimeout,setInterval,clearInterval,navigator:{},
  localStorage:{getItem:()=>null,setItem:()=>{}},
  window:{addEventListener(){},scrollTo(){},scrollY:0,location:new URL('https://www.hobbyhub.app.br/')},
  document:{addEventListener:(event,handler)=>{uiHandlers[event]=handler;},getElementById:()=>null},
  // All frontend HTTP in the VM dispatches in-process; it cannot reach the
  // real URLs from app.js. The adapters below use loopback only.
  fetch:async(url,options)=>{
    uiFetches++;assert.ok([enrollmentUrl,liveUrl].includes(url),'Unexpected frontend network request');
    const token=options.headers.Authorization?.replace(/^Bearer /,''),check=options.headers['X-Firebase-AppCheck'];
    assert.equal(check,localCheck);
    const result=await invoke(url===enrollmentUrl?enrollmentHandler:ageHandler,token,JSON.parse(options.body),check);
    return {ok:result.code>=200&&result.code<300,status:result.code,json:async()=>result.body};
  }
});
const uiSource=readFileSync(new URL('../app.js',import.meta.url),'utf8');
assert.ok(uiSource.includes('const ageTransitionClientEnabled=false; // AGE_TRANSITION_CLIENT_SWITCH'));
vm.runInContext(uiSource.replace('const ageTransitionClientEnabled=false; // AGE_TRANSITION_CLIENT_SWITCH',
  'const ageTransitionClientEnabled=true; // emulator only').replace(/\binit\(\);\s*$/,''),context,{filename:'app.js',timeout:15000});
const run=code=>vm.runInContext(code,context);
async function clientGet(path){
  const res=await rawDoc(path,await currentUser.getIdToken());
  if(res.status===404)return {exists:()=>false,data:()=>undefined};
  if(res.status!==200)throw Object.assign(Error('Local Firestore denied'),{code:res.status===403?'permission-denied':'unavailable'});
  const value=unpack((await res.json()).fields);
  return {exists:()=>true,data:()=>value};
}
function clientBatch(){
  const operations=[];
  return {set:(path,data)=>operations.push({update:{name:'projects/'+projectId+'/databases/(default)/documents/'+path,
    fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]))}}),
    commit:async()=>{
      const res=await fetch(docBase+'(default)/documents:commit',request('POST',await currentUser.getIdToken(),{writes:operations}));
      if(res.status!==200)throw Object.assign(Error('Local profile write refused'),{code:'permission-denied'});
      profileCommits++;
    }};
}
const firebaseAdapter={
  doc:(_db,...segments)=>segments.join('/'),
  getDoc:clientGet,getDocFromServer:clientGet,writeBatch:clientBatch,
  createUserWithEmailAndPassword:async(_auth,email,password)=>{
    const result=await authApi('accounts:signUp',{email,password,returnSecureToken:true});
    currentUser=await asUser(result);context.currentUser=currentUser;run('auth.currentUser=currentUser;state.user=currentUser');
    return {user:currentUser};
  },
  signInWithEmailAndPassword:async(_auth,email,password)=>{
    currentUser=await asUser(await signIn({email,password}));context.currentUser=currentUser;run('auth.currentUser=currentUser;state.user=currentUser');
    return {user:currentUser};
  },
  sendEmailVerification:async user=>authApi('accounts:sendOobCode',{requestType:'VERIFY_EMAIL',idToken:await user.getIdToken()})
};
context.firebaseAdapter=firebaseAdapter;context.localCheck=localCheck;
run('firebase=firebaseAdapter;auth={currentUser:null};requestAppCheckToken=async()=>localCheck;render=()=>{};showToast=()=>{};openMemberSession=(user,profile)=>{state.profile=profile;state.ageProfileSetup=null;};');
async function submit(form,fields){
  context.FormData=function(){return Object.entries(fields);};
  await uiHandlers.submit({target:{id:form},preventDefault(){}});
}
async function prepareUI(){
  const entry=await run('resolveAgeEntryBeforeProfile(auth.currentUser)');
  context.entry=entry;
  run('state.ageEntryRequired=entry.required;state.ageTransitionStatus=entry.transition;state.ageEntryState=entry.blocked||null;');
  return entry;
}
try{
  console.log('Preparando contas e cronograma fictícios no emulador.');
  const oldCredentials=credentials();
  const old=await authApi('accounts:signUp',{...oldCredentials,returnSecureToken:true});
  const oldVerified=await verifiedEmail(oldCredentials,old.idToken);
  const oldRecord=await selfRecord(oldVerified.idToken);
  const cutoff=Math.max(Date.now(),Number(oldRecord.createdAt)+1);
  const day=86400000;
  const plan={environment:'transition-enrollment-live',mode:'scheduled',planId:'full-flow-fixture',
    noticeAt:Number(oldRecord.createdAt)-1000,newAccountAt:cutoff,existingDeadline:cutoff+day};
  await enrollment.doc(root+'/ageEnrollmentConfig/rollout').set(plan);
  await social.doc(root+'/ageTransitionConfig/rollout').set(plan);
  await social.doc(root+'/ageAccessConfig/rollout').set({mode:'pilot',pilotUids:[]});
  const marker=prepareGraceMarker(plan,old.localId,oldRecord,Date.now());
  assert.ok(marker);await social.doc(root+'/ageTransitionGrace/'+old.localId).set(marker);
  await social.doc(root+'/public/data/posts/fixture-post').set({userId:old.localId,text:'Publicação fictícia'});
  await loadRules(activeRules);
  console.log('Regras de transição carregadas exclusivamente no ambiente demo.');
  // Make sure the cutoff is reached before the fixture signup.
  await new Promise(resolve=>setTimeout(resolve,Math.max(10,cutoff-Date.now()+10)));
  const newCredentials=credentials();
  run("state.authMode='register'");
  assert.doesNotMatch(run('renderAuth()'),/register-name|register-location/);
  await submit('auth-form',newCredentials);
  assert.ok(currentUser&&!currentUser.emailVerified);
  const uid=currentUser.uid,profilePath=root+'/public/data/members/'+uid,grantPath=root+'/ageAccessGrants/'+uid;
  const entryPath=root+'/ageEnrollments/'+uid,feed=root+'/public/data/posts/fixture-post';
  let token=await currentUser.getIdToken();
  let step=await prepareUI();
  assert.equal(step.blocked,'email');
  assert.match(run('renderAgeEntry()'),/Enviar link de confirmação de e-mail/);
  assert.equal((await enrollment.doc(entryPath).get()).exists,false);
  assert.equal((await social.doc(profilePath).get()).exists,false);
  await assertDoc(feed,token,403);
  console.log('1/7 Cadastro fictício e e-mail pendente: perfil e acesso social bloqueados.');

  // The real local verification code was issued by the signup handler.
  const oobResponse=await fetch(emulatorAuth+'/oobCodes');assert.equal(oobResponse.status,200);
  const oob=(await oobResponse.json()).oobCodes.find(c=>c.email===newCredentials.email&&c.requestType==='VERIFY_EMAIL');
  assert.ok(oob);
  await authApi('accounts:update',{oobCode:oob.oobCode});
  currentUser=await asUser(await signIn(newCredentials));context.currentUser=currentUser;run('auth.currentUser=currentUser;state.user=currentUser');
  token=await currentUser.getIdToken();assert.equal(currentUser.emailVerified,true);
  step=await prepareUI();assert.equal(step.required,true);assert.equal(step.blocked,null);assert.equal(step.transition.enrolled,true);
  assert.equal((await enrollment.doc(entryPath).get()).data().state,'awaiting-age');
  assert.equal((await social.doc(grantPath).get()).exists,false);
  await assertDoc(feed,token,403);
  assert.equal((await invoke(enrollmentHandler,token,{action:'ensure',uid:'other'})).code,400);
  assert.equal((await invoke(enrollmentHandler,token,{action:'ensure'},'invalid')).code,403);
  console.log('2/7 E-mail confirmado no emulador; inscrição pendente criada sem liberar acesso.');

  assert.equal(await run('confirmRequiredAgeEntry(auth.currentUser,true)'),'not_started');
  const minor=await invoke(ageHandler,token,{action:'claim',claimToken:'simulated-minor'});
  assert.equal(minor.body.state,'not_confirmed');assert.equal(await sync(uid),'revoked');
  await assertDoc(feed,token,403);
  const pending=await invoke(ageHandler,token,{action:'claim',claimToken:'simulated-challenge'});
  assert.equal(pending.body.state,'pending');
  assert.equal(await run('confirmRequiredAgeEntry(auth.currentUser,true)'),'pending');
  await assertDoc(feed,token,403);
  console.log('3/7 Resultado simulado insuficiente e desafio pendente: acesso continua bloqueado.');

  challenge={status:'PASS',sessionId:adultSession};
  const verified=await invoke(ageHandler,token,{action:'status'});
  assert.deepEqual(verified.body,{state:'verified_adult_live'});
  await assertDoc(feed,token,403); // provider finished, but mirror not yet synchronized
  assert.equal(await sync(uid),'mirrored');
  const mirror=(await social.doc(grantPath).get()).data();
  assert.deepEqual(Object.keys(mirror).sort(),['ageBand','checkedAt','issuer','validUntil']);
  await assertDoc(feed,token,200);
  assert.equal(await run('confirmRequiredAgeEntry(auth.currentUser,true)'),'verified_adult_live');
  assert.equal(await sync(uid),'mirrored');
  console.log('4/7 Confirmação adulta simulada só permite acesso após sincronização real no Firestore local.');

  run("state.ageEntryState='verified_adult_live'");
  assert.equal(await run('ensureMember(auth.currentUser,{deferMissing:true})'),null);
  assert.equal((await social.doc(profilePath).get()).exists,false);
  run('state.ageProfileSetup={uid:auth.currentUser.uid}');
  assert.match(run('renderAgeProfileSetup()'),/Concluir perfil/);
  await submit('age-profile-form',{name:'Pessoa fictícia',location:'Recife'});
  assert.equal(profileCommits,1);
  const profile=(await social.doc(profilePath).get()).data();
  assert.equal(profile.name,'Pessoa fictícia');assert.equal(profile.location,'Brasil');
  assert.equal((await social.doc(root+'/adolescentProtection/'+uid+'/preferences/city').get()).data().location,'Recife');
  await assertDoc(profilePath,token,200);
  console.log('5/7 Perfil concluído pelo próprio usuário; cidade permanece privada.');

  const before=(await enrollment.doc(entryPath).get()).data();
  run("state.authMode='login';state.user=null;state.profile=null;auth.currentUser=null");
  await submit('auth-form',newCredentials);
  assert.equal(currentUser.uid,uid);token=await currentUser.getIdToken();
  step=await prepareUI();assert.equal(step.transition.enrolled,true);
  assert.deepEqual((await enrollment.doc(entryPath).get()).data(),before);
  assert.equal(await run('confirmRequiredAgeEntry(auth.currentUser,true)'),'verified_adult_live');
  assert.equal(await sync(uid),'mirrored');
  const existingProfile=await run('ensureMember(auth.currentUser,{deferMissing:true})');
  assert.equal(existingProfile.name,profile.name);assert.equal(profileCommits,1);
  // The pre-cutoff member is exempt during grace; voluntary entry is opt-in.
  const oldEnsure=await invoke(enrollmentHandler,oldVerified.idToken,{action:'ensure'});
  assert.equal(oldEnsure.body.state,'grace');assert.equal(oldEnsure.body.enrolled,false);
  await assertDoc(feed,oldVerified.idToken,200);
  const oldVoluntary=await invoke(enrollmentHandler,oldVerified.idToken,{action:'voluntary'});
  assert.equal(oldVoluntary.body.enrolled,true);assert.equal(oldVoluntary.body.required,false);
  await assertDoc(feed,oldVerified.idToken,200);
  console.log('6/7 Novo login preserva perfil e inscrição; membro anterior mantém a janela de adaptação.');

  adultStatus='REVOKED';
  assert.equal(await run('confirmRequiredAgeEntry(auth.currentUser,true)'),'not_confirmed');
  assert.equal(await sync(uid),'revoked');
  await assertDoc(feed,token,403);await assertDoc(profilePath,token,403);
  await assertDoc(root+'/accountClosureRequests/'+uid,token,404); // rights remain open
  assert.deepEqual((await social.doc(grantPath).get()).data(),{state:'revoked'});
  await enrollment.doc(root+'/ageEnrollmentConfig/rollout').set({environment:'transition-enrollment-live',mode:'off'});
  await social.doc(root+'/ageTransitionConfig/rollout').set({environment:'transition-enrollment-live',mode:'off'});
  await loadRules(sourceRules);
  await assertDoc(feed,token,200); // rollback restores current mode in the demo
  assert.ok(providerCalls>0&&uiFetches>0);
  console.log('7/7 Revogação retira acesso; suporte permanece acessível e reversão preserva dados.');
  console.log('PASS: complete integrated age-entry flow with demo Auth/social Firestore and private/provider fixtures; no production calls.');
}finally{
  await loadRules(sourceRules).catch(()=>{});
  await deleteApp(app);
}
