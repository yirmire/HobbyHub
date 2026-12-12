import test from 'node:test';
import assert from 'node:assert/strict';
import {accountFromAdminRecord,createEnrollmentTestHandler,createEnrollmentTestService,validEnrollmentTestPlan} from '../functions/age-enrollment-test.mjs';

const day=86400000;
const noticeAt=Date.UTC(2027,0,1),newAccountAt=noticeAt+7*day,existingDeadline=noticeAt+30*day;
const plan={environment:'transition-enrollment-test',mode:'scheduled',planId:'fixture-plan',noticeAt,newAccountAt,existingDeadline};
function fixture(){
  let time=newAccountAt,active=true,currentPlan=plan,accountReads=0,transactions=0,writes=0;
  const items=new Map(),closed=new Set();
  const record=(uid,createdAt,emailVerified=true,disabled=false)=>({uid,emailVerified,disabled,metadata:{creationTime:new Date(createdAt).toUTCString()}});
  const accounts=new Map([
    ['existing',record('existing',noticeAt-day)],['new',record('new',newAccountAt)],['unverified',record('unverified',newAccountAt,false)],
    ['disabled',record('disabled',newAccountAt,true,true)],['mismatch',record('different',newAccountAt)]
  ]);
  let prior=Promise.resolve();
  const store={environment:'transition-enrollment-test',transaction(fn){
    transactions++;
    const task=prior.then(async()=>{
      const pending=new Map();
      const result=await fn({readPlan:async()=>currentPlan,isClosed:async uid=>closed.has(uid),
        readEnrollment:async uid=>items.get(uid),createEnrollment:(uid,value)=>{
          assert.equal(items.has(uid),false);assert.equal(pending.has(uid),false);pending.set(uid,value);
        }});
      for(const [uid,value] of pending){items.set(uid,value);writes++;}
      return result;
    });
    prior=task.catch(()=>{});
    return task;
  }};
  const readAccount=async uid=>{accountReads++;return accounts.get(uid);};
  const service=createEnrollmentTestService({store,readAccount,enabled:()=>active,now:()=>time});
  return {service,store,items,closed,accounts,readAccount,setTime:at=>{time=at;},setPlan:p=>{currentPlan=p;},
    setEnabled:flag=>{active=flag;},counts:()=>({accountReads,transactions,writes})};
}

test('enrollment rehearsal is off by default and refuses live storage or live plans',async()=>{
  const f=fixture();
  const defaultOff=createEnrollmentTestService({store:f.store,readAccount:f.readAccount});
  assert.deepEqual(await defaultOff('new','ensure'),{previewOnly:true,state:'off'});
  assert.deepEqual(f.counts(),{accountReads:0,transactions:0,writes:0});
  f.setEnabled(false);
  assert.equal((await f.service('new','voluntary')).state,'off');
  assert.deepEqual(f.counts(),{accountReads:0,transactions:0,writes:0});
  assert.throws(()=>createEnrollmentTestService({store:{...f.store,environment:'live'},readAccount:f.readAccount}));
  for(const invalid of [{...plan,environment:'live'},{...plan,existingDeadline:newAccountAt},{...plan,grant:true},{...plan,newAccountAt:-1}])
    assert.equal(validEnrollmentTestPlan(invalid),false);
  f.setEnabled(true);f.setPlan({...plan,environment:'live'});
  assert.equal((await f.service('new','ensure')).state,'unavailable');assert.equal(f.counts().writes,0);
});

test('new accounts are enrolled automatically only after the cutoff and repeated requests are idempotent',async()=>{
  const f=fixture();
  const status=await f.service('new','status');
  assert.equal(status.state,'required');assert.equal(status.enrolled,false);assert.equal(f.counts().writes,0);
  const calls=await Promise.all(Array.from({length:8},()=>f.service('new','ensure')));
  assert.ok(calls.every(r=>r.required&&r.enrolled&&r.previewOnly));
  assert.equal(f.counts().writes,1);
  const stored=f.items.get('new');
  assert.deepEqual(stored,{uid:'new',environment:'transition-enrollment-test',planId:'fixture-plan',accountCreatedAt:newAccountAt,
    cohort:'new',requiredAt:newAccountAt,enrolledAt:newAccountAt,source:'automatic',state:'awaiting-age'});
  assert.doesNotMatch(JSON.stringify(stored),/grant|sessionId|dateOfBirth|verified_adult/);
  f.setPlan({...plan,planId:'new-plan'});
  assert.equal((await f.service('new','ensure')).state,'review');
  assert.deepEqual(f.items.get('new'),stored);
});

