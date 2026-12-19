import {pilotMember,createPilotEnrollmentService} from './age-enrollment-pilot.mjs';
import { initializeApp } from 'firebase-admin/app';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { defineBoolean, defineSecret, defineString } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { audioLimit, privateAudioHandler } from './private-audio.mjs';
import { galleryPilotHandler } from './gallery-pilot.mjs';
import { createMobilePushSender, deliverNewNowNotices } from './mobile-push.mjs';
import {createPushTestHandler,createPushTestStore} from './push-test.mjs';
import {createReconnectScheduleHandler} from './reconnect.mjs';
import { hobbyHubNowNotices, hobbyHubNowPilot } from './hobbyhub-now-pilot.mjs';
import { hobbyHubNowHandler } from './hobbyhub-now-http.mjs';
import {createNowAdultAdmission,validateNowNotice} from './hobbyhub-now-admission.mjs';
import { createKaiTestApi, createAgeTestStore, createAgeTestService, kaiAgeTestHandler, ageTestErrorCode } from './kai-age-test.mjs';
import { createKaiLiveApi, createLiveAgeStore, createLiveAgeService, kaiAgeLiveHandler } from './kai-age-live.mjs';
import {createSocialAccessVerifier} from './age-access-policy.mjs';
import {createAgeGrantSynchronizer} from './age-access-sync.mjs';
import {createLiveInvitationGate,createVoluntaryAgeGate} from './age-invitations.mjs';
import {accountFromSelfLookup,createLiveEnrollmentStore,createLiveEnrollmentService,liveEnrollmentHandler} from './age-enrollment-live.mjs';
import {createEnrollmentVerificationGate,combineVerificationEligibility,createEnrollmentRequestGate} from './age-enrollment-bridge.mjs';

const project = 'hubbyhub-98c71';
const app = initializeApp({ projectId: project });
const audioBucketName = defineString('HOBBYHUB_PRIVATE_AUDIO_BUCKET', { default: '' });
const audioPilotParticipants = defineString('HOBBYHUB_AUDIO_PILOT_UIDS', { default: '' });
const audioOpen = defineBoolean('HOBBYHUB_AUDIO_OPEN', { default: false });
const galleryBucketName = defineString('HOBBYHUB_PRIVATE_GALLERY_BUCKET', { default: '' });
const galleryPilotParticipants = defineString('HOBBYHUB_GALLERY_PILOT_UIDS', { default: '' });
const galleryAppCheckEnforced = defineBoolean('HOBBYHUB_GALLERY_APP_CHECK_ENFORCED', { default: false });
const firebaseWebKey = defineString('HOBBYHUB_FIREBASE_WEB_API_KEY', { default: '' });
const nowPilotGroup = defineString('HOBBYHUB_NOW_PILOT_GROUP', { default: '' });
const nowPilotMembers = defineString('HOBBYHUB_NOW_PILOT_UIDS', { default: '' });
const nowCommunityOpen = defineBoolean('HOBBYHUB_NOW_COMMUNITY_OPEN', { default: false });
const nowAllCommunities = defineBoolean('HOBBYHUB_NOW_ALL_COMMUNITIES', { default: false });
const nowPushEnabled = defineBoolean('HOBBYHUB_NOW_PUSH_ENABLED', { default: false });
const nowPushOpen = defineBoolean('HOBBYHUB_NOW_PUSH_OPEN', { default: false });
const reconnectEnabled=defineBoolean('HOBBYHUB_RECONNECT_ENABLED',{default:false});
const pushTestEnabled=defineBoolean('HOBBYHUB_PUSH_TEST_ENABLED',{default:false});
const pushTestMembers=defineString('HOBBYHUB_PUSH_TEST_UIDS',{default:''});
const kaiTestSecret = defineSecret('HOBBYHUB_KAI_TEST_SECRET');
const kaiTestMembers = defineString('HOBBYHUB_KAI_TEST_UIDS', { default: '' });
const kaiLiveSecret = defineSecret('HOBBYHUB_KAI_LIVE_SECRET');
const kaiLiveMembers = defineString('HOBBYHUB_KAI_LIVE_UIDS', { default: '' });
const kaiLiveOrigin = defineString('HOBBYHUB_KAI_LIVE_ORIGIN', { default: '' });
const ageAccessChecksEnabled=defineBoolean('HOBBYHUB_AGE_ACCESS_CHECKS_ENABLED',{default:false});
const ageEnrollmentEnabled=defineBoolean('HOBBYHUB_AGE_ENROLLMENT_ENABLED',{default:false});
const ageEnrollmentKaiEnabled=defineBoolean('HOBBYHUB_AGE_ENROLLMENT_KAI_ENABLED',{default:false});
const ageTransitionChecksEnabled=defineBoolean('HOBBYHUB_AGE_TRANSITION_CHECKS_ENABLED',{default:false});
const firestoreRoot = 'https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents/artifacts/' + project;
const str = stringValue => ({ stringValue });
const mediaAppCheck = new AsyncLocalStorage();

