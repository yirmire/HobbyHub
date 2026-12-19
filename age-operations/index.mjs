import {applicationDefault,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getAppCheck} from 'firebase-admin/app-check';
import {getFirestore} from 'firebase-admin/firestore';
import {defineString} from 'firebase-functions/params';
import {onRequest} from 'firebase-functions/v2/https';
import {createAgeOperationsSnapshot,ageOperationsHandler} from './service.mjs';
import {createLaunchMonitor,createLaunchLogReader} from './launch-monitor.mjs';

const project='hubbyhub-98c71';
const appId='1:97040838158:web:47070af0ff42a9817fd65f';
const credential=applicationDefault();
const app=initializeApp({projectId:project,credential});
const operator=defineString('HOBBYHUB_AGE_OPERATIONS_UID',{default:''});
const webKey='AIzaSyD2evGU9oz4NvGIH4NllIfaVipFltt8f0Q';
const live=getFirestore(app,'hobbyhub-age-live');
const readLogs=createLaunchLogReader('projects/'+project+'/locations/global/buckets/_Default/views/',
 async()=> (await credential.getAccessToken()).access_token);
const snapshot=createAgeOperationsSnapshot(live,getFirestore(app,'hobbyhub-age-enrollment'),{launch:createLaunchMonitor(live,readLogs)});
const handler=ageOperationsHandler({snapshot,async authorize(token,appToken){
 const user=await getAuth(app).verifyIdToken(token).catch(()=>null);
 if(!operator.value()||user?.uid!==operator.value()||user.email_verified!==true)return false;
 const checked=await getAppCheck(app).verifyToken(appToken).catch(()=>null);
 if(checked?.appId!==appId)return false;
 // Confirm current account state without granting this identity Auth admin.
 const lookup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(webKey),{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),
  signal:AbortSignal.timeout(10000),redirect:'error'
 });
 if(!lookup.ok)return false;
 const users=(await lookup.json()).users;
 const record=users?.[0];
 if(users?.length!==1||record.localId!==user.uid||record.emailVerified!==true||record.disabled===true||
 !Number.isSafeInteger(user.auth_time)||(record.validSince!==undefined&&(!/^\d+$/.test(String(record.validSince))||Number(record.validSince)>user.auth_time)))return false;
 // Require the existing closure-operator authorization in Firestore Rules.
 // Sentinel cannot equal the authorized UID; no document data is read.
 const probe=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/artifacts/'+project+'/accountClosureRequests/hobbyhub-age-operations-probe',{
  headers:{Authorization:'Bearer '+token,'X-Firebase-AppCheck':appToken},
  signal:AbortSignal.timeout(10000),redirect:'error'
 });
 return user.uid!=='hobbyhub-age-operations-probe'&&(probe.status===200||probe.status===404);
}});
export const hobbyHubAgeOperations=onRequest({
 region:'southamerica-east1',serviceAccount:'hobbyhub-age-operations@'+project+'.iam.gserviceaccount.com',
 cors:['https://www.hobbyhub.app.br'],timeoutSeconds:30,maxInstances:1,minInstances:0,concurrency:4,
 invoker:'public'
},handler);
