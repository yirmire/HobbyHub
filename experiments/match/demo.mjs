// Bounded rehearsal. Not part of functions/index.mjs; no HTTP, Auth or production writes.
// IDs and names belong to synthetic fixtures only.
import {validMirroredGrant} from '../../functions/age-access-policy.mjs';
export const MATCH_TOPICS=Object.freeze(['Fotografia','Música','Arte','Games','Tecnologia','Leitura','Gastronomia','Esportes','Viagens','Natureza']);
const ID=/^fixture-[0-9]{1,6}$/;
const valid=uid=>typeof uid==='string'&&ID.test(uid);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const topics=value=>Array.isArray(value)&&value.length>=1&&value.length<=5&&new Set(value).size===value.length&&value.every(h=>MATCH_TOPICS.includes(h));
const DAY=86400000;
export function createMatchDemo({db,project,clock=Date.now}){
 if(project!=='demo-hobbyhub-match'||db?.projectId!==project||!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Isolated demo only');
 const root=db.collection('matchFixture'),control=root.doc('rollout');
 const account=uid=>root.doc('account-'+uid),consent=uid=>root.doc('consent-'+uid);
 const block=(a,b)=>root.doc('block-'+a+'-'+b);
 function pilot(data,at){
  return exact(data,['enabled','uids','until'])&&data.enabled===true&&Array.isArray(data.uids)&&data.uids.length<=20&&new Set(data.uids).size===data.uids.length&&data.uids.every(valid)&&Number.isSafeInteger(data.until)&&data.until>at;
 }
 function adult(data,at){
  return exact(data,['active','emailVerified','protectedAge','grant','name'])&&data.active===true&&data.emailVerified===true&&data.protectedAge===false&&typeof data.name==='string'&&data.name.startsWith('Pessoa fictícia ')&&data.name.length<=60&&validMirroredGrant(data.grant,at);
 }
 function opted(data,at){return exact(data,['topics','until'])&&topics(data.topics)&&Number.isSafeInteger(data.until)&&data.until>at;}
 async function allowed(tx,uid,at){
  const [roll,profile]=await tx.getAll(control,account(uid));
  const config=roll.data(),person=profile.data();
  return pilot(config,at)&&config.uids.includes(uid)&&adult(person,at)?{config,person}:null;
 }
 return Object.freeze({
  // Session actor is a trusted fixture in this rehearsal, not an external request field.
  async join(actor,request){
   if(!valid(actor)||!exact(request,['topics'])||!topics(request.topics))return false;
   return db.runTransaction(async tx=>{
    const at=clock(),gate=await allowed(tx,actor,at);
    if(!gate)return false;
    tx.set(consent(actor),{topics:[...request.topics],until:Math.min(at+7*DAY,gate.config.until)});return true;
   });
  },
  // Withdrawal must work even after expiry, closed account or disabled pilot.
  async leave(actor,request){
   if(!valid(actor)||!exact(request,[]))return false;
   await consent(actor).delete();return true;
  },
  async suggest(actor,request){
   if(!valid(actor)||!exact(request,[]))return {status:'unavailable',suggestions:[]};
   return db.runTransaction(async tx=>{
    const at=clock(),gate=await allowed(tx,actor,at);
    if(!gate)return {status:'unavailable',suggestions:[]};
    const mine=(await tx.get(consent(actor))).data();
    if(!opted(mine,at))return {status:'unavailable',suggestions:[]};
    const peers=gate.config.uids.filter(uid=>uid!==actor);
    if(!peers.length)return {status:'available',suggestions:[]};
    // One consistent transactional snapshot; no arbitrary collection scan.
    const snaps=await tx.getAll(...peers.flatMap(uid=>[account(uid),consent(uid),block(actor,uid),block(uid,actor)]));
    const suggestions=[];
    for(let i=0;i<peers.length;i++){
     const [profile,choice,outgoing,incoming]=snaps.slice(i*4,i*4+4),person=profile.data(),selected=choice.data();
     if(outgoing.exists||incoming.exists||!adult(person,at)||!opted(selected,at))continue;
     const shared=MATCH_TOPICS.filter(h=>mine.topics.includes(h)&&selected.topics.includes(h));
     if(shared.length)suggestions.push({uid:peers[i],name:person.name,shared});
    }
    suggestions.sort((a,b)=>b.shared.length-a.shared.length||a.uid.localeCompare(b.uid));
    // No private topic list, age proof, block state, score, status or location exposed.
    return {status:'available',suggestions:suggestions.slice(0,5)};
   });
  }
 });
}
