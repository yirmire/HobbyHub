import test from 'node:test';
import assert from 'node:assert/strict';
import {auditBatch,classify,DAY,GRACE,MAX_BATCH} from '../experiments/data-governance/audit.mjs';
const at=20*DAY;
const record=(i,extra={})=>({id:'fixture-asset-'+String(i).padStart(6,'0'),kind:'image',generation:'10000000000000001',bytes:100,createdAt:0,...extra});
const evidence=(r,extra={})=>({generation:r.generation,complete:true,references:0,holds:0,retainedUntil:0,checkedAt:at,...extra});
const prev=r=>({generation:r.generation,checkedAt:at-DAY});
test('Conservative classification protects references, holds, retention, grace, unknown and changed generation',()=>{
 const r=record(1);
 for(const [e,want] of [[null,'review-required'],[evidence(r,{complete:false}),'review-required'],[evidence(r,{checkedAt:at-1}),'review-required'],[evidence(r,{generation:'2'}),'review-required'],[evidence(r,{references:1}),'linked'],[evidence(r,{holds:1}),'retained'],[evidence(r,{retainedUntil:at+1}),'retained']])assert.equal(classify(r,e,prev(r),at).status,want);
 const fresh=record(2,{createdAt:at-GRACE+1});assert.equal(classify(fresh,evidence(fresh),null,at).status,'grace');
 assert.equal(classify(r,evidence(r),null,at).status,'observe');
 assert.equal(classify(r,evidence(r),{...prev(r),checkedAt:at-1},at).status,'observe');
 assert.equal(classify(r,evidence(r),{...prev(r),generation:'2'},at).status,'observe');
 assert.equal(classify(r,evidence(r),prev(r),at).status,'candidate-for-review');
});
test('Bounded inventory returns only synthetic review candidates and exact byte totals',async()=>{
 const records=Array.from({length:MAX_BATCH},(_,i)=>{const r=record(i);return {record:r,evidence:evidence(r,i===0?{holds:1}:{})};});
 const previous=new Map(records.map(({record:r})=>[r.id,prev(r)]));
 const out=await auditBatch({at,previous,readBatch:async input=>{assert.deepEqual(input,{limit:20,cursor:null,at});return records;}});
 assert.equal(out.counts.retained,1);assert.equal(out.candidates.length,19);assert.equal(out.potentialBytes,1900);assert.equal(out.nextCursor,records.at(-1).record.id);assert.equal(out.observations.size,19);
 await assert.rejects(()=>auditBatch({at,readBatch:async()=>[records[1],records[0]]}));
 await assert.rejects(()=>auditBatch({at,cursor:records[0].record.id,readBatch:async()=>[records[0]]}));
});