function monitorMediaAppCheck(service, handler, requiresAppCheck = () => false) {
  return async (req, res) => {
    const token = req.get('X-Firebase-AppCheck');
    let status = 'missing';
    if (token) {
      try {
        await getAppCheck(app).verifyToken(token);
        status = 'valid';
      } catch {
        status = 'invalid';
      }
    }
    console.info(JSON.stringify({ event: 'media_app_check', service, status }));
    if (status !== 'valid' && requiresAppCheck() && /^Bearer \S+$/.test(req.get('authorization') ?? '')) {
      return res.set('Cache-Control', 'private, no-store').status(403).json({
        code: 'app-check-required',
        message: 'Não foi possível verificar o aplicativo. Reabra o HobbyHub e tente novamente.'
      });
    }
    return mediaAppCheck.run(status === 'valid' ? token : undefined, () => handler(req, res));
  };
}

async function asMember(path, token, options = {}) {
  const appCheckToken = mediaAppCheck.getStore();
  return fetch(firestoreRoot + '/' + path, {
    ...options,
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {})
    },
    signal: AbortSignal.timeout(10000)
  });
}
async function readFields(path, token, allowForbidden = false) {
  const response = await asMember(path, token);
  if (response.status === 404 || (response.status === 403 && allowForbidden)) return null;
  if (!response.ok) throw new Error('Não foi possível consultar a conversa.');
  return (await response.json()).fields;
}
const ports = {
  async verify(token) {
    const decoded = await getAuth(app).verifyIdToken(token).catch(error => {
      if (['auth/invalid-id-token','auth/id-token-expired','auth/argument-error'].includes(error.code)) return null;
      throw error;
    });
    if (!decoded?.email_verified || !firebaseWebKey.value()) return null;
    const checked = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(firebaseWebKey.value()), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(10000)
    });
    if ([400,401,403].includes(checked.status)) return null;
    if (!checked.ok) throw new Error('Não foi possível verificar a conta.');
    const record = (await checked.json()).users?.[0];
    return record?.localId === decoded.uid && record.emailVerified === true && record.disabled !== true &&
      (!record.validSince || Number(record.validSince) <= decoded.auth_time) ? decoded : null;
  },
  async settings() {
    return audioOpen.value() && audioBucketName.value()
      ? { enabled: true, open: true }
      : pilotSettings(audioBucketName, audioPilotParticipants);
  },
  async readThread(threadId, token) {
    const fields = await readFields('dm_threads/' + threadId, token, true);
    return fields && { participants: fields.participants?.arrayValue?.values?.map(uid => uid.stringValue) };
  },
  async readMessage(threadId, messageId, token) {
    const fields = await readFields('dm_threads/' + threadId + '/messages/' + messageId, token, true);
    return fields && {
      senderId: fields.senderId?.stringValue,
      audioAsset: fields.audioAsset?.booleanValue === true,
      deletedAt: Object.hasOwn(fields, 'deletedAt')
    };
  },
  async readAudioReport(reportId, token) {
    const fields = await readFields('public/data/reports/' + reportId, token, true);
    return fields && {
      sender: fields.targetUserId?.stringValue,
      thread: fields.parentId?.stringValue,
      message: fields.targetId?.stringValue
    };
  },
  async createMessage(threadId, messageId, token, message) {
    const response = await asMember('dm_threads/' + threadId + '/messages/' + messageId + '?currentDocument.exists=false', token, {
      method: 'PATCH',
      body: JSON.stringify({ fields: {
        senderId: str(message.senderId),
        text: str(message.text),
        audioAsset: { booleanValue: true },
        createdAt: { integerValue: String(Date.now()) },
        ...(message.replyTo ? { replyTo: str(message.replyTo) } : {})
      } })
    });
    return response.status;
  }
};
const verifySocialAccess=createSocialAccessVerifier({
  verify:token=>ports.verify(token),
  enabled:user=>ageTransitionChecksEnabled.value()===true||
    (ageAccessChecksEnabled.value()&&kaiLiveMembers.value().split(',').map(value=>value.trim()).includes(user.uid)),
  probe:(uid,token)=>asMember('ageAccessCheck/'+uid,token)
});

