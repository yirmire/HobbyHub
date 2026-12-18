// Experimental disclosure policy. Synthetic data only; not production authorization.
import {DEMO_PROJECT} from './demo-store.mjs';
const DAY=86400000, FIXTURE=/^fixture-[0-9]{1,6}$/;
function exact(obj,keys){
 return obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
}
function sunday(periodEnd){
 if(typeof periodEnd!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd))throw Error('Invalid period');
 const t=Date.parse(periodEnd+'T00:00:00Z');
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==periodEnd||new Date(t).getUTCDay()!==0||t<Date.UTC(2026,0,1)||t>=Date.UTC(2099,0,1))throw Error('Invalid period');
 return t+3*3600000;
}
function reportWindow(periodEnd,now){
 const end=sunday(periodEnd)+DAY;
 if(!Number.isSafeInteger(now)||now<end||now>=end+7*DAY)throw Error('Outside release window');
}
function bucket(eligible,members){
 if(!Number.isSafeInteger(eligible)||!Number.isSafeInteger(members)||eligible<0||members<0||members>eligible)throw Error('Invalid counts');
 if(eligible<30||members<10||eligible-members<10)return {status:'suppressed'};
 const lower=Math.min(80,Math.floor(members/eligible*5)*20);
 return {status:'available',lowerPercent:lower,upperPercent:lower+20};
}
export function weeklyDisclosure(input,now){
 if(!exact(input,['source','periodEnd','eligible','members'])||input.source!=='synthetic')throw Error('Synthetic only');
 reportWindow(input.periodEnd,now);
 return {version:1,source:'synthetic',periodEnd:input.periodEnd,metric:'weeklyActive',...bucket(input.eligible,input.members)};
}
function validReport(r,periodEnd){
 if(!r||r.version!==1||r.source!=='synthetic'||r.periodEnd!==periodEnd||r.metric!=='weeklyActive')return false;
 const keys=['version','source','periodEnd','metric','status'];
 if(r.status==='suppressed')return exact(r,keys);
 return r.status==='available'&&exact(r,[...keys,'lowerPercent','upperPercent'])&&[0,20,40,60,80].includes(r.lowerPercent)&&r.upperPercent===r.lowerPercent+20;
}
function authorized(p,role){return p?.active===true&&p?.[role]===true;}
export function createDemoDisclosureStore({db,projectId,emulatorHost,now=()=>Date.now()}){
 if(projectId!==DEMO_PROJECT||db?.projectId!==DEMO_PROJECT||!/^127\.0\.0\.1:\d{1,5}$/.test(emulatorHost??'')||typeof db.runTransaction!=='function')throw Error('Demo only');
 function refs(uid,period){
  if(typeof uid!=='string'||!FIXTURE.test(uid))throw Error('Fixture only');
  sunday(period);
  return {policy:db.doc('insightsFixturePolicies/'+uid),release:db.doc('insightsFixtureReleases/'+period)};
 }
 return {
  // uid must originate from a trusted fixture operator, never an HTTP body.
  async publish(uid,input){
   const report=weeklyDisclosure(input,now()),r=refs(uid,report.periodEnd);
   return db.runTransaction(async tx=>{
    const p=await tx.get(r.policy);
    if(!p.exists||!authorized(p.data(),'insightsPublisher'))return false;
    const existing=await tx.get(r.release);
    // A period is immutable: no reissue, even after count corrections.
    if(existing.exists)return false;
    tx.create(r.release,report);return true;
   });
  },
  async read(uid,period){
   reportWindow(period,now());const r=refs(uid,period);
   return db.runTransaction(async tx=>{
    const p=await tx.get(r.policy);
    if(!p.exists||!authorized(p.data(),'insightsAdmin'))return null;
    const stored=await tx.get(r.release);
    if(!stored.exists||!validReport(stored.data(),period))return null;
    return stored.data();
   });
  }
 };
}
