import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});return code=>vm.runInContext(code,ctx);
}
test('Challenge rotates only at Monday midnight Brasília, including year changes',()=>{
 const run=context();const t=Date.parse('2026-12-21T03:00:00Z');
 assert.notEqual(run(`weeklyChallengePrompt(${t-1})`),run(`weeklyChallengePrompt(${t})`));
 assert.equal(run(`weeklyChallengePrompt(${t})`),run(`weeklyChallengePrompt(${t+7*86400000-1})`));
 assert.notEqual(run(`weeklyChallengePrompt(${t})`),run(`weeklyChallengePrompt(${t+7*86400000})`));
 assert.equal(run(`weeklyChallengePrompt(${t})`),run(`weeklyChallengePrompt(${t+56*86400000})`));
});
test('Challenge is session gated and opens only the existing manual composer',async()=>{
 const run=context();assert.equal(run('renderWeeklyChallenge()'),'');
 run("state.user={uid:'fixture'};state.profile={name:'Fixture'};state.tab='home';render=()=>{};");
 const html=run('renderWeeklyChallenge()');assert.match(html,/Desafio criativo da semana/);assert.match(html,/não há ranking, prêmio ou obrigação/);
 await run("onAction({dataset:{action:'challenge-compose'}})");
 assert.equal(run('state.modal'),'compose');assert.equal(run('postComposer.dailyPrompt'),run('weeklyChallengePrompt()'));
 assert.match(run('renderModal()'),/Desafio da semana/);
 run("openModal('compose','arbitrary prompt')");assert.equal(run('postComposer.dailyPrompt'),'');
 run("state.tab='explore';state.modal=null");await run("onAction({dataset:{action:'challenge-compose'}})");assert.equal(run('state.modal'),null);
});
