import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function context(){
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('discovery uses matching loaded communities, excludes own and blocked and caps at three',()=>{
 const run=context();run("state.user={uid:'me'};state.profile={hobbies:['Fotografia']};state.groupsLoaded=true;state.homeBlocksLoaded=true;state.blockedIds=['blocked'];state.groups=[{id:'x',name:'Z',hobby:'FOTOGRAFIA',members:[]},{id:'y',name:'A',hobby:'fotografia',members:[]},{id:'z',name:'B',hobby:'fotografia',members:[]},{id:'w',name:'C',hobby:'fotografia',members:[]},{id:'joined',name:'AA',hobby:'fotografia',members:['me']},{id:'hidden',name:'AB',hobby:'fotografia',members:[],createdBy:'blocked'},{id:'other',name:'AC',hobby:'Música',members:[]}]");
 assert.equal(run("homeDiscoverSuggestions().map(g=>g.id).join(',')"),'y,z,w');
 run('state.homeBlocksLoaded=false');assert.equal(run('homeDiscoverSuggestions().length'),0);
});
test('home daily prompt changes at Brasília midnight, not every render',()=>{
 const run=context(),before=Date.parse('2026-12-18T02:59:59Z'),after=before+1000;
 assert.equal(run('dailyConversationPrompt('+before+')'),run('dailyConversationPrompt('+(before-3600000)+')'));
 assert.notEqual(run('dailyConversationPrompt('+before+')'),run('dailyConversationPrompt('+after+')'));
});
test('home section is gated, collapsed by default, escapes names, and uses explicit actions',async()=>{
 const run=context();assert.equal(run('renderHomeDiscovery()'),'');
 run("state.user={uid:'me'};state.profile={hobbies:['Arte']};state.groupsLoaded=true;state.homeBlocksLoaded=true;state.groups=[{id:'x',name:'<img src=x>',hobby:'Arte',members:[]}]");
 run("state.tab='home';render=()=>{}");
 const compact=run('renderHomeDiscovery()');
 assert.match(compact,/aria-expanded="false"/);assert.match(compact,/data-action="weekly-digest"/);
 assert.doesNotMatch(compact,/data-action="daily-compose"|data-action="home-local-events"/);
 await run("onAction({dataset:{action:'home-discovery-toggle'}})");
 let html=run('renderHomeDiscovery()');
 assert.match(html,/aria-expanded="true"/);
 assert.match(html,/data-action="daily-compose"/);assert.match(html,/data-action="home-discover-preview"/);assert.match(html,/data-preview="true"/);
 assert.ok(Buffer.byteLength(compact)<Buffer.byteLength(html),'Compact markup must be smaller than expanded markup');
 console.log('Discovery markup fixture: '+Buffer.byteLength(compact)+' bytes compact / '+Buffer.byteLength(html)+' bytes expanded (not network or latency)');
 assert.doesNotMatch(html,/<img src=x>/);assert.match(html,/&lt;img src=x&gt;/);
 run('state.profile.hobbies=[]');html=run('renderHomeDiscovery()');assert.match(html,/data-action="edit-profile"/);
});
test('home discovery clears stale search and preserves standard navigation',async()=>{
 const run=context();run("state.user={uid:'me'};state.profile={hobbies:[]};state.search='old';state.exploreCommunityHobby='old';setTab=tab=>state.tab=tab;");
 await run("onAction({dataset:{action:'home-discover'}})");
 assert.equal(run('state.tab'),'explore');assert.equal(run('state.exploreView'),'communities');assert.equal(run('state.search'),'');assert.equal(run('state.exploreCommunityHobby'),'');
});

test('Daily opens an explicit prompt without writing or changing the saved draft',async()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={hobbies:['Arte']};state.tab='home';state.composingGroup='old';state.composingIntroduction=true;state.composingRecapId='old';openPostComposer=(prompt)=>{state.testPrompt=prompt;};");
 await run("onAction({dataset:{action:'daily-compose'}})");
 assert.equal(run('state.testPrompt'),run('dailyConversationPrompt()'));
 assert.equal(run('state.composingGroup'),null);
 assert.equal(run('state.composingIntroduction'),false);
 assert.equal(run('state.composingRecapId'),null);
});
test('event discovery opens existing recommended agenda without stale filters',async()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={hobbies:['Arte']};state.tab='home';state.eventSearch='old';state.eventHobby='old';state.eventCommunity='old';state.eventFormat='online';state.eventCityFilter='mine';state.eventAgendaView='week';setTab=tab=>state.tab=tab;");
 await run("onAction({dataset:{action:'home-recommended-events'}})");
 assert.equal(run('state.tab'),'events');assert.equal(run('state.eventFilter'),'recommended');
 assert.equal(run('[state.eventSearch,state.eventHobby,state.eventCommunity,state.eventFormat,state.eventCityFilter].join("")'),'');
 assert.equal(run('state.eventAgendaView'),'list');
});
test('Daily composer context only accepts editorial prompts, not supplied arbitrary text',()=>{
 const run=context();run("render=()=>{};openModal('compose','<script>');");
 assert.equal(run('postComposer.dailyPrompt'),'');
 run("openModal('compose',dailyConversationPrompt());");
 assert.equal(run('postComposer.dailyPrompt'),run('dailyConversationPrompt()'));
 run("openModal('compose');");
 assert.equal(run('postComposer.dailyPrompt'),'');
});

