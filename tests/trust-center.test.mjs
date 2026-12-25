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
test('Trust Center is restricted to the own profile and explains scope without claiming universal safety',async()=>{
 const run=context();
 assert.match(run('renderTrustCenterEntry()'),/Abrir central de confiança/);
 assert.equal(run('renderTrustCenter()'),'');
 await run("onAction({dataset:{action:'trust-center-open'}})");
 const html=run('renderTrustCenter()');
 assert.match(html,/não prometemos análise imediata/);assert.match(html,/não monitora conversas/);assert.match(html,/áudio e mídia/);assert.match(html,/implantação gradual/);assert.match(html,/Seu e-mail está confirmado/);
 assert.match(html,/href=".\/termos.html"/);assert.match(html,/href=".\/seguranca-etaria.html"/);assert.match(html,/mailto:hobbyhubsuporte@gmail.com/);
 run("state.user.emailVerified=false");assert.match(run('renderTrustCenter()'),/ainda não está confirmado/);
 run("state.tab='home'");assert.equal(run('renderTrustCenter()'),'');assert.equal(run('renderTrustCenterEntry()'),'');
 run("state.tab='profile';state.ageEntryRequired=true;state.modal=null");
 await run("onAction({dataset:{action:'trust-center-open'}})");assert.equal(run('state.modal'),null);
 run("state.ageEntryRequired=false;state.user=null");assert.equal(run('renderTrustCenterEntry()'),'');
});
test('Explicit shortcuts only; opening does not read reports or submit feedback',async()=>{
 const run=context();
 run("let reads=0;firebase={collection:(...p)=>p.join('/'),query:x=>x,orderBy:()=>null,limit:()=>null,getDocsFromServer:async()=>{reads++;return {docs:[]}}};");
 await run("onAction({dataset:{action:'trust-center-go',value:'reports'}})");assert.equal(run('reads'),0);
 await run("onAction({dataset:{action:'trust-center-open'}})");assert.equal(run('reads'),0);
 await run("onAction({dataset:{action:'trust-center-go',value:'submit-account-closure'}})");assert.equal(run('state.modal'),'trust-center');
 await run("onAction({dataset:{action:'trust-center-go',value:'privacy'}})");assert.equal(run('state.modal'),'privacy-center');
 run("state.modal='trust-center'");
 await run("onAction({dataset:{action:'trust-center-go',value:'feedback'}})");assert.equal(run('state.modal'),'product-feedback');assert.equal(run('reads'),0);
 run("state.modal='trust-center'");
 await run("onAction({dataset:{action:'trust-center-go',value:'reports'}})");assert.equal(run('state.modal'),'my-audio-reports');assert.equal(run('reads'),2);
});
