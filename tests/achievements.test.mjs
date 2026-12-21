import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Indicators are private, session-scoped and distinguish unavailable from absent',()=>{
 const run=context();assert.equal(run('renderAchievements()'),'');
 run("state.user={uid:'fixture'};state.profile={name:'Fixture',hobbies:['Arte']};state.tab='profile'");
 assert.equal(run('achievementIndicators()[0].status'),'Identificado nesta sessão');
 assert.equal(run('achievementIndicators()[1].status'),'Indisponível nesta sessão');
 assert.equal(run('achievementIndicators()[2].status'),'Indisponível nesta sessão');
 run("state.groupsLoaded=true;state.eventsLoaded=true;state.homeBlocksLoaded=true;");
 assert.equal(run('achievementIndicators()[1].status'),'Não identificado nesta sessão');
 assert.equal(run('achievementIndicators()[2].status'),'Não identificado nesta sessão');
 const html=run('renderAchievements()');assert.match(html,/não são selos concedidos/);assert.match(html,/propostas em estudo/);assert.doesNotMatch(html,/data-action=/);
 run("state.tab='explore'");assert.equal(run('renderAchievements()'),'');
 run("state.tab='profile';state.user=null");assert.equal(run('renderAchievements()'),'');
});
test('Existing membership and own non-cancelled events are recomputed without awards',()=>{
 const run=context();
 run("state.user={uid:'fixture'};state.profile={name:'Fixture',hobbies:[]};state.tab='profile';state.groupsLoaded=true;state.eventsLoaded=true;state.homeBlocksLoaded=true;state.groups=[{id:'a',members:['fixture'],createdBy:'blocked'},{id:'b',members:['fixture']},{id:'c',members:['other']}];state.blockedIds=['blocked'];state.mutedCommunityIds=new Set(['b']);state.events=[{id:'cancelled',createdBy:'fixture',cancelled:true},{id:'other',createdBy:'other'}];");
 assert.equal(run('achievementIndicators()[1].status'),'Não identificado nesta sessão');
 assert.equal(run('achievementIndicators()[2].status'),'Não identificado nesta sessão');
 run("state.groups.push({id:'own',members:['fixture']});state.events.push({id:'own',createdBy:'fixture',groupId:'own'})");
 assert.equal(run('achievementIndicators()[1].status'),'Identificado nesta sessão');assert.equal(run('achievementIndicators()[2].status'),'Identificado nesta sessão');
 run("state.groups.pop();state.events.pop();state.homeBlocksLoaded=false");
 assert.equal(run('achievementIndicators()[1].status'),'Indisponível nesta sessão');assert.equal(run('achievementIndicators()[2].status'),'Indisponível nesta sessão');
});
