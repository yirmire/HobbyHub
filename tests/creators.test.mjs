import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const store=new Map();
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Studio is private, voluntary and offers three fixed ideas',async()=>{
 const run=context();assert.equal(run('renderCreatorsEntry()'),'');
 run("state.user={uid:'fixture'};state.profile={name:'Fixture',hobbies:['Arte']};state.tab='profile';render=()=>{};");
 assert.match(run('renderCreatorsEntry()'),/Abrir espaço do criador/);
 await run("onAction({dataset:{action:'creators-open'}})");
 assert.equal(run('state.modal'),'creators-studio');
 const html=run('renderModal()');assert.match(html,/não agenda publicações/);assert.match(html,/Ensine algo/);assert.equal(run('creatorIdeas.length'),3);
 run("state.tab='explore'");assert.equal(run('renderCreatorsEntry()'),'');assert.equal(run('renderCreators()'),'');
});
test('Studio rejects forged and stale choices and preserves account-scoped feed draft',async()=>{
 const run=context();run("state.user={uid:'fixture'};state.profile={name:'Fixture'};state.tab='profile';render=()=>{};state.composingGroup=null;");
 await run("onAction({dataset:{action:'creator-compose',value:'tutorial'}})");assert.equal(run('state.modal')??null,null);
 await run("onAction({dataset:{action:'creators-open'}})");
 await run("onAction({dataset:{action:'creator-compose',value:'forged'}})");assert.equal(run('state.modal'),'creators-studio');
 run("localStorage.setItem(postDraftKey(),JSON.stringify({content:'Rascunho anterior',hobby:'Arte',format:'text',updatedAt:Date.now()}))");
 await run("onAction({dataset:{action:'creator-compose',value:'tutorial'}})");
 assert.equal(run('state.modal'),'compose');assert.equal(run('postComposer.dailyPrompt'),run('creatorIdeas[0].prompt'));assert.equal(run('state.pendingPostDraft'),run('postDraftKey()'));assert.equal(run('readPostDraft(postDraftKey()).content'),'Rascunho anterior');
 await run("onAction({dataset:{action:'continue-post-draft'}})");assert.equal(run('state.drafts.get(postDraftKey()).content'),'Rascunho anterior');
 run("openModal('compose','forged')");assert.equal(run('postComposer.dailyPrompt'),'');
});
