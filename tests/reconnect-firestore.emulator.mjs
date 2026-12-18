import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {createReconnectRunner,reconnectFirestorePorts} from '../functions/reconnect.mjs';
const {GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:store,FIREBASE_AUTH_EMULATOR_HOST:authHost}=process.env;
assert.equal(project,'demo-hobbyhub-reconnect');assert.match(store||'',/^127\.0\.0\.1:\d+$/);assert.match(authHost||'',/^127\.0\.0\.1:\d+$/);
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId:project}),db=getFirestore(app),auth=getAuth(app);
const document=path=>db.doc('artifacts/hubbyhub-98c71/'+path);
const now=Date.parse('2026-12-22T21:00:00Z'),clock=()=>now;
const makeAccount=async()=>{
 const email=randomUUID()+'@example.test',password=randomUUID();
 const user=await auth.createUser({email,password,emailVerified:true});
 const res=await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 assert.equal(res.status,200);return {uid:user.uid,idToken:(await res.json()).idToken};
};
const settings=uid=>document('public/data/members/'+uid+'/notificationSettings/main');
const api='http://'+store+'/v1/projects/'+project+'/databases/(default)/documents/';
async function client(method,path,idToken,fields,expected){
 const res=await fetch(api+path,{method,headers:{'content-type':'application/json',authorization:'Bearer '+idToken},...(fields?{body:JSON.stringify({fields})}:{})});
 assert.equal(res.status,expected,method+' '+path+' '+await res.text());
}
try{
 const a=await makeAccount(),b=await makeAccount();
 const path=settings(a.uid).path;
 await client('PATCH',path,a.idToken,{pushReconnect:{booleanValue:true},pushDirect:{booleanValue:false}},200);
 await client('PATCH',path,b.idToken,{pushReconnect:{booleanValue:false}},403);
 await client('PATCH',path,a.idToken,{pushReconnect:{stringValue:'true'}},403);
 assert.equal((await settings(a.uid).get()).data().pushDirect,false);
 const grant={issuer:'kai-live',ageBand:'18+',checkedAt:now-1000,validUntil:now-1000+86400000};
 await document('ageAccessGrants/'+a.uid).set(grant);
 const token='fixture-token-'+randomUUID(),id=createHash('sha256').update(token).digest('hex');
 const device=document('mobilePushDevices/'+id);
 await device.set({uid:a.uid,token,updatedAt:Timestamp.fromMillis(now-1000)});
 await document('mobilePushDevices/'+'b'.repeat(64)).set({uid:a.uid,token:'invalid-hash-fixture-'+randomUUID(),updatedAt:Timestamp.fromMillis(now-1000)});
 let enabled=true,sent=[];
 const ports=reconnectFirestorePorts({db,projectId:'hubbyhub-98c71',accountFor:uid=>auth.getUser(uid),config:async()=>({enabled,uids:[a.uid,b.uid]}),send:async payload=>{sent.push(payload);return {successCount:1};},clock});
 const run=createReconnectRunner({ports,clock});
 assert.equal(await ports.eligible(a.uid),true);assert.equal(await ports.eligible(b.uid),false);
 assert.deepEqual(await ports.devices(a.uid),[token]);
 await Promise.all([run(),run(),run()]);assert.equal(sent.length,1);assert.deepEqual(sent[0].tokens,[token]);
 const claim=document('reconnectAttempts/'+a.uid+'_2026-12-22');
 assert.equal((await claim.get()).exists,true);
 await client('GET',claim.path,a.idToken,null,403);
 await client('PATCH',claim.path,a.idToken,{attemptedAt:{integerValue:'1'}},403);
 await settings(a.uid).set({pushReconnect:false},{merge:true});assert.equal(await ports.eligible(a.uid),false);
 await run();assert.equal(sent.length,1);
 await settings(a.uid).set({pushReconnect:true},{merge:true});
 await document('ageAccessGrants/'+a.uid).delete();assert.equal(await ports.eligible(a.uid),false);
 await document('ageAccessGrants/'+a.uid).set(grant);
 await auth.updateUser(a.uid,{disabled:true});assert.equal(await ports.eligible(a.uid),false);
 enabled=false;await run();assert.equal(sent.length,1);
 console.log('PASS: regras reais em projeto demo, consentimento próprio, tentativa transacional concorrente, token validado, revogação e conta desabilitada; FCM simulado.');
}finally{await db.terminate();await deleteApp(app);}
