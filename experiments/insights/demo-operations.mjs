// Operational rehearsal, synthetic only. No production connection or route.
import {DEMO_PROJECT} from './demo-store.mjs';
const FIXTURE=/^fixture-[0-9]{1,6}$/;
const ROLES=new Set(['record','read']);
export function createDemoControl({db,projectId,emulatorHost}){
 if(projectId!==DEMO_PROJECT||db?.projectId!==DEMO_PROJECT||!/^127\.0\.0\.1:\d{1,5}$/.test(emulatorHost??''))throw Error('Demo only');
 return async operation=>{
  if(!ROLES.has(operation))return false;
  const snap=await db.doc('insightsFixtureControl/rollout').get();
  if(!snap.exists)return false;
  const config=snap.data();
  return config?.environment==='synthetic'&&config?.enabled===true&&config?.[operation]===true;
 };
}
export function createDemoOperations({control,gate,store,readReport,now=()=>Date.now()}){
 if(typeof control!=='function'||typeof gate!=='function'||typeof store?.record!=='function'||typeof readReport!=='function')throw Error('Invalid ports');
 async function eligible(credentials,operation){
  if(await control(operation)!==true)return null;
  const user=await gate(credentials);
  if(typeof user?.uid!=='string'||!FIXTURE.test(user.uid))return null;
  return user;
 }
 return {
  async record(credentials,body){
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)return {status:400};
   try{
    const user=await eligible(credentials,'record');
    if(!user||await control('record')!==true)return {status:403};
    return {status:await store.record(user.uid,now())?204:403};
   }catch{return {status:503};}
  },
  async report(credentials,body){
   try{
    const user=await eligible(credentials,'read');
    if(!user)return {status:403};
    const result=await readReport(credentials,body);
    if(await control('read')!==true)return {status:403};
    return result;
   }catch{return {status:503};}
  }
 };
}
