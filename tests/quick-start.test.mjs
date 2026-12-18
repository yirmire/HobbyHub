import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function context(){
 const values=new Map(),handlers={};
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{serviceWorker:{}},Notification:{permission:'default'},localStorage:{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},window:{location:new URL('https://www.hobbyhub.app.br/'),addEventListener:(event,fn)=>handlers[event]=fn,scrollTo:()=>{},scrollY:0},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});
 const run=code=>vm.runInContext(code,ctx);
 run("auth={currentUser:{uid:'fixture'}};state.user=auth.currentUser;state.profile={name:'Fixture'};render=()=>{};showToast=()=>{};supportsMobilePush=()=>true;state.calls=0;registerMobilePushDevice=async()=>{state.calls++;return true;};");
 return {run,ctx,values,handlers};
}
test('no permission request on login; legacy registration or explicit on permits renewal',async()=>{
 const {run,ctx,values}=context();let prompts=0;ctx.Notification.requestPermission=async()=>{prompts++;return 'granted';};
 run("renewMobilePush('fixture')");assert.equal(prompts,0);assert.equal(run('state.calls'),0);
 ctx.Notification.permission='granted';run("renewMobilePush('fixture')");assert.equal(run('state.calls'),0);
 values.set('hobbyhub-push-device:fixture:choice','on');run("renewMobilePush('fixture')");await run('automaticPushRenewal.promise');assert.equal(run('state.calls'),1);assert.equal(prompts,0);
 values.set('hobbyhub-push-device:fixture:choice','off');values.set('hobbyhub-push-device:fixture','device');run("renewMobilePush('fixture')");assert.equal(run('state.calls'),1);
});
test('explicit permission is requested once, saved and not requested again after grant',async()=>{
 const {run,ctx,values}=context();let prompts=0;
 ctx.Notification.requestPermission=async()=>{prompts++;ctx.Notification.permission='granted';return 'granted';};
 await run('enableMobilePush()');assert.equal(prompts,1);assert.equal(values.get('hobbyhub-push-device:fixture:choice'),'on');
 await run('enableMobilePush()');assert.equal(prompts,1);
});
test('later and off are respected; disabled pending is visible and does not renew',async()=>{
 const {run,ctx,values}=context();ctx.Notification.permission='granted';
 await run("onAction({dataset:{action:'quick-later-push'}})");assert.equal(run("pushChoice('fixture')"),'later');assert.doesNotMatch(run('renderQuickStart()'),/Ativar notificações/);
 values.set('hobbyhub-push-device:fixture','device');ctx.navigator.onLine=false;
 await assert.rejects(run("disableMobilePush('fixture')"));
 assert.equal(run("pushDeviceStatus('fixture')"),'disabled-pending');
 run("renewMobilePush('fixture')");assert.equal(run('state.calls'),0);
});
test('native install is user-triggered; manual fallback and installed state work',async()=>{
 const {run,handlers}=context();let requested=0,prevented=0;
 handlers.beforeinstallprompt({preventDefault:()=>prevented++,prompt:async()=>requested++,userChoice:Promise.resolve({outcome:'accepted'})});
 assert.equal(prevented,1);assert.equal(requested,0);assert.match(run('installQuickControls()'),/Instalar HobbyHub/);
 await run('requestQuickInstall()');assert.equal(requested,1);
 await run('requestQuickInstall()');assert.match(run('installQuickControls()'),/Android:/);assert.match(run('installQuickControls()'),/iPhone:/);
 handlers.appinstalled();assert.doesNotMatch(run('installQuickControls()'),/data-action="quick-install"/);
});
test('age entry gate denies registration',async()=>{
 const {run,ctx,values}=context();ctx.Notification.permission='granted';values.set('hobbyhub-push-device:fixture:choice','on');
 run("state.ageEntryRequired=true;state.ageEntryState='pending';renewMobilePush('fixture')");assert.equal(run('state.calls'),0);
 await assert.rejects(run('enableMobilePush()'));
});
test('manifest uses existing PNG icons and standalone display',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
 assert.equal(manifest.display,'standalone');for(const size of [192,512]){const icon=manifest.icons.find(x=>x.sizes===size+'x'+size);assert.ok(icon);const bytes=readFileSync(new URL('../'+icon.src,import.meta.url));assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);}
});

test('offline opt-out retries removal only for same active account after reconnect',async()=>{
 const {run,ctx,values}=context();
 values.set('hobbyhub-push-device:fixture:choice','off');values.set('hobbyhub-push-device:fixture','device');ctx.navigator.onLine=false;
 run("renewMobilePush('fixture')");assert.equal(run('Boolean(pushCleanup)'),false);
 ctx.navigator.onLine=true;run("firebase={doc:()=>null,deleteDoc:async()=>{state.calls++;}};renewMobilePush('fixture')");await run('pushCleanup.promise');
 assert.equal(run('state.calls'),1);assert.equal(run("pushChoice('fixture')"),'off');assert.equal(run("currentPushDevice('fixture')"),'');
});

test('repair waits for the correct activated push worker and rejects wrong scope or script',async()=>{
 const {run}=context();
 assert.equal(await run("waitForPushWorker({scope:'https://www.hobbyhub.app.br/push/',active:{state:'activated',scriptURL:'https://www.hobbyhub.app.br/firebase-messaging-sw.js'}},{attempts:0}).then(r=>r.scope)"),'https://www.hobbyhub.app.br/push/');
 await assert.rejects(run("waitForPushWorker({scope:'https://www.hobbyhub.app.br/',active:{}},{attempts:0})"));
 await assert.rejects(run("waitForPushWorker({scope:'https://www.hobbyhub.app.br/push/',active:{state:'activated',scriptURL:'https://www.hobbyhub.app.br/sw.js'}},{attempts:0})"));
 assert.equal(await run("(async()=>{const registration={scope:'https://www.hobbyhub.app.br/push/',active:null};return (await waitForPushWorker(registration,{attempts:1,delay:async()=>{registration.active={state:'activated',scriptURL:'https://www.hobbyhub.app.br/firebase-messaging-sw.js'};}})).active.state;})()"),'activated');
});
test('failed renewal cannot masquerade as a healthy registered device; repair retains choice',async()=>{
 const {run,ctx,values}=context();ctx.Notification.permission='granted';
 values.set('hobbyhub-push-device:fixture:choice','on');values.set('hobbyhub-push-device:fixture','existing');
 run("registerMobilePushDevice=async()=>{throw Error('private SDK detail');}");
 await assert.rejects(run('startMobilePushRegistration(auth.currentUser)'),/Não foi possível registrar os avisos/);
 assert.equal(run("pushDeviceStatus('fixture')"),'repair');
 assert.doesNotMatch(run('renderQuickDeviceSettings()'),/private SDK detail/);
 run("registerMobilePushDevice=async()=>true");await run("repairMobilePush()");
 assert.equal(run("pushDeviceStatus('fixture')"),'registered');
 values.set('hobbyhub-push-device:fixture:choice','off');
 run("registerMobilePushDevice=async()=>{state.calls++;return true;}");await run('repairMobilePush()');
 assert.equal(run('state.calls'),0);assert.equal(run("pushChoice('fixture')"),'off');
});
