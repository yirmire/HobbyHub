import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const original=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const switchLine='const ageTransitionClientEnabled=false; // AGE_TRANSITION_CLIENT_SWITCH';
function fixture({enabled=false,url='https://www.hobbyhub.app.br/'}={}){
  assert.ok(original.includes(switchLine));
  const source=(enabled?original.replace(switchLine,'const ageTransitionClientEnabled=true; // test only'):original).replace(/\binit\(\);\s*$/,'');
  const handlers={},calls=[],context=vm.createContext({
    console,Date,URL,URLSearchParams,TextEncoder,Blob,AbortSignal,setTimeout,clearTimeout,setInterval,clearInterval,navigator:{},
    localStorage:{getItem:()=>null,setItem:()=>{}},
    window:{addEventListener(){},scrollTo(){},scrollY:0,location:new URL(url)},
    document:{addEventListener:(event,handler)=>{handlers[event]=handler;},getElementById:()=>null},
    calls,serverReply:{state:'off'},ruleMode:'not-required',
    fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body),headers:options.headers});return {ok:true,json:async()=>context.serverReply};}
  });
  vm.runInContext(source,context,{timeout:10000,filename:'app.js'});
  const run=code=>vm.runInContext(code,context);
  run(`const account={uid:'fixture',emailVerified:true,email:'fixture@example.test',getIdToken:async()=>'id-token'};
    state.user=account;auth={currentUser:account};requestAppCheckToken=async()=>'app-check';
    firebase={doc:(_db,...path)=>path.join('/'),getDocFromServer:async()=>{
      if(ruleMode==='required')return {};
      if(ruleMode==='not-required')throw Object.assign(Error('denied'),{code:'permission-denied'});
      throw Object.assign(Error('offline'),{code:'unavailable'});
    }};
    render=()=>{};showToast=(text)=>{globalThis.lastToast=text;};
  `);
  return {context,run,handlers,calls};
}
const plain=value=>JSON.parse(JSON.stringify(value));
const deadline=Date.now()+86400000;
const required={state:'required',cohort:'new',required:true,requiredAt:deadline,enrolled:true};
const grace={state:'grace',cohort:'existing',required:false,requiredAt:deadline,enrolled:false};

test('published client switch is off: query parameters cannot enable enrollment or show a deadline',async()=>{
  const f=fixture({url:'https://www.hobbyhub.app.br/?ageTransition=1'});
  f.context.serverReply=required;
  assert.deepEqual(plain(await f.run('requestAgeEnrollment(account)')),{state:'off'});
  assert.deepEqual(plain(await f.run('resolveAgeEntryBeforeProfile(account)')),{required:false,transition:null,blocked:null});
  f.run('state.ageTransitionStatus='+JSON.stringify(grace));
  assert.equal(f.run('renderAgeTransitionNotice()'),'');
  f.run("state.authMode='register'");
  assert.match(f.run('renderAuth()'),/register-name/);
  assert.equal(f.calls.length,0);
});

test('future entry sends only the action with verified account and App Check; no enrollment means no age gate bypass',async()=>{
  const f=fixture({enabled:true});
  f.context.serverReply=required;f.context.ruleMode='required';
  let entry=plain(await f.run('resolveAgeEntryBeforeProfile(account)'));
  assert.deepEqual(entry,{required:true,transition:required,blocked:null});
  assert.deepEqual(f.calls[0].body,{action:'ensure'});
  assert.match(f.calls[0].url,/hobbyHubAgeEnrollment$/);
  assert.equal(f.calls[0].headers.Authorization,'Bearer id-token');
  assert.equal(f.calls[0].headers['X-Firebase-AppCheck'],'app-check');
  f.context.serverReply={...required,enrolled:false};
  entry=plain(await f.run('resolveAgeEntryBeforeProfile(account)'));
  assert.equal(entry.blocked,'enrollment_pending');
  f.context.serverReply={...required,state:'confirm-email',enrolled:false};
  f.run('account.emailVerified=false');
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).blocked,'email');
  f.run('account.emailVerified=true');
  f.context.serverReply={state:'review'};
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).blocked,'enrollment_review');
  f.context.serverReply={state:'off'};
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).required,true); // existing pilot
  f.context.ruleMode='offline';
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).blocked,'enrollment_unavailable');
  f.context.ruleMode='not-required';f.context.serverReply=required;
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).blocked,'enrollment_unavailable');
  f.context.ruleMode='not-required';f.context.serverReply=grace;
  assert.equal((await f.run('resolveAgeEntryBeforeProfile(account)')).required,false);
});

