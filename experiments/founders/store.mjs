// Persistent Founders rehearsal using actual Admin SDK transactions.
// Deliberately bound to an isolated demo project and fixture-only identities.
// Not imported by functions/index.mjs, no HTTP endpoint or production access.
export const FOUNDERS_CAP=50;
const ID=/^fixture-[0-9]{1,6}$/;
const valid=uid=>typeof uid==='string'&&ID.test(uid);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export function createFoundersStore({db,project,operators,eligible}){
 if(project!=='demo-hobbyhub-founders'||db?.projectId!==project||!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')||!Array.isArray(operators)||!operators.every(valid)||typeof eligible!=='function')throw Error('Isolated demo only');
 const admins=new Set(operators);
 const root=db.collection('foundersFixture');
 const counter=root.doc('counter');
 const record=uid=>root.doc('member-'+uid);
 const can=async uid=>valid(uid)&&await eligible(uid)===true;
 const admin=async(uid,target)=>uid!==target&&admins.has(uid)&&await can(uid)&&valid(target);
 return Object.freeze({
  async invite(actor,target){
   if(!await admin(actor,target)||!await can(target))return false;
   return db.runTransaction(async tx=>{
    const ref=record(target),current=(await tx.get(ref)).data();
    if(current)return current.status==='invited'||current.status==='accepted';
    tx.create(ref,{status:'invited',visible:false});return true;
   });
  },
  async accept(actor,request){
   if(!exact(request,[])||!await can(actor))return false;
   return db.runTransaction(async tx=>{
    const ref=record(actor),current=(await tx.get(ref)).data();
    if(current?.status==='accepted')return true;
    if(current?.status!=='invited')return false;
    tx.update(ref,{status:'accepted'});return true;
   });
  },
  async grant(actor,target){
   if(!await admin(actor,target)||!await can(target))return false;
   return db.runTransaction(async tx=>{
    const ref=record(target),[member,tally]=await tx.getAll(ref,counter);
    const status=member.data()?.status,count=tally.exists?tally.data()?.issued:0;
    if(status==='granted')return true;
    if(status!=='accepted'||!Number.isSafeInteger(count)||count<0||count>=FOUNDERS_CAP)return false;
    tx.set(counter,{issued:count+1});tx.update(ref,{status:'granted',visible:false});return true;
   });
  },
  async visibility(actor,request){
   if(!exact(request,['visible'])||typeof request.visible!=='boolean'||!valid(actor)||(request.visible&&!await can(actor)))return false;
   return db.runTransaction(async tx=>{
    const ref=record(actor),current=(await tx.get(ref)).data();
    if(current?.status!=='granted')return false;
    tx.update(ref,{visible:request.visible});return true;
   });
  },
  async revoke(actor,target){
   if(!await admin(actor,target))return false;
   return db.runTransaction(async tx=>{
    const ref=record(target),current=(await tx.get(ref)).data();
    if(current?.status==='revoked')return true;
    if(!current)return false;
    tx.update(ref,{status:'revoked',visible:false});return true;
   });
  },
  // No public collection or materialized projection. Recheck before returning.
  async projection(uid){
   if(!await can(uid))return {};
   const current=(await record(uid).get()).data();
   return current?.status==='granted'&&current.visible===true&&await can(uid)?{founder:true}:{};
  }
 });
}
