import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('Reconnect is hidden and cannot be enabled while client flag is off; existing consent can be revoked',async()=>{
 const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
 const context=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{location:new URL('https://www.hobbyhub.app.br/'),addEventListener:()=>{},scrollTo:()=>{},scrollY:0},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,context);
 const run=code=>vm.runInContext(code,context);
 run("auth={currentUser:{uid:'fixture'}};state.user=auth.currentUser;state.profile={name:'Fixture'};state.modal='notification-settings';state.notificationSettingsLoaded=true;render=()=>{};state.writes=[];firebase={doc:()=>null,runTransaction:async(db,fn)=>fn({get:async()=>({data:()=>({})}),set:(ref,data)=>state.writes.push(data)})};");
 assert.equal(run('renderReconnectPreference()'),'');
 await run("onAction({dataset:{action:'toggle-reconnect'}})");assert.equal(run('state.writes.length'),0);
 run('state.notificationSettings={pushReconnect:true}');
 assert.match(run('renderReconnectPreference()'),/Piloto indisponível/);
 await run("onAction({dataset:{action:'toggle-reconnect'}})");assert.equal(run('state.writes.length'),1);assert.equal(run('state.writes[0].pushReconnect'),false);
});
