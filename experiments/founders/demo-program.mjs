// Founders governance rehearsal. Synthetic identifiers only; no production storage or UI.
export const HISTORICAL_CAP=50; // provisional: revoked slots are not reused
const FIXTURE=/^fixture-[0-9]{1,6}$/;
function fixture(uid){if(typeof uid!=='string'||!FIXTURE.test(uid))throw Error('Synthetic member only');return uid;}
function shape(obj,keys){return obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));}
export function createFoundersDemo({source,operators,eligible}){
 if(source!=='synthetic'||!Array.isArray(operators)||typeof eligible!=='function')throw Error('Synthetic rehearsal only');
 const admins=new Set(operators.map(fixture)),invites=new Map(),grants=new Map();
 const operator=uid=>admins.has(fixture(uid))&&eligible(uid)===true;
 const admitted=uid=>eligible(fixture(uid))===true;
 return Object.freeze({
  invite(actor,target){
   if(!operator(actor)||!admitted(target)||actor===target||grants.has(target))return false;
   if(!invites.has(target))invites.set(target,'pending');
   return true;
  },
  // actor is derived from a trusted synthetic session, not a user-supplied target.
  accept(actor,request){
   if(!shape(request,[])||!admitted(actor)||invites.get(actor)!=='pending')return false;
   invites.set(actor,'accepted');return true;
  },
  grant(actor,target){
   if(!operator(actor)||!admitted(target)||actor===target)return false;
   const current=grants.get(target);
   if(current)return current.active;
   if(invites.get(target)!=='accepted'||grants.size>=HISTORICAL_CAP)return false;
   grants.set(target,{active:true,visible:false});return true;
  },
  visibility(actor,request){
   if(!shape(request,['visible'])||typeof request.visible!=='boolean'||!admitted(actor))return false;
   const record=grants.get(actor);
   if(!record?.active)return false;
   grants.set(actor,{active:true,visible:request.visible});return true;
  },
  revoke(actor,target){
   if(!operator(actor)||actor===target)return false;
   fixture(target);const record=grants.get(target);
   if(!record)return false;
   grants.set(target,{active:false,visible:false});return true;
  },
  // Public projection carries no UID, grant date, invitation state or reason.
  projection(target){
   const record=grants.get(fixture(target));
   return record?.active&&record.visible&&admitted(target)?{founder:true}:{};
  }
 });
}