function pilotSettings(bucket, participants) {
  const uids = [...new Set(participants.value().split(',').map(uid => uid.trim()).filter(Boolean))];
  return { enabled: Boolean(bucket.value()) && uids.length === 2 && uids.every(uid => /^[A-Za-z0-9_-]{1,180}$/.test(uid)), uids };
}
function objects(config) {
  const bucket = () => getStorage(app).bucket(config.value());
  return {
  async save(path, bytes, type) {
    const file = bucket().file(path);
    try {
      await file.save(bytes, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: type, cacheControl: 'private, no-store' }
      });
      const [metadata] = await file.getMetadata();
      return metadata.generation;
    } catch (error) {
      if (Number(error.code) === 412) return null;
      throw error;
    }
  },
  async read(path, limit) {
    try {
      const [metadata] = await bucket().file(path).getMetadata();
      if (Number(metadata.size) > limit || !metadata.generation) return null;
      const [bytes] = await bucket().file(path, { generation: metadata.generation }).download();
      return { bytes, type: metadata.contentType };
    } catch (error) {
      if (Number(error.code) === 404) return null;
      throw error;
    }
  },
  async remove(path, generation) {
    await bucket().file(path).delete({
      ...(generation ? { preconditionOpts: { ifGenerationMatch: generation } } : {}),
      ignoreNotFound: true
    });
  }
  };
}

const region = 'southamerica-east1';
let kaiStartupCheck;
async function checkKaiStartup() {
  // One read-only probe per instance of the isolated pilot function.
  // No user document is queried. No secret, payload or error message is logged.
  if (!kaiStartupCheck) kaiStartupCheck = (async () => {
    try {
      createKaiTestApi(kaiTestSecret.value());
      console.info(JSON.stringify({ event: 'kai_test_health', phase: 'configuration', status: 'ok' }));
    } catch (error) {
      console.error(JSON.stringify({ event: 'kai_test_health', phase: 'configuration', status: ageTestErrorCode(error) }));
    }
    try {
      await getFirestore(app, 'hobbyhub-age-test').collection('ageAssuranceHealth').doc('read-only-probe').get();
      console.info(JSON.stringify({ event: 'kai_test_health', phase: 'database', status: 'ok' }));
    } catch (error) {
      console.error(JSON.stringify({ event: 'kai_test_health', phase: 'database', status: ageTestErrorCode(error) }));
    }
  })();
  return kaiStartupCheck;
}
const ageTestHandler = monitorMediaAppCheck('age-test', kaiAgeTestHandler({
  verify: ports.verify,
  permitted: uid => kaiTestMembers.value().split(',').map(value => value.trim()).includes(uid),
  serviceFor: () => createAgeTestService(
    createKaiTestApi(kaiTestSecret.value()),
    createAgeTestStore(getFirestore(app, 'hobbyhub-age-test'), project)
  ),
  reportError: detail => console.error(JSON.stringify({event:'kai_test_error', ...detail}))
}), () => true);
export const hobbyHubAgeTest = onRequest({
  region, serviceAccount: 'hobbyhub-age-assurance@' + project + '.iam.gserviceaccount.com',
  cors: ['https://www.hobbyhub.app.br'], timeoutSeconds: 45, maxInstances: 1,
  secrets: [kaiTestSecret]
}, async (req, res) => {
  await checkKaiStartup();
  return ageTestHandler(req, res);
});

