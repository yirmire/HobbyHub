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
function fixture(run){
 run(`state.user={uid:'viewer'};state.profile={name:'Fixture',hobbies:['Arte']};state.tab='home';state.groupsLoaded=true;state.homeBlocksLoaded=true;state.eventsLoaded=true;state.groupNewsReadsLoaded=true;state.blockedIds=['blocked'];state.mutedCommunityIds=new Set(['muted']);
 state.groups=[{id:'own',name:'Clube <arte>',members:['viewer'],createdBy:'host'},{id:'muted',name:'Silenciado',members:['viewer']},{id:'blocked',name:'Bloqueado',members:['viewer'],createdBy:'blocked'},{id:'outside',name:'Outro',members:['other']}];
 const nextDay=localDateKey(new Date(Date.now()+86400000));const farDay=localDateKey(new Date(Date.now()+9*86400000));
 state.events=[{id:'yes',title:'Oficina <arte>',groupId:'own',createdBy:'host',date:nextDay,time:'12:00'},{id:'muted',groupId:'muted',date:nextDay,time:'12:00'},{id:'blockedGroup',groupId:'blocked',date:nextDay,time:'12:00'},{id:'blockedAuthor',groupId:'own',createdBy:'blocked',date:nextDay,time:'12:00'},{id:'outside',groupId:'outside',date:nextDay,time:'12:00'},{id:'cancelled',groupId:'own',date:nextDay,time:'12:00',cancelled:true},{id:'far',groupId:'own',date:farDay,time:'12:00'}];
 const t=Date.now();state.groupNewsReads.set('own',t-10000);
 state.posts=[{id:'new',groupId:'own',userId:'host',createdAt:t-1000},{id:'seen',groupId:'own',userId:'host',createdAt:t-20000},{id:'blocked',groupId:'own',userId:'blocked',createdAt:t-1000},{id:'muted',groupId:'muted',userId:'host',createdAt:t-1000},{id:'outside',groupId:'outside',userId:'host',createdAt:t-1000},{id:'self',groupId:'own',userId:'viewer',createdAt:t-1000}];`);
}
test('Weekly summary uses session data, respects blocks and muted groups and does not mark reads',()=>{
 const run=context();assert.equal(run('weeklyDigest()'),null);fixture(run);
 assert.equal(run('weeklyDigest().events.map(x=>x.event.id).join(",")'),'yes');
 assert.equal(run('weeklyDigest().news'),1);
 assert.equal(run('weeklyCommunityActivity().event.id'),'yes');
 const html=run('renderWeeklyDigest()');assert.match(html,/Oficina &lt;arte&gt;/);assert.match(html,/1 publicação recente não vista/);assert.doesNotMatch(html,/Silenciado|Bloqueado/);
 assert.equal(run('weeklyDigest().news'),1);
 run('state.homeBlocksLoaded=false');assert.equal(run('weeklyDigest().events'),null);assert.equal(run('weeklyDigest().news'),null);
 run("state.tab='profile'");assert.equal(run('renderWeeklyDigest()'),'');
});
test('Weekly shortcuts revalidate event and preserve feed draft',async()=>{
 const run=context();fixture(run);run("render=()=>{};openEventDetail=id=>{state.selectedEvent=id};");
 await run("onAction({dataset:{action:'weekly-digest'}})");assert.equal(run('state.modal'),'weekly-digest');
 await run("onAction({dataset:{action:'weekly-open-event',id:'muted'}})");assert.equal(run('state.selectedEvent')??null,null);
 await run("onAction({dataset:{action:'weekly-open-event',id:'yes'}})");assert.equal(run('state.selectedEvent'),'yes');
 run("state.selectedEvent=null;state.blockedIds.push('host')");
 await run("onAction({dataset:{action:'weekly-open-event',id:'yes'}})");assert.equal(run('state.selectedEvent'),null);
 run("localStorage.setItem(postDraftKey(),JSON.stringify({content:'Rascunho semanal',hobby:'Arte',format:'text',updatedAt:Date.now()}))");
 await run("onAction({dataset:{action:'weekly-challenge'}})");assert.equal(run('state.modal'),'compose');assert.equal(run('postComposer.dailyPrompt'),run('weeklyChallengePrompt()'));assert.equal(run('state.pendingPostDraft'),run('postDraftKey()'));
});
