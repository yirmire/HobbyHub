import {createHash} from 'node:crypto';
const uidPattern=/^[A-Za-z0-9_-]{1,128}$/;
const devicePattern=/^[a-f0-9]{64}$/;
const WINDOW=3600000;
const DAY=86400000;
export function createPushTestHandler({enabled,allowed,verify,store,send,clock=Date.now}){
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const reply=(code,status)=>res.status(code).json({status});
  if(req.method!=='POST')return reply(405,'unavailable');
  try{
   if(enabled()!==true)return reply(404,'unavailable');
   const token=req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
   if(!token)return reply(401,'unavailable');
   const body=req.body;
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!Object.hasOwn(body,'deviceId')||typeof body.deviceId!=='string'||!devicePattern.test(body.deviceId))return reply(400,'unavailable');
   const user=await verify(token),uid=user?.uid;
   if(typeof uid!=='string'||!uidPattern.test(uid)||allowed(uid)!==true)return reply(403,'unavailable');
   const now=clock();
   const target=await store.claim(uid,body.deviceId,now);
   if(target?.status==='limited')return reply(429,'limited');
   if(target?.status!=='ready')return reply(403,'unavailable');
   if(enabled()!==true||allowed(uid)!==true||!await store.stillAllowed(uid,body.deviceId,target.token,clock()))return reply(403,'unavailable');
   // Only the registered device of this verified account; no arbitrary body.
   await send({token:target.token,notification:{title:'HobbyHub',body:'Aviso remoto de teste. Se você recebeu esta mensagem, o envio chegou ao aparelho.'},webpush:{headers:{TTL:'120'},notification:{tag:'hobbyhub-remote-push-test',icon:'https://www.hobbyhub.app.br/icon-192.png'},fcmOptions:{link:'https://www.hobbyhub.app.br/?notificacoes=1'}}});
   return reply(200,'accepted');
  }catch{return reply(503,'unavailable');}
 };
}
export function createPushTestStore(db,project){
 const document=path=>db.doc('artifacts/'+project+'/'+path);
 const device=id=>document('mobilePushDevices/'+id);
 const closure=uid=>document('closedAccounts/'+uid);
 function tokenFor(snapshot,uid,id,now){
  const data=snapshot.data(),value=data?.token,updated=data?.updatedAt?.toMillis?.();
  if(data?.uid!==uid||typeof value!=='string'||value.length<32||value.length>4096||!Number.isFinite(updated)||updated>now||updated<=now-60*DAY||createHash('sha256').update(value).digest('hex')!==id)return null;
  return value;
 }
 return {
  async claim(uid,id,now){
   if(typeof uid!=='string'||!uidPattern.test(uid)||typeof id!=='string'||!devicePattern.test(id)||!Number.isSafeInteger(now))return {status:'unavailable'};
   const rate=document('pushTestAttempts/'+uid);
   return db.runTransaction(async tx=>{
    const [record,closed,attempt]=await tx.getAll(device(id),closure(uid),rate);
    const value=tokenFor(record,uid,id,now);
    if(closed.exists||!value)return {status:'unavailable'};
    const last=attempt.data()?.attemptedAt;
    if(attempt.exists&&(!Number.isSafeInteger(last)||now-last<WINDOW))return {status:'limited'};
    tx.set(rate,{attemptedAt:now,purgeAt:new Date(now+7*DAY)});
    return {status:'ready',token:value};
   });
  },
  async stillAllowed(uid,id,token,now){
   const [record,closed]=await db.getAll(device(id),closure(uid));
   return !closed.exists&&tokenFor(record,uid,id,now)===token;
  }
 };
}