let kaiLiveHealth;
async function checkKaiLiveStartup(){
  if(!kaiLiveHealth)kaiLiveHealth=(async()=>{
    try{
      createKaiLiveApi(kaiLiveSecret.value(),kaiLiveOrigin.value());
      console.info(JSON.stringify({event:'kai_live_health',phase:'configuration',status:'ok'}));
    }catch{
      console.error(JSON.stringify({event:'kai_live_health',phase:'configuration',status:'key-or-origin-invalid'}));
    }
    try{
      await getFirestore(app,'hobbyhub-age-live').collection('ageAssuranceHealth').doc('read-only-probe').get();
      console.info(JSON.stringify({event:'kai_live_health',phase:'database',status:'ok'}));
    }catch(error){
      console.error(JSON.stringify({event:'kai_live_health',phase:'database',status:ageTestErrorCode(error)}));
    }
  })();
  return kaiLiveHealth;
}
const pilotLiveAge=createLiveInvitationGate(getFirestore(app,'hobbyhub-age-live'),{
  enrolled:uid=>kaiLiveMembers.value().split(',').map(value=>value.trim()).includes(uid)
});
const pendingEnrollmentAge=createEnrollmentVerificationGate(getFirestore(app,'hobbyhub-age-enrollment'),{
  enabled:()=>ageEnrollmentKaiEnabled.value()
});
const voluntaryLiveAge=createVoluntaryAgeGate(getFirestore(app,'hobbyhub-age-live'));
const enrollmentOrVoluntaryAge=combineVerificationEligibility(pendingEnrollmentAge,voluntaryLiveAge);
const permittedLiveAge=combineVerificationEligibility(pilotLiveAge,enrollmentOrVoluntaryAge);
const permittedLiveRequest=createEnrollmentRequestGate(pilotLiveAge,enrollmentOrVoluntaryAge,async(uid,token)=>{
  const check=await asMember('accountClosureRequests/'+uid,token);
  return check.status===200||check.status===404;
});
const ageLiveHandler=monitorMediaAppCheck('age-live',kaiAgeLiveHandler({
  verify:ports.verify,
  permitted:permittedLiveRequest,
  serviceFor:()=>createLiveAgeService(
    createKaiLiveApi(kaiLiveSecret.value(),kaiLiveOrigin.value()),
    createLiveAgeStore(getFirestore(app,'hobbyhub-age-live'),project)
  ),
  reportError:detail=>console.error(JSON.stringify({event:'kai_live_error',...detail}))
}),()=>true);
export const hobbyHubAgeLive=onRequest({
  region,serviceAccount:'hobbyhub-age-live@'+project+'.iam.gserviceaccount.com',
  cors:['https://www.hobbyhub.app.br'],timeoutSeconds:45,maxInstances:1,
  secrets:[kaiLiveSecret]
},async(req,res)=>{
  await checkKaiLiveStartup();
  return ageLiveHandler(req,res);
});

// Private production staging. No Kai secret or access to the main social
// database via Admin SDK. The active-account probe runs as the member.
async function verifyEnrollmentAccount(token,appToken,pilot=false){
    const check=await getAppCheck(app).verifyToken(appToken);
    if(pilot&&check.appId!=='1:97040838158:web:47070af0ff42a9817fd65f')return null;
    const decoded=await getAuth(app).verifyIdToken(token).catch(()=>null);
    if(pilot&&!pilotMember(decoded?.uid,enrollmentPilotMembers.value()))return null;
    if(!decoded||!firebaseWebKey.value())return null;
    const lookup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(firebaseWebKey.value()),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(10000),redirect:'error'
    });
    if(!lookup.ok)return null;
    const records=(await lookup.json()).users;
    if(!Array.isArray(records)||records.length!==1)return null;
    const account=accountFromSelfLookup(decoded,records[0]);
    if(!account)return null;
    // Own closure request lookup is allowed by current rules to an active
    // authenticated account, regardless of age grant. Do not read its body.
    const response=await fetch(firestoreRoot+'/accountClosureRequests/'+account.uid,{
      headers:{Authorization:'Bearer '+token,'X-Firebase-AppCheck':appToken},
      signal:AbortSignal.timeout(10000),redirect:'error'
    });
    return response.status===200||response.status===404?{...account,active:true}:null;
  }
