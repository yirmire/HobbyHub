import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function context(){
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});const run=code=>vm.runInContext(code,ctx);
 run("state.user={uid:'me'};state.profile={name:'Teste'};state.homeBlocksLoaded=true;state.eventsLoaded=true;state.blockedIds=['blocked'];state.groups=[{id:'group',name:'Arte',hobby:'Arte',members:['me'],createdBy:'owner',weeklyQuestionPostId:'question'}];");
 return run;
}
test('weekly inspiration changes on Monday in Brasília, not every day',()=>{
 const run=context(),before=Date.parse('2026-12-21T02:59:59Z'),after=before+1000;
 assert.equal(run('communityWeekPrompt('+before+')'),run('communityWeekPrompt('+(before-86400000)+')'));
 assert.notEqual(run('communityWeekPrompt('+before+')'),run('communityWeekPrompt('+after+')'));
});
test('weekly panel is limited to joined groups with loaded blocks; muted groups excluded',()=>{
 const run=context(),html=()=>run('renderCommunityWeek(state.groups[0])');
 assert.match(html(),/Sua semana na comunidade/);assert.doesNotMatch(html(),/Guia para organizar a semana/);
 run("state.groupRoles.set('group','active')");assert.match(html(),/Guia para organizar a semana/);
 run("state.mutedCommunityIds.add('group')");assert.equal(html(),'');
 run("state.mutedCommunityIds.clear();state.homeBlocksLoaded=false");assert.equal(html(),'');
 run("state.homeBlocksLoaded=true;state.groups[0].members=[]");assert.equal(html(),'');
});
test('weekly agenda only includes visible upcoming events from the same group, ordered and limited',()=>{
 const run=context();
 run("state.events=[{id:'later',groupId:'group',title:'Oficina posterior',date:'2099-01-05',time:'10:00'},{id:'first',groupId:'group',title:'<b>Oficina segura</b>',date:'2099-01-01',time:'11:00'},{id:'past',groupId:'group',title:'Já passou',date:'2099-01-01',time:'09:00'},{id:'cancel',groupId:'group',title:'Cancelado',date:'2099-01-02',cancelled:true},{id:'blocked',groupId:'group',title:'Bloqueado',date:'2099-01-02',createdBy:'blocked'},{id:'other',groupId:'other',title:'Outro grupo',date:'2099-01-02'},{id:'future',groupId:'group',title:'Fora da janela',date:'2099-01-08'}];state.posts=[{id:'question',groupId:'group',userId:'blocked'}]");
 const html=run('renderCommunityWeek(state.groups[0],new Date(2099,0,1,10))');
 assert.match(html,/&lt;b&gt;Oficina segura&lt;\/b&gt;[\s\S]*Oficina posterior/);
 assert.doesNotMatch(html,/Já passou|Cancelado|Bloqueado|Outro grupo|Fora da janela|Responder à pergunta da semana/);
 run("state.posts[0].userId='owner'");assert.match(run('renderCommunityWeek(state.groups[0],new Date(2099,0,1,10))'),/Responder à pergunta da semana/);
});
