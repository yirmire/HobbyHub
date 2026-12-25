import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});const run=code=>vm.runInContext(code,ctx);
 run("render=()=>{};state.tab='profile';state.user={uid:'fixture',emailVerified:true};state.profile={name:'Fixture',location:'Brasil'};state.ageEntryRequired=false;state.ageProfileSetup=false;");
 return run;
}
test('Privacy center is own-profile only, distinguishes missing block data and makes no automated export promise',async()=>{
 const run=context();
 assert.match(run('renderPrivacyCenterEntry()'),/Abrir central de privacidade/);
 assert.equal(run('renderPrivacyCenter()'),'');
 await run("onAction({dataset:{action:'privacy-center-open'}})");
 let html=run('renderPrivacyCenter()');
 assert.match(html,/Lista de bloqueios ainda não confirmada/);assert.match(html,/não há exportação automática/);assert.match(html,/mailto:hobbyhubsuporte@gmail.com/);
 assert.match(html,/não exclui imediatamente/);assert.doesNotMatch(html,/Gerenciar pedidos de contato/);
 run("state.homeBlocksLoaded=true;state.blockedIds=['other'];contactPilot.enabled=true");
 html=run('renderPrivacyCenter()');assert.match(html,/1 pessoa bloqueada/);assert.match(html,/Gerenciar pedidos de contato/);assert.doesNotMatch(html,/data-id="other"/);
 run("state.tab='home'");assert.equal(run('renderPrivacyCenter()'),'');assert.equal(run('renderPrivacyCenterEntry()'),'');
 run("state.tab='profile';state.ageEntryRequired=true;state.modal=null");
 await run("onAction({dataset:{action:'privacy-center-open'}})");assert.equal(run('state.modal'),null);
 run("state.ageEntryRequired=false;state.user=null");assert.equal(run('renderPrivacyCenterEntry()'),'');
});
test('Only explicit valid actions open existing settings or closure status; no implicit writes',async()=>{
 const run=context();
 run("let closures=0;loadClosureView=async()=>{closures++;state.modal='account-closure'};");
 await run("onAction({dataset:{action:'privacy-center-go',value:'closure'}})");assert.equal(run('closures'),0);
 await run("onAction({dataset:{action:'privacy-center-open'}})");
 await run("onAction({dataset:{action:'privacy-center-go',value:'contacts'}})");assert.equal(run('state.modal'),'privacy-center');
 await run("onAction({dataset:{action:'privacy-center-go',value:'submit-account-closure'}})");assert.equal(run('closures'),0);
 await run("onAction({dataset:{action:'privacy-center-go',value:'notices'}})");assert.equal(run('state.modal'),'notification-settings');
 run("state.modal='privacy-center'");
 await run("onAction({dataset:{action:'privacy-center-go',value:'closure'}})");assert.equal(run('closures'),1);assert.equal(run('state.modal'),'account-closure');
});
test('Profile city lookup is explicit and ignores stale response after account change',async()=>{
 const run=context();
 run("let resolveCity;let reads=0;firebase={doc:()=>null,getDoc:()=>{reads++;return new Promise(resolve=>{resolveCity=resolve;})}};attempt=async fn=>fn();");
 await run("onAction({dataset:{action:'privacy-center-open'}})");assert.equal(run('reads'),0);
 const pending=run("onAction({dataset:{action:'privacy-center-go',value:'profile'}})");
 run("state.user={uid:'other'};state.modal=null;resolveCity({data:()=>({location:'Fixture private city'})})");
 await pending;assert.equal(run('state.modal'),null);assert.notEqual(run('state.editProfileCity'),'Fixture private city');
});