const enrollmentPilotMembers=defineString('HOBBYHUB_ENROLLMENT_PILOT_UIDS',{default:''});
export const hobbyHubEnrollmentPilot=onRequest({
  region,serviceAccount:'hobbyhub-age-enrollment@'+project+'.iam.gserviceaccount.com',
  invoker:'public',cors:['https://www.hobbyhub.app.br'],timeoutSeconds:30,maxInstances:1,minInstances:0
},liveEnrollmentHandler({
  enabled:()=>Boolean(enrollmentPilotMembers.value()),
  verify:(token,appToken)=>verifyEnrollmentAccount(token,appToken,true),
  serviceFor:()=>createPilotEnrollmentService(getFirestore(app,'hobbyhub-age-enrollment'),enrollmentPilotMembers.value())
}));

const enrollmentHandler=liveEnrollmentHandler({
  enabled:()=>ageEnrollmentEnabled.value(),
  verify:verifyEnrollmentAccount,
  serviceFor:()=>createLiveEnrollmentService({
    enabled:()=>ageEnrollmentEnabled.value(),
    store:createLiveEnrollmentStore(getFirestore(app,'hobbyhub-age-enrollment'),project)
  })
});
export const hobbyHubAgeEnrollment=onRequest({
  region,serviceAccount:'hobbyhub-age-enrollment@'+project+'.iam.gserviceaccount.com',
  invoker:'private',cors:['https://www.hobbyhub.app.br'],timeoutSeconds:30,maxInstances:1,minInstances:0
},enrollmentHandler);

const syncLiveAgeGrant=createAgeGrantSynchronizer(getFirestore(app,'hobbyhub-age-live'),getFirestore(app),{
  permitted:permittedLiveAge
});
export const syncAgeAccessGrant=onDocumentWritten({
  region,database:'hobbyhub-age-live',
  document:'artifacts/'+project+'/ageAssuranceLive/{uid}',
  serviceAccount:'hobbyhub-age-sync@'+project+'.iam.gserviceaccount.com',
  maxInstances:1,concurrency:1,timeoutSeconds:60,retry:false
},async event=>{
  // Bounded in-process retries rather than a multi-day paid retry loop.
  for(let attempt=0;attempt<3;attempt++){
    try{
      const status=await syncLiveAgeGrant(event.params.uid);
      console.info(JSON.stringify({event:'kai_live_grant_sync',status}));
      return;
    }catch(error){
      if(attempt===2){
        console.error(JSON.stringify({event:'kai_live_grant_sync',status:'failed',code:ageTestErrorCode(error)}));
        throw new Error('Age grant synchronization failed');
      }
      await new Promise(resolve=>setTimeout(resolve,1500*(attempt+1)));
    }
  }
});

