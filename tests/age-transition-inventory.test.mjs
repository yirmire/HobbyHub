import test from 'node:test';
import assert from 'node:assert/strict';
import {proposedPlan,assessGraceInventory,collectPages} from '../scripts/age-transition-inventory.mjs';
import {prepareGraceMarker} from '../scripts/age-transition-grace.mjs';
const now=proposedPlan.newAccountAt+1000;
const user=(localId,createdAt=proposedPlan.newAccountAt-1,extra={})=>({localId,createdAt:String(createdAt),emailVerified:true,...extra});
const assess=(accounts,extra={})=>assessGraceInventory({first:accounts,second:accounts,closedFirst:[],closedSecond:[],markers:[],now,...extra});
test('inventory respects exact cutoff and excludes disabled/closed accounts',()=>{
 const rows=[user('old'),user('new',proposedPlan.newAccountAt),user('disabled',undefined,{disabled:true}),user('closed'),user('email',undefined,{emailVerified:false})];
 const result=assess(rows,{closedFirst:['closed'],closedSecond:['closed']});
 assert.equal(result.accounts,5);assert.equal(result.preCutoffEligible,2);assert.equal(result.postCutoff,1);
 assert.equal(result.closed,1);assert.equal(result.disabled,1);assert.equal(result.emailUnconfirmed,1);assert.equal(result.missingMarkers,2);
 assert.equal(result.coverageComplete,false);assert.equal(result.activationAuthorized,false);
 assert.doesNotMatch(JSON.stringify(result),/"old"|"closed"\s*:\s*["]/);
});
test('stable complete marker coverage is still only a review and cannot authorize activation',()=>{
 const record=user('old');
 const marker=prepareGraceMarker(proposedPlan,record.localId,record,now);
 const result=assess([record],{markers:[['old',marker]]});
 assert.equal(result.coverageComplete,true);assert.equal(result.canEstablishCurrentCoverage,true);
 assert.equal(result.activationAuthorized,false);
 const before=proposedPlan.newAccountAt-1;
 const earlier=assess([record],{now:before,markers:[['old',marker]]});
 assert.equal(earlier.coverageComplete,true);assert.equal(earlier.canEstablishCurrentCoverage,false);
});
test('forged, stale and orphan markers cannot establish coverage',()=>{
 const record=user('old');const marker=prepareGraceMarker(proposedPlan,'old',record,now);
 for(const altered of [{...marker,accountCreatedAt:marker.accountCreatedAt-1},{...marker,planId:'other'},{...marker,validUntil:marker.validUntil+1},{...marker,uid:'other'},{...marker,unexpected:true}]){
  assert.equal(assess([record],{markers:[['old',altered]]}).invalidMarkers,1);
 }
 assert.equal(assess([record],{markers:[['missing',marker]]}).unexpectedMarkers,1);
});
test('concurrent account or closure changes invalidate a snapshot',()=>{
 const record=user('old');const marker=prepareGraceMarker(proposedPlan,'old',record,now);
 for(const delta of [{second:[record,user('new',proposedPlan.newAccountAt)]},{second:[{...record,disabled:true}]},{closedSecond:['old']},{markersSecond:[]}])
  assert.equal(assess([record],{markers:[['old',marker]],...delta}).stable,false);
});
test('invalid metadata, duplicate identities or unexpected time fail closed',()=>{
 assert.throws(()=>assess([user('x'),user('x')]));
 assert.throws(()=>assess([user('x',now+1)]));
 assert.throws(()=>assess([{localId:'x',createdAt:'not-time'}]));
 assert.throws(()=>assess([user('x')],{now:proposedPlan.existingDeadline}));
});
test('paginated read includes all pages and rejects loops/truncation',async()=>{
 const seen=[];
 const result=await collectPages(async token=>{seen.push(token);return token===''?{items:[1],nextPageToken:'next'}:{items:[2]};});
 assert.deepEqual(result,[1,2]);assert.deepEqual(seen,['','next']);
 await assert.rejects(()=>collectPages(async()=>({items:[],nextPageToken:'repeat'})));
 await assert.rejects(()=>collectPages(async()=>({items:[1,2]}),{maxItems:1}));
 await assert.rejects(()=>collectPages(async()=>({items:[],nextPageToken:'next'}),{maxPages:1}));
});