test('Local reads only the current private city on demand, not the public profile',async()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={hobbies:['Arte'],location:'Brasil'};state.tab='home';setTab=tab=>state.tab=tab;showToast=()=>{};state.cityReads=0;state.testCity='';firebase={doc:(db,...parts)=>parts.join('/'),getDoc:async path=>{state.cityReads++;state.cityPath=path;return {data:()=>({location:state.testCity})};}};");
 assert.doesNotMatch(run('renderHomeDiscovery()'),/data-action="home-local-events"/);
 run("render=()=>{}");
 await run("onAction({dataset:{action:'home-discovery-toggle'}})");
 assert.match(run('renderHomeDiscovery()'),/data-action="home-local-events"/);
 assert.equal(run('state.cityReads'),0);
 await run("onAction({dataset:{action:'home-local-events'}})");
 assert.equal(run('state.tab'),'home');
 run("state.testCity='Nova Friburgo, RJ';state.eventHobby='old';state.eventSearch='old';");
 await run("onAction({dataset:{action:'home-local-events'}})");
 assert.equal(run('state.tab'),'events');assert.equal(run('state.eventFilter'),'upcoming');
 assert.equal(run('state.eventFormat'),'in-person');assert.equal(run('state.eventCityFilter'),'city:nova friburgo');
 assert.equal(run('state.eventHobby'),'');assert.equal(run('state.eventSearch'),'');
 assert.match(run('state.cityPath'),/adolescentProtection\/me\/preferences\/city$/);
 assert.equal(run('state.profile.location'),'Brasil');
});
test('Local discards stale city response on account switch and does not expose a read failure',async()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={location:'Brasil'};state.tab='home';showToast=()=>{};setTab=tab=>state.tab=tab;firebase={doc:()=>null,getDoc:()=>new Promise(resolve=>{state.resolveCity=resolve;})};");
 const pending=run("onAction({dataset:{action:'home-local-events'}})");
 run("state.user={uid:'other'};state.resolveCity({data:()=>({location:'Nova Friburgo'})});");
 await pending;assert.equal(run('state.tab'),'home');assert.equal(run('state.eventCityFilter'),'');
 run("firebase.getDoc=async()=>{throw Error('denied');};");
 await run("onAction({dataset:{action:'home-local-events'}})");
 assert.equal(run('state.tab'),'home');
});

test('discovery agenda hides cancellations, blocked organizers and muted groups; personal agenda preserves records',()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={name:'Teste',hobbies:['Arte']};state.blockedIds=['blocked'];state.mutedCommunityIds=new Set(['muted']);state.events=[{id:'good',title:'Oficina disponível',hobby:'Arte',date:'2099-01-02',createdBy:'host'},{id:'cancelled',title:'Oficina cancelada',hobby:'Arte',date:'2099-01-02',cancelled:true,attendees:['me']},{id:'blocked',title:'Oficina bloqueada',hobby:'Arte',date:'2099-01-02',createdBy:'blocked',attendees:['me']},{id:'muted',title:'Oficina silenciada',hobby:'Arte',date:'2099-01-02',groupId:'muted'}]");
 for(const filter of ['upcoming','recommended']){
  const html=run("state.eventFilter='"+filter+"';renderEvents(new Date(2099,0,1,10))");
  assert.match(html,/Oficina disponível/);assert.doesNotMatch(html,/Oficina cancelada|Oficina bloqueada|Oficina silenciada/);
 }
 const personal=run("state.eventFilter='mine';renderEvents(new Date(2099,0,1,10))");
 assert.match(personal,/Oficina cancelada/);assert.match(personal,/Oficina bloqueada/);
});

test('Home preview rechecks current selection, session, expansion, blocks and muted groups',async()=>{
 const run=context();
 run("state.user={uid:'me'};state.profile={hobbies:['Arte']};state.tab='home';state.groupsLoaded=true;state.homeBlocksLoaded=true;state.groups=[{id:'x',name:'Arte',hobby:'Arte',members:[],createdBy:'host'}];render=()=>{};openModal=name=>{state.modal=name};");
 await run("onAction({dataset:{action:'home-discover-preview',id:'x'}})");assert.equal(run('state.modal')??null,null);
 await run("onAction({dataset:{action:'home-discovery-toggle'}})");
 await run("onAction({dataset:{action:'home-discover-preview',id:'forged'}})");assert.equal(run('state.modal')??null,null);
 await run("onAction({dataset:{action:'home-discover-preview',id:'x'}})");assert.equal(run('state.modal'),'group-preview');assert.equal(run('state.selectedGroup'),'x');
 run("state.modal=null;state.selectedGroup=null;state.mutedCommunityIds.add('x')");
 assert.equal(run('homeDiscoverSuggestions().length'),0);
 await run("onAction({dataset:{action:'home-discover-preview',id:'x'}})");assert.equal(run('state.selectedGroup'),null);
 run("state.mutedCommunityIds.clear();state.blockedIds.push('host')");
 await run("onAction({dataset:{action:'home-discover-preview',id:'x'}})");assert.equal(run('state.selectedGroup'),null);
 run("state.blockedIds=[];state.homeBlocksLoaded=false");
 await run("onAction({dataset:{action:'home-discover-preview',id:'x'}})");assert.equal(run('state.selectedGroup'),null);
});