test('existing members retain the grace window, optional enrollment and automatic enrollment at the deadline',async()=>{
  const f=fixture();
  f.setTime(noticeAt-1);assert.equal((await f.service('existing','ensure')).state,'not-open');
  f.setTime(noticeAt);assert.equal((await f.service('existing','ensure')).state,'notice');
  f.setTime(newAccountAt);const grace=await f.service('existing','ensure');
  assert.deepEqual(grace,{previewOnly:true,state:'grace',cohort:'existing',requiredAt:existingDeadline,required:false,enrolled:false});
  f.setTime(existingDeadline-1);assert.equal((await f.service('existing','ensure')).enrolled,false);
  assert.equal(f.counts().writes,0);
  assert.equal((await f.service('existing','voluntary')).enrolled,true);
  assert.equal(f.items.get('existing').source,'voluntary');
  f.setTime(existingDeadline);
  const later=await f.service('existing','ensure');assert.equal(later.required,true);assert.equal(later.enrolled,true);
  assert.equal(f.counts().writes,1);
  const g=fixture();g.setTime(existingDeadline);
  assert.equal((await g.service('existing','ensure')).enrolled,true);
  assert.equal(g.items.get('existing').source,'automatic');
});

test('server identity, confirmed email, active account and trusted metadata are required for enrollment',async()=>{
  const f=fixture();
  for(const [uid,state] of [['unverified','confirm-email'],['disabled','support-only'],['mismatch','unavailable'],['missing','unavailable']]){
    assert.equal((await f.service(uid,'ensure')).state,state);
  }
  f.closed.add('new');assert.equal((await f.service('new','ensure')).state,'support-only');
  assert.equal(f.counts().writes,0);
  assert.equal(accountFromAdminRecord({uid:'new',emailVerified:true,disabled:false,creationTime:new Date(newAccountAt).toUTCString()},'new'),null);
  assert.equal(accountFromAdminRecord({...f.accounts.get('new'),metadata:{creationTime:'bad-date'}},'new'),null);
  const handler=createEnrollmentTestHandler({verify:async req=>req.identity,service:f.service});
  f.closed.delete('new');
  const identity={uid:'new',appCheck:true};
  for(const body of [{action:'ensure',uid:'existing'},{action:'ensure',createdAt:noticeAt},{action:'ensure',verified:true}]){
    assert.equal((await handler({method:'POST',body,identity})).status,400);
  }
  assert.equal((await handler({method:'POST',body:{action:'ensure'},identity:{...identity,appCheck:false}})).status,403);
  assert.equal((await handler({method:'GET',body:{action:'ensure'},identity})).status,400);
  assert.equal(f.counts().writes,0);
  assert.equal((await handler({method:'POST',body:{action:'ensure'},identity})).body.enrolled,true);
  assert.equal(f.items.has('existing'),false);assert.equal(f.items.has('new'),true);
});

test('forged or conflicting records never unlock or overwrite a registration',async()=>{
  const f=fixture();await f.service('new','ensure');
  const original=f.items.get('new');
  f.items.set('new',{...original,state:'verified_adult_live'});
  assert.equal((await f.service('new','ensure')).state,'review');
  f.items.set('new',{...original,uid:'existing'});
  assert.equal((await f.service('new','ensure')).state,'review');
  f.items.set('new',{...original,extra:true});
  assert.equal((await f.service('new','ensure')).state,'review');
  assert.equal(f.counts().writes,1);
  f.setPlan({environment:'transition-enrollment-test',mode:'off'});
  assert.equal((await f.service('new','ensure')).state,'off');
  assert.equal(f.counts().writes,1);
});