// Closed adult-only candidate. Open switches never bypass the explicit allowlist.
function nowAllowed(uid){
 const members=new Set(nowPilotMembers.value().split(',').map(value=>value.trim()).filter(Boolean));
 return !nowAllCommunities.value()&&!nowCommunityOpen.value()&&members.has(uid);
}
const nowAdmitted=createNowAdultAdmission({accessDb:getFirestore(app),projectId:project,allowed:nowAllowed,accountFor:uid=>getAuth(app).getUser(uid)});
function nowServiceFor(groupId){
 if(typeof groupId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(groupId)||groupId!==nowPilotGroup.value()||nowAllCommunities.value()||nowCommunityOpen.value())return null;
 return hobbyHubNowPilot(getFirestore(app,'hobbyhub-now-pilot'),{projectId:project,groupId,accessDb:getFirestore(app),increment:amount=>FieldValue.increment(amount),admitted:nowAdmitted});
}
export const hobbyHubNow = onRequest({
  region, serviceAccount: 'hobbyhub-now@' + project + '.iam.gserviceaccount.com',
  cors: ['https://www.hobbyhub.app.br'], timeoutSeconds: 30, maxInstances: 2
}, monitorMediaAppCheck('now', hobbyHubNowHandler({
  async verify(token) {
    const user=await verifySocialAccess(token);
    return user&&await nowAdmitted(user.uid)?user:null;
  },
  noticesFor:uid=>hobbyHubNowNotices(getFirestore(app,'hobbyhub-now-pilot'),project,uid,Date.now(),nowServiceFor),
  serviceFor:nowServiceFor
}), () => true));
// Diagnostic only; separately deployed after IAM review, disabled by default.
export const hobbyHubPushTest=onRequest({
 region,serviceAccount:'hobbyhub-push-test@'+project+'.iam.gserviceaccount.com',
 cors:['https://www.hobbyhub.app.br'],timeoutSeconds:20,maxInstances:1,concurrency:1,minInstances:0
},monitorMediaAppCheck('push-test',createPushTestHandler({
 enabled:()=>pushTestEnabled.value()===true,
 allowed:uid=>{const members=new Set(pushTestMembers.value().split(',').map(s=>s.trim()).filter(Boolean));return members.size<=5&&members.has(uid);},
 verify:token=>verifySocialAccess(token),
 store:createPushTestStore(getFirestore(app),project),
 send:payload=>getMessaging(app).send(payload)
}),()=>true));
const pushOptions = {
  region, serviceAccount: 'hobbyhub-mobile-push@' + project + '.iam.gserviceaccount.com',
  maxInstances: 2, concurrency: 4, timeoutSeconds: 120
};
const pushRoot = 'artifacts/' + project + '/';
const sendPush = createMobilePushSender(getFirestore(app), getMessaging(app), project,{
  ageAccessEnabled:()=>ageAccessChecksEnabled.value(),
  ageTransitionEnabled:()=>ageTransitionChecksEnabled.value(),
  report:summary=>{if(summary.kind==='direct'||summary.invalid||summary.credentials||summary.transient||summary.other)console.info('mobile-push-result',summary);},
  ageAccessPilotMembers:()=>new Set(kaiLiveMembers.value().split(',').map(value=>value.trim()).filter(Boolean))
});
const runReconnect = createReconnectScheduleHandler({
  db: getFirestore(app),
  projectId: project,
  accountFor: uid => getAuth(app).getUser(uid),
  send: payload => getMessaging(app).sendEachForMulticast(payload),
  enabled: () => reconnectEnabled.value(),
  report: summary => console.info('hobbyhub-reconnect-result', summary)
});
export const hobbyHubReconnect = onSchedule({
  schedule: '0 18 * * 2,4',
  timeZone: 'America/Sao_Paulo',
  region,
  serviceAccount: 'hobbyhub-reconnect@' + project + '.iam.gserviceaccount.com',
  retryCount: 0,
  maxInstances: 1,
  concurrency: 1,
  timeoutSeconds: 120
}, runReconnect);

const pushOnCreate = (path, handler) => onDocumentCreated({ ...pushOptions, document: pushRoot + path }, handler);

export const pushNowMutual = onDocumentWritten({
  ...pushOptions, database:'hobbyhub-now-pilot', document:pushRoot+'nowInboxes/{recipient}', retry:false
}, event => {
  if (!nowPushEnabled.value()) return;
  const members = new Set(nowPilotMembers.value().split(',').map(uid => uid.trim()).filter(Boolean));
  if (nowPushOpen.value()||nowAllCommunities.value()||nowCommunityOpen.value()||members.size!==2)return;
  return deliverNewNowNotices(async message=>{
    const {recipient,actor,matchId,groupId,expiresAt}=message;
    const notice=await validateNowNotice({uid:recipient,entry:{actorId:actor,matchId,groupId,expiresAt,createdAt:Date.now()},serviceFor:nowServiceFor});
    if(notice)await sendPush(message);
  },event.data?.before.data(),event.data?.after.data(),event.params.recipient,members);
});

