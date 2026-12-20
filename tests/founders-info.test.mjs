import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function context(){
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Founders information gated to signed-in profile; no fake badge or enrollment',()=>{
 const run=context();assert.equal(run('renderFoundersHome()'),'');
 run("state.user={uid:'fixture'};state.profile={name:'Fixture'}");
 assert.match(run('renderFoundersHome()'),/Conhecer o programa/);
 const modal=run('renderFoundersInfo()');assert.match(modal,/até 50/);assert.match(modal,/Não há inscrição automática/);assert.match(modal,/data-action="send-feedback"/);
 assert.doesNotMatch(modal,/data-action="(?:grant|join|accept)-founder/);
});
test('Founders navigation uses existing modal and voluntary feedback action',async()=>{
 const run=context();run("state.user={uid:'fixture'};state.profile={name:'Fixture'};state.tab='home';openModal=name=>{state.modal=name;}");
 await run("onAction({dataset:{action:'founders-info'}})");assert.equal(run('state.modal'),'founders-info');
 await run("onAction({dataset:{action:'send-feedback'}})");assert.equal(run('state.modal'),'product-feedback');
});
