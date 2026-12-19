import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInsights,METRICS} from '../scripts/insights-report.mjs';
const input = (metrics,extra={})=>({periodEnd:'2026-12-17',metrics,...extra});
test('computes ratio and distinguishes missing data',()=>{
  const r=buildInsights(input({retentionD7:{eligible:30,members:11}}));
  assert.deepEqual(r.metrics.retentionD7,{label:METRICS.retentionD7,status:'available',eligible:30,members:11,ratePercent:36.7});
  assert.equal(r.source,'synthetic');
  assert.equal(r.metrics.retentionD1.status,'unavailable');
});
test('suppresses small cohorts and both tails without exposing counts',()=>{
  for(const [eligible,members] of [[0,0],[9,5],[20,0],[20,4],[20,16],[20,20]]) {
    const r=buildInsights(input({weeklyActive:{eligible,members}})).metrics.weeklyActive;
    assert.deepEqual(r,{label:METRICS.weeklyActive,status:'suppressed'});
  }
  assert.equal(buildInsights(input({weeklyActive:{eligible:10,members:5}})).metrics.weeklyActive.status,'available');
});
test('missing and null are unavailable, not zero',()=>{
  const r=buildInsights(input({activation24h:null}));
  for(const m of Object.values(r.metrics)) assert.equal(m.status,'unavailable');
});
test('rejects invalid counts and unexpected fields',()=>{
  for(const pair of [{eligible:10,members:11},{eligible:10,members:-1},{eligible:10,members:1.5},{eligible:'10',members:5},{eligible:Infinity,members:5},{eligible:10,members:5,uid:'fixture'},{eligible:Number.MAX_SAFE_INTEGER+1,members:5}]) assert.throws(()=>buildInsights(input({weeklyActive:pair})));
  assert.throws(()=>buildInsights(input({unknown:{eligible:10,members:5}})));
  assert.throws(()=>buildInsights(input({},{email:'fixture'})));
});
test('rejects invalid dates and provenance',()=>{
  for(const date of ['2026-02-30','2026-13-01','17/12/2026',null]) assert.throws(()=>buildInsights(input({},{periodEnd:date})));
  assert.throws(()=>buildInsights(input({},{source:'production'})));
  assert.equal(buildInsights(input({},{source:'validated-aggregate'})).source,'validated-aggregate');
});