export const pushDirectMessage = pushOnCreate('dm_threads/{threadId}/messages/{messageId}', event => {
  const data = event.data?.data();
  if (!data || data.deletedAt) return;
  return sendPush({ kind:'direct', actor:data.senderId, threadId:event.params.threadId, tag:'direct-'+event.params.threadId });
});
export const pushPublication = pushOnCreate('public/data/posts/{postId}', event => {
  const data = event.data?.data();
  if (!data) return;
  return sendPush({ kind:data.groupId?'group':'post', actor:data.userId, groupId:data.groupId,
    tag:data.groupId?'group-'+data.groupId:'feed' });
});
export const pushGlobalMessage = pushOnCreate('public/data/messages/{messageId}', event => {
  const data = event.data?.data();
  if (data?.scope !== 'global') return;
  return sendPush({ kind:'global', actor:data.senderId, tag:'global-chat' });
});
export const pushCommunityMessage = pushOnCreate('localChatRooms/{cityId}/messages/{messageId}', event => {
  const data = event.data?.data();
  if (!data) return;
  return sendPush({ kind:'local', actor:data.senderId, cityId:event.params.cityId, tag:'community-chat' });
});
export const pushGroupEvent = pushOnCreate('public/data/events/{eventId}', event => {
  const data = event.data?.data();
  if (!data?.groupId || data.cancelled) return;
  return sendPush({ kind:'group', actor:data.createdBy, groupId:data.groupId, tag:'group-event-'+data.groupId });
});
export const pushGroupEventChange = onDocumentUpdated({...pushOptions,document:pushRoot+'public/data/events/{eventId}'}, event => {
  const before=event.data?.before.data(),after=event.data?.after.data();
  if(!before||!after?.groupId||after.revision===before.revision)return;
  return sendPush({kind:'group',actor:after.createdBy,groupId:after.groupId,tag:'group-event-'+after.groupId});
});

const serviceAccount = 'hobbyhub-private-audio@' + project + '.iam.gserviceaccount.com';
const audioObjects = objects(audioBucketName);
const galleryObjects = objects(galleryBucketName);
const quotaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
async function reserveUploadSlot(storage, uid, dailyLimit) {
  const day = quotaDate.format(new Date());
  for (let slot = 0; slot < dailyLimit; slot++) {
    if (await storage.save('upload-quota/' + day + '/' + uid + '/' + slot, Buffer.from('1'), 'text/plain')) return true;
  }
  return false;
}
export const privateAudio = onRequest({
  region, serviceAccount, cors: ['https://www.hobbyhub.app.br'],
  memory: '256MiB', timeoutSeconds: 30, maxInstances: 2, concurrency: 4
}, monitorMediaAppCheck('audio', privateAudioHandler({
  ...ports, verify:verifySocialAccess, saveAudio: audioObjects.save, deleteAudio: audioObjects.remove,
  reserveAudioUpload: uid => reserveUploadSlot(audioObjects, uid, 10),
  readAudio: path => audioObjects.read(path, audioLimit)
})));

export const privateGallery = onRequest({
  region, serviceAccount: 'hobbyhub-private-gallery@' + project + '.iam.gserviceaccount.com',
  cors: ['https://www.hobbyhub.app.br'], memory: '256MiB',
  timeoutSeconds: 45, maxInstances: 2, concurrency: 2
}, monitorMediaAppCheck('gallery', galleryPilotHandler({
  verify: verifySocialAccess,
  async settings(token) {
    const pilot = pilotSettings(galleryBucketName, galleryPilotParticipants);
    const flag = await readFields('galleryConfig/rollout', token, true);
    return flag?.open?.booleanValue === true && galleryBucketName.value()
      ? { enabled: true, open: true }
      : pilot;
  },
  async readRecord(scope, recordId, token) {
    const fields = await readFields('public/data/' + (scope === 'profile' ? 'members' : 'posts') + '/' + recordId, token);
    return fields && {
      ...Object.fromEntries(['uid', 'userId', 'photoAsset', 'videoAsset'].map(name => [name, fields[name]?.stringValue])),
      groupId: fields.groupId && (fields.groupId.stringValue ?? '')
    };
  },
  async isGroupMember(groupId, uid, token) {
    const fields = await readFields('public/data/groups/' + groupId, token, true);
    return fields?.members?.arrayValue?.values?.some(member => member.stringValue === uid) === true;
  },
  reserveUpload: uid => reserveUploadSlot(galleryObjects, uid, 10),
  ...galleryObjects
}), () => galleryAppCheckEnforced.value()));

