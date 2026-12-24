// Read-only synthetic inventory audit. No deletion, scheduler, storage or production import.
export const DAY=86400000,GRACE=7*DAY,RECHECK=DAY,MAX_BATCH=20;
const ID=/^fixture-asset-[0-9]{6}$/;
const generationPattern=/^[1-9][0-9]{0,30}$/;
const kinds=new Set(['image','video','audio']);
const int=value=>Number.isSafeInteger(value)&&value>=0;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const validId=id=>typeof id==='string'&&ID.test(id);
function validRecord(record){
 return exact(record,['id','kind','generation','bytes','createdAt'])&&validId(record.id)&&kinds.has(record.kind)&&typeof record.generation==='string'&&generationPattern.test(record.generation)&&int(record.bytes)&&int(record.createdAt);
}
function validEvidence(evidence,record,at){
 return exact(evidence,['generation','complete','references','holds','retainedUntil','checkedAt'])&&evidence.generation===record.generation&&evidence.complete===true&&int(evidence.references)&&int(evidence.holds)&&int(evidence.retainedUntil)&&int(evidence.checkedAt)&&evidence.checkedAt===at;
}
export function classify(record,evidence,previous,at){
 const result=status=>({id:validId(record?.id)?record.id:null,status});
 if(!int(at)||!validRecord(record)||record.createdAt>at||!validEvidence(evidence,record,at))return result('review-required');
 if(evidence.holds>0||evidence.retainedUntil>at)return result('retained');
 if(evidence.references>0)return result('linked');
 if(at-record.createdAt<GRACE)return result('grace');
 const observation={generation:record.generation,checkedAt:at};
 const confirmed=exact(previous,['generation','checkedAt'])&&previous.generation===record.generation&&int(previous.checkedAt)&&previous.checkedAt>=record.createdAt+GRACE&&previous.checkedAt<=at-RECHECK;
 return {...result(confirmed?'candidate-for-review':'observe'),observation};
}
// Prior observations are trusted audit fixture inputs, never client fields.
export async function auditBatch({readBatch,previous=new Map(),at,cursor=null}){
 if(typeof readBatch!=='function'||!(previous instanceof Map)||!int(at)||(cursor!==null&&!validId(cursor)))throw Error('Invalid audit request');
 const records=await readBatch({limit:MAX_BATCH,cursor,at});
 if(!Array.isArray(records)||records.length>MAX_BATCH||records.some((item,i)=>!validId(item?.record?.id)||(i&&records[i-1].record.id>=item.record.id)||(cursor&&item.record.id<=cursor)))throw Error('Invalid audit inventory');
 const counts=Object.fromEntries(['review-required','retained','linked','grace','observe','candidate-for-review'].map(s=>[s,0]));
 const observations=new Map(),candidates=[];
 let potentialBytes=0;
 for(const item of records){
  const {record,evidence}=item;
  const outcome=classify(record,evidence,previous.get(record.id),at);
  counts[outcome.status]++;
  if(outcome.observation)observations.set(record.id,outcome.observation);
  if(outcome.status==='candidate-for-review'){
   candidates.push({id:record.id,generation:record.generation,bytes:record.bytes});
   if(!Number.isSafeInteger(potentialBytes+record.bytes))throw Error('Byte total overflow');
   potentialBytes+=record.bytes;
  }
 }
 return {counts,candidates,potentialBytes,observations,nextCursor:records.length===MAX_BATCH?records.at(-1).record.id:null};
}
