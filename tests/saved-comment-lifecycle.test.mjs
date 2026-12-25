import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/\binit\(\);\s*$/,'');
function context(){
 const ctx=vm.createContext({console,Date,URL,URLSearchParams,TextEncoder,Blob,setTimeout,clearTimeout,navigator:{},localStorage:{getItem:()=>null,setItem:()=>{}},window:{addEventListener:()=>{},scrollTo:()=>{},scrollY:0,location:new URL('https://example.test/')},document:{addEventListener:()=>{},getElementById:()=>null}});
 vm.runInContext(source,ctx,{timeout:2000});const run=code=>vm.runInContext(code,ctx);
 run(`state.user={uid:'me'};state.profile={name:'Fixture'};state.tab='home';state.savedView='comments';
 state.posts=[{id:'p'},{id:'q'}];state.savedComments=new Map([['p:a',{postId:'p',commentId:'a'}],['q:b',{postId:'q',commentId:'b'}]]);
 const subscriptions=[];let stops=0;let renders=0;
 firebase={doc:(db,...path)=>path.join('/'),onSnapshot:(path,ok,error)=>{subscriptions.push({path,ok,error});return ()=>{stops++};}};
 render=()=>{renders++;};`);
 return run;
}
test('Saved comment detail listeners exist only during the comments view, without duplicates',()=>{
 const run=context();run('watchSavedComments()');assert.equal(run('subscriptions.length'),0);
 run("state.tab='saved';state.savedView='saved';syncSavedCommentView()");assert.equal(run('subscriptions.length'),0);
 run("state.savedView='comments';syncSavedCommentView()");assert.equal(run('subscriptions.length'),2);
 run('syncSavedCommentView();watchSavedComments()');assert.equal(run('subscriptions.length'),2);
 run("subscriptions[0].ok({data:()=>({text:'Comentário fictício'})})");
 assert.equal(run("state.savedCommentWatches.get('p:a').comment.text"),'Comentário fictício');
 run("state.tab='home';syncSavedCommentView()");assert.equal(run('stops'),2);assert.equal(run('state.savedCommentWatches.size'),0);
 const renders=run('renders');run("subscriptions[0].ok({data:()=>({text:'atrasado'})})");assert.equal(run('renders'),renders);
 run("state.tab='saved';syncSavedCommentView()");assert.equal(run('subscriptions.length'),4);
 run("state.savedView='events';syncSavedCommentView()");assert.equal(run('stops'),4);
});
test('Removal, changed reference, parent deletion and account switching clean subscriptions',()=>{
 const run=context();run("state.tab='saved';syncSavedCommentView()");
 run("state.savedComments.delete('q:b');watchSavedComments()");assert.equal(run('stops'),1);
 run("state.savedComments.set('p:a',{postId:'p',commentId:'c'});watchSavedComments()");assert.equal(run('stops'),2);assert.equal(run('subscriptions.length'),3);
 assert.match(run('subscriptions[2].path'),/posts\/p\/comments\/c$/);
 run("state.posts=[];watchSavedComments()");assert.equal(run('stops'),3);
 run("state.posts=[{id:'p'}];watchSavedComments()");assert.equal(run('subscriptions.length'),4);
 run("state.user={uid:'other'};state.savedComments.clear();syncSavedCommentView()");assert.equal(run('stops'),4);
 const renders=run('renders');run("subscriptions[3].error(Error('stale'))");assert.equal(run('renders'),renders);
 run('stopSavedCommentWatches();stopSavedCommentWatches()');assert.equal(run('stops'),4);
});