test('future entry rejects malformed responses, fake proofs and changed authenticated accounts',async()=>{
  const f=fixture({enabled:true});
  for(const response of [{...required,grant:true},{...required,requiredAt:'2027'},{...required,required:false},
    {state:'verified_adult_live'},{state:'off',uid:'fixture'},{...grace,cohort:'new'}]){
    f.context.serverReply=response;
    assert.deepEqual(plain(await f.run('requestAgeEnrollment(account)')),{state:'unavailable'});
  }
  f.context.fetch=async()=>{f.run("auth.currentUser={uid:'other'}");return {ok:true,json:async()=>required};};
  assert.deepEqual(plain(await f.run('requestAgeEnrollment(account)')),{state:'unavailable'});
});

test('transition gate rechecks the rule before accepting the provider fallback',async()=>{
  const f=fixture({enabled:true});
  f.run("checkLiveAgeEntry=async()=> 'unavailable';ageRuleProbe=async()=>true;");
  f.context.ruleMode='not-required';
  assert.equal(await f.run('confirmRequiredAgeEntry(account,true)'),'enrollment_unavailable');
  f.context.ruleMode='required';
  assert.equal(await f.run('confirmRequiredAgeEntry(account,true)'),'verified_adult_live');
});

test('future signup collects email first and does not write a profile until the entry steps are complete',async()=>{
  const f=fixture({enabled:true});
  f.run(`state.authMode='register';account.emailVerified=false;
    firebase.createUserWithEmailAndPassword=async()=>{calls.push('signup');return {user:account};};
    firebase.sendEmailVerification=async()=>calls.push('email-verification');
  `);
  assert.doesNotMatch(f.run('renderAuth()'),/register-name|register-location/);
  assert.match(f.run('renderAuth()'),/Comece pelo e-mail/);
  f.context.FormData=function(){return [['email','fixture@example.test'],['password','fixture-password']];};
  await f.handlers.submit({target:{id:'auth-form'},preventDefault(){}});
  assert.deepEqual(f.calls,['signup','email-verification']);
  assert.equal(f.run('state.pendingSignup'),null);
  f.run(`account.emailVerified=true;state.ageProfileSetup={uid:account.uid};state.ageEntryRequired=true;state.ageEntryState='not_confirmed';
    firebase.getDoc=async()=>({exists:()=>false});
    firebase.writeBatch=()=>({set:(path,data)=>calls.push({path,data}),commit:async()=>calls.push('commit')});
    openMemberSession=(user,profile)=>{state.profile=profile;state.ageProfileSetup=null;};
  `);
  assert.equal(await f.run('ensureMember(account,{deferMissing:true})'),null);
  f.context.FormData=function(){return [['name','Ana'],['location','Recife']];};
  await f.handlers.submit({target:{id:'age-profile-form'},preventDefault(){}});
  assert.deepEqual(f.calls,['signup','email-verification']); // no proof, no profile
  f.run("state.ageEntryState='verified_adult_live';state.ageProfileSetup={uid:'other'}");
  await f.handlers.submit({target:{id:'age-profile-form'},preventDefault(){}});
  assert.deepEqual(f.calls,['signup','email-verification']); // cannot write for another account
  f.run("state.ageProfileSetup={uid:account.uid}");
  assert.match(f.run('renderAgeProfileSetup()'),/Última etapa|ÚLTIMA ETAPA/);
  await f.handlers.submit({target:{id:'age-profile-form'},preventDefault(){}});
  assert.equal(f.calls.filter(c=>c==='commit').length,1);
  assert.equal(f.run('state.profile.name'),'Ana');
  assert.equal(f.run('state.profile.location'),'Brasil'); // city remains private
  assert.equal(f.calls.find(c=>c.path?.includes('preferences/city')).data.location,'Recife');
});

test('adaptation notice shows only a server deadline and voluntary enrollment requires server confirmation before redirect',async()=>{
  const f=fixture({enabled:true});
  f.run('state.ageTransitionStatus='+JSON.stringify(grace));
  assert.match(f.run('renderAgeTransitionNotice()'),/Prazo|prazo/);
  assert.match(f.run('renderAgeTransitionNotice()'),/Brasília/);
  assert.match(f.run('renderAgeTransitionNotice()'),/Iniciar verificação voluntária/);
  f.run('state.ageEntryRequired=true');
  assert.equal(f.run('renderAgeTransitionNotice()'),''); // ongoing pilot requirement wins
  f.run('state.ageEntryRequired=false');
  let target=null;f.context.window.location.assign=url=>{target=url;};
  f.context.serverReply={...grace,enrolled:false};
  await f.run("onAction({dataset:{action:'age-voluntary-enrollment'}})");
  assert.equal(target,null);assert.deepEqual(f.calls[0].body,{action:'voluntary'});
  f.context.serverReply={...grace,enrolled:true};
  await f.run("onAction({dataset:{action:'age-voluntary-enrollment'}})");
  assert.equal(target,'./kai-live.html');
  f.run('state.ageTransitionStatus.requiredAt=Date.now()-1');
  assert.match(f.run('renderAgeTransitionNotice()'),/Atualizar entrada/);
  assert.doesNotMatch(f.run('renderAgeTransitionNotice()'),/data-action="age-voluntary-enrollment"/);
});
