import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const scope='https://example.test/hobbyhub/',cacheName='hobbyhub-shell-v2-74';
function setup(){
 const listeners={},stores=new Map(),puts=[],deletes=[],opened=[],fetches=[];
 let network=async request=>({ok:true,status:200,redirected:false,url:request.url,headers:new Headers(),clone(){return this;}});
 let failPut=false;
 const caches={
  open:async name=>{
   opened.push(name);
   if(!stores.has(name))stores.set(name,new Map());
   const entries=stores.get(name);
   return {addAll:async assets=>{for(const asset of assets)entries.set(new URL(asset,scope).href,{fixture:true});},
    put:async(request,response)=>{if(failPut)throw Error('quota');puts.push(request.url);entries.set(request.url,response);},
    match:async request=>entries.get(request.url),delete:async request=>{deletes.push(request.url);return entries.delete(request.url);}};
  },
  keys:async()=>[...stores.keys()],
  delete:async name=>stores.delete(name)
 };
 const self={location:new URL(scope),registration:{scope},addEventListener:(name,fn)=>listeners[name]=fn,skipWaiting:()=>{},clients:{claim:()=>{}}};
 vm.runInNewContext(source,{self,caches,URL,Response,fetch:request=>{fetches.push(request.url);return network(request);}});
 function event(name){let pending;listeners[name]({waitUntil:p=>{pending=p;}});return pending;}
 function request(path,options={}){
  const req=new Request(new URL(path,scope),options);let pending;
  listeners.fetch({request:req,respondWith:p=>{pending=p;}});return pending;
 }
 return {stores,puts,deletes,opened,fetches,event,request,setNetwork:fn=>{network=fn;},failPut:()=>{failPut=true;}};
}
test('Only exact public shell GET URLs are intercepted, including a deployment subpath',async()=>{
 const h=setup();await h.event('install');
 for(const path of ['api/profile','private-media/asset','index.html?token=fixture','app.js?v=99','../app.js','https://other.test/app.js','privacidade.html?uid=fixture'])assert.equal(h.request(path),undefined,path);
 assert.equal(h.request('app.js',{headers:{Authorization:'Bearer fixture'}}),undefined);
 assert.equal(h.request('app.js',{headers:{Range:'bytes=0-10'}}),undefined);
 assert.equal(h.request('app.js',{method:'POST'}),undefined);
 assert.equal(h.fetches.length,0);assert.equal(h.puts.length,0);
 assert.equal((await h.request('app.js')).status,200);assert.deepEqual(h.puts,[scope+'app.js']);
 assert.equal((await h.request('./')).status,200);
});
test('Offline fallback is confined to current shell; previous shell removed without touching unrelated cache',async()=>{
 const h=setup();
 h.stores.set('hobbyhub-shell-v2-73',new Map([[scope+'api/profile',{private:true}],[scope+'app.js',{old:true}]]));
 h.stores.set('firebase-messaging-fixture',new Map([[scope+'styles.css',{wrong:true}]]));
 await h.event('install');await h.event('activate');
 assert.equal(h.stores.has('hobbyhub-shell-v2-73'),false);assert.equal(h.stores.has('firebase-messaging-fixture'),true);
 h.setNetwork(async()=>{throw Error('offline');});
 assert.deepEqual(await h.request('app.js'),{fixture:true});
 h.stores.get(cacheName).delete(scope+'styles.css');
 assert.equal((await h.request('styles.css')).type,'error');
 assert.equal(h.request('api/profile'),undefined);
});
test('Private, no-store, redirected, partial and failed responses are not cached; successful response survives quota failure',async()=>{
 const h=setup();await h.event('install');
 for(const options of [{headers:new Headers({'Cache-Control':'public, no-store'})},{headers:new Headers({'Cache-Control':'private, max-age=0'})},{redirected:true},{url:scope+'api/profile'},{status:206},{ok:false,status:403},{headers:new Headers({vary:'*'})}]){
  h.setNetwork(async request=>({ok:true,status:200,url:request.url,redirected:false,headers:new Headers(),clone(){return this;},...options}));
  const response=await h.request('app.js');assert.equal(response.status,options.status||200);
  assert.equal(h.stores.get(cacheName).has(scope+'app.js'),false);
 }
 assert.equal(h.puts.length,0);
 h.failPut();h.setNetwork(async request=>({ok:true,status:200,url:request.url,redirected:false,headers:new Headers(),clone(){return this;}}));
 assert.equal((await h.request('app.js')).status,200);
});
