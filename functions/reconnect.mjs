// Candidate delivery engine. Not exported from index.mjs and not scheduled.
// No reads or sends occur unless the operator explicitly enables a bounded pilot.
import {createHash} from 'node:crypto';
import {validMirroredGrant} from './age-access-policy.mjs';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const DAY=86400000,MAX_MEMBERS=20,MAX_DEVICES=5;
const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const messages={
 Tue:'Que tal reservar um momento para um hobby que você ama?',
 Thu:'Uma boa conversa pode começar com um interesse em comum. Visite a HobbyHub quando quiser.'
};
export function reconnectSlot(now){
 if(!Number.isSafeInteger(now))return null;
 try{
  const p=Object.fromEntries(local.formatToParts(now).map(part=>[part.type,part.value]));
  if(!Object.hasOwn(messages,p.weekday)||p.hour!=='18'||Number(p.minute)>=30)return null;
  return {id:p.year+'-'+p.month+'-'+p.day,body:messages[p.weekday]};
 }catch{return null;}
}
function validConfig(config){
 return config?.enabled===true&&Array.isArray(config.uids)&&config.uids.length<=MAX_MEMBERS&&config.uids.every(uid=>typeof uid==='string'&&ID.test(uid));
}
export function createReconnectRunner({ports,clock=Date.now}){
 for(const key of ['config','eligible','claim','devices','send'])if(typeof ports?.[key]!=='function')throw Error('Missing Reconnect port');
 return async()=>{
  const summary={attempted:0,sent:0,skipped:0,failed:0};
  const slot=reconnectSlot(clock());
  if(!slot)return summary;
  const config=await ports.config();
  if(!validConfig(config))return summary;
  for(const uid of new Set(config.uids)){
   try{
    // No retries. Fresh checks before the claim and again immediately before send.
    if(reconnectSlot(clock())?.id!==slot.id||!await ports.eligible(uid)){summary.skipped++;continue;}
    const devices=await ports.devices(uid);
    if(!Array.isArray(devices)||devices.length>MAX_DEVICES){summary.skipped++;continue;}
    const tokens=[...new Set(devices.filter(token=>typeof token==='string'&&token.length>=32&&token.length<=4096))];
    if(!tokens.length||!await ports.claim(uid,slot.id,clock())){summary.skipped++;continue;}
    const latest=await ports.config();
    if(!validConfig(latest)||!latest.uids.includes(uid)||reconnectSlot(clock())?.id!==slot.id||!await ports.eligible(uid)){summary.skipped++;continue;}
    const current=await ports.devices(uid);
    const valid=Array.isArray(current)&&current.length<=MAX_DEVICES?tokens.filter(token=>current.includes(token)):[];
    if(!valid.length||reconnectSlot(clock())?.id!==slot.id){summary.skipped++;continue;}
    summary.attempted++;
    const response=await ports.send({tokens:valid,notification:{title:'HobbyHub',body:slot.body},webpush:{headers:{TTL:'900'},notification:{tag:'hh-reconnect-'+slot.id,icon:'https://www.hobbyhub.app.br/icon-192.png'},fcmOptions:{link:'https://www.hobbyhub.app.br/'}}});
    if(Number.isInteger(response?.successCount)&&response.successCount>0)summary.sent++;
    else summary.failed++;
   }catch{summary.failed++;}
  }
  return summary;
 };
}
// Production-shaped ports, awaiting IAM review and emulator tests. Uses server
// clock and existing per-account preference, never client-provided age or tokens.
export function reconnectFirestorePorts({db,projectId,accountFor,config,send,clock=Date.now}){
 if(typeof projectId!=='string'||!ID.test(projectId)||typeof accountFor!=='function')throw Error('Invalid ports');
 const root=db.collection('artifacts').doc(projectId);
 const document=path=>db.doc('artifacts/'+projectId+'/'+path);
 return {
  config,send,
  async eligible(uid){
   if(!ID.test(uid))return false;
   const [settings,grant,closed,protectedAge]=await db.getAll(...['public/data/members/'+uid+'/notificationSettings/main','ageAccessGrants/'+uid,'closedAccounts/'+uid,'adolescentProtection/'+uid].map(path=>document(path)));
   if(settings.data()?.pushReconnect!==true||closed.exists||protectedAge.exists||!validMirroredGrant(grant.data(),clock()))return false;
   const account=await accountFor(uid);
   return account?.uid===uid&&account.emailVerified===true&&account.disabled===false&&validMirroredGrant(grant.data(),clock());
  },
  async devices(uid){
   const snapshot=await root.collection('mobilePushDevices').where('uid','==',uid).limit(MAX_DEVICES+1).get();
   if(snapshot.docs.length>MAX_DEVICES)return [];
   const at=clock();
   return snapshot.docs.flatMap(doc=>{
    const data=doc.data(),updated=data?.updatedAt?.toMillis?.(),token=data?.token;
    if(data?.uid!==uid||typeof token!=='string'||token.length<32||token.length>4096||!Number.isFinite(updated)||updated>at||updated<=at-60*DAY||createHash('sha256').update(token).digest('hex')!==doc.id)return [];
    return [token];
   });
  },
  async claim(uid,slot,now){
   if(!ID.test(uid)||reconnectSlot(now)?.id!==slot)return false;
   const ref=root.collection('reconnectAttempts').doc(uid+'_'+slot);
   return db.runTransaction(async tx=>{
    if((await tx.get(ref)).exists)return false;
    tx.create(ref,{attemptedAt:new Date(now),purgeAt:new Date(now+14*DAY)});
    return true;
   });
  }
 };
}

export function createReconnectScheduleHandler({
  db, projectId, accountFor, send, enabled, report = () => {}, clock = Date.now
}){
  const ports = reconnectFirestorePorts({
    db, projectId, accountFor, send, clock,
    config: async () => {
      if(enabled() !== true) return null;
      const snapshot = await db.doc('artifacts/' + projectId + '/reconnectConfig/rollout').get();
      const config = snapshot.data();
      const expiresAt = config?.expiresAt?.toMillis?.();
      if(!validConfig(config) || !Number.isSafeInteger(expiresAt) || expiresAt <= clock()) return null;
      return config;
    }
  });
  const run = createReconnectRunner({ports,clock});
  return async () => {
    if(enabled() !== true) return;
    report(await run());
  };
}
