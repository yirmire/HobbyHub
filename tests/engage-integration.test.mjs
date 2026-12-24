import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('Engage components coexist without real pilot endpoints',()=>{
 const source=read('app.js').replace(/\binit\(\);\s*$/,'');
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});const run=code=>vm.runInContext(code,ctx);
 run("state.user={uid:'me'};state.profile={name:'Teste',hobbies:['Arte']};state.homeBlocksLoaded=true;state.groupsLoaded=true;state.eventsLoaded=true;state.groups=[{id:'g',name:'Grupo',hobby:'Arte',members:['me'],createdBy:'me'}];state.members=[{uid:'blocked',name:'Pessoa oculta',hobbies:['Arte']},{uid:'peer',name:'Pessoa visível',hobbies:['Arte']}];state.blockedIds=['blocked'];");
 assert.match(run('renderHome()'),/Resumo da semana/);
 assert.doesNotMatch(run('renderHome()'),/Conhecer o programa/);
 run("state.tab='home';homeDiscoveryOwner=me()");
 assert.match(run('renderHome()'),/Conhecer o programa/);
 assert.match(run('renderHome()'),/Responder à ideia do dia/);
 assert.match(run('renderHome()'),/Desafio criativo da semana/);
 run("state.user={uid:'other'}");
 assert.doesNotMatch(run('renderHome()'),/Conhecer o programa/);
 run("state.user={uid:'me'};homeDiscoveryOwner=''");
 assert.doesNotMatch(run('renderHome()'),/Responder à ideia do dia/);
 assert.match(run('renderCommunityWeek(state.groups[0])'),/Sua semana na comunidade/);
 assert.match(run('renderExplore()'),/Conhecer o Match/);
 assert.doesNotMatch(run('renderExplore()'),/Pessoa oculta/);
 run('state.homeBlocksLoaded=false');assert.doesNotMatch(run('renderExplore()'),/Pessoa visível/);
 assert.match(run('renderExplore()'),/temporariamente indisponível/);
 for(const path of ['functions/index.mjs','app.js']){
  assert.doesNotMatch(read(path),/createFoundersStore|createMatchDemo|demo-hobbyhub-match|demo-hobbyhub-founders/);
 }
 assert.match(read('sw.js'),/hobbyhub-shell-v2-70/);
});
