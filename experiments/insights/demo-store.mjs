// Experimental adapter. Not imported by production Functions; fixtures only.
const DAY=86400000;
const FIXTURE=/^fixture-[0-9]{1,6}$/;
const PROJECT='demo-hobbyhub-insights';
export const DEMO_PROJECT=PROJECT;
export const RETENTION_DAYS=30; // proposal, not an approved production policy
function dayKey(ms) {
  if(!Number.isSafeInteger(ms)||ms<Date.UTC(2026,0,1)||ms>=Date.UTC(2099,0,1))throw Error('Invalid clock');
  return new Date(ms-3*3600000).toISOString().slice(0,10);
}
function allowed(p) {return p?.pilot===true&&p?.socialAllowed===true&&p?.active===true&&p?.adultVerified===true;}
function admin(p) {return p?.active===true&&p?.insightsAdmin===true;}
function shape(obj,keys) {
 return obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
}
// Firestore Admin-like port: caller must use a demo-only app and the local emulator.
// The configuration guard is defense in depth, not proof of network isolation.
export function createDemoStore({db,projectId,emulatorHost}) {
 if(projectId!==PROJECT||!/^127\.0\.0\.1:[0-9]{1,5}$/.test(emulatorHost??'')||db?.projectId&&db.projectId!==PROJECT)throw Error('Demo emulator only');
 if(!db||typeof db.runTransaction!=='function'||typeof db.doc!=='function')throw Error('Invalid store');
 const root='insightsFixture';
 return {
  async record(uid,at) {
   if(!FIXTURE.test(uid))throw Error('Fixture only');
   const day=dayKey(at);
   const policy=db.doc(root+'Policies/'+uid);
   const daily=db.doc(root+'Daily/'+uid+'_'+day);
   return db.runTransaction(async tx=>{
    const p=await tx.get(policy);
    if(!p.exists||!allowed(p.data()))return false;
    const current=await tx.get(daily);
    if(!current.exists)tx.create(daily,{day,expiresAt:new Date(at+RETENTION_DAYS*DAY)});
    // Do not disclose whether the daily record already existed.
    return true;
   });
  },
  async mayRead(uid) {
   if(!FIXTURE.test(uid))return false;
   const snapshot=await db.doc(root+'Policies/'+uid).get();
   return snapshot.exists&&admin(snapshot.data());
  }
 };
}
// Auth and App Check are injected verified-server ports. Never trust body claims.
export function createDemoInsightsService({store,verifyIdentity,verifyAppCheck,now=()=>Date.now()}) {
 if(!store||typeof verifyIdentity!=='function'||typeof verifyAppCheck!=='function')throw Error('Invalid service');
 async function identity(credentials) {
  if(!shape(credentials,['idToken','appCheckToken'])||
     typeof credentials.idToken!=='string'||!credentials.idToken||typeof credentials.appCheckToken!=='string'||!credentials.appCheckToken)return null;
  if(await verifyAppCheck(credentials.appCheckToken)!==true)return null;
  const claims=await verifyIdentity(credentials.idToken);
  return claims?.emailVerified===true&&claims?.active===true&&typeof claims.uid==='string'&&FIXTURE.test(claims.uid)?claims.uid:null;
 }
 return {
  async recordAccess(credentials,body) {
   if(!shape(body,[]))return {status:400};
   try {
    const uid=await identity(credentials);
    if(!uid)return {status:403};
    return {status:await store.record(uid,now())?204:403};
   }catch{return {status:503};}
  },
  async authorizeReport(credentials,body) {
   if(!shape(body,[]))return {status:400};
   try{
    const uid=await identity(credentials);
    return {status:uid&&await store.mayRead(uid)?204:403};
   }catch{return {status:503};}
  }
 };
}
