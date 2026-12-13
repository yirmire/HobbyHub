import {createLiveEnrollmentService} from './age-enrollment-live.mjs';
import {validPendingEnrollment} from './age-enrollment-bridge.mjs';

const plan = Object.freeze({
  environment:'transition-enrollment-live', mode:'scheduled', planId:'private-entry-dec2026',
  noticeAt:Date.parse('2026-12-13T00:00:00-03:00'),
  newAccountAt:Date.parse('2027-01-11T09:00:00-03:00'),
  existingDeadline:Date.parse('2027-02-24T09:00:00-03:00')
});

export function pilotMember(uid, configuration){
  const ids = String(configuration).split(',');
  return ids.length===2 && new Set(ids).size===2 &&
    ids.every(id=>/^[A-Za-z0-9_-]{1,128}$/.test(id)) && ids.includes(uid);
}

export function createPilotEnrollmentService(db, members, now=Date.now){
  if(db.databaseId!=='hobbyhub-age-enrollment')throw Error('Invalid pilot store');
  const root=db.collection('artifacts').doc('hubbyhub-98c71');
  const entries=root.collection('ageEnrollmentPilot');
  const enabled=()=>now()>=plan.noticeAt && now()<plan.newAccountAt;
  const enroll=createLiveEnrollmentService({now,enabled,store:{
    environment:plan.environment,
    transaction:(uid,work)=>db.runTransaction(tx=>work({
      readPlan:async()=>plan,
      readEnrollment:async()=>(await tx.get(entries.doc(uid))).data(),
      createEnrollment:entry=>{
        if(!enabled()||entry.source!=='voluntary')throw Error('Pilot closed');
        tx.create(entries.doc(uid),entry);
      }
    }))
  }});
  return async (account,action)=>{
    if(!pilotMember(account?.uid,members)||account.emailVerified!==true||
       account.active!==true||account.createdAt>=plan.noticeAt||!enabled()||
       !['voluntary','status'].includes(action))return {state:'unavailable'};
    const result=await enroll(account,action);
    if(result.state!=='notice'||!result.enrolled)return {state:result.state};
    const saved=(await entries.doc(account.uid).get()).data();
    if(!enabled()||saved?.accountCreatedAt!==account.createdAt||
       !validPendingEnrollment(plan,saved,account.uid,now()))return {state:'review'};
    return {state:'pilot_enrolled'};
  };
}
