import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewReport,previewCards,SCENARIOS} from '../previews/insights/data.mjs';
test('synthetic preview computes metrics via existing aggregation and uses distinct scenarios',()=>{
 const a=previewCards(previewReport('balanced')),b=previewCards(previewReport('low'));
 assert.equal(a.length,6);assert.ok(a.every(c=>c.status==='available'));assert.ok(b.every(c=>c.status==='available'));
 for(let i=0;i<a.length;i++)assert.ok(a[i].percent>b[i].percent);
 assert.equal(a.find(c=>c.key==='weeklyActive').percent,75);
});
test('small groups and absent data never render a number or progress',()=>{
 for(const [scenario,status] of [['small','suppressed'],['empty','unavailable']]){
  const cards=previewCards(previewReport(scenario));
  assert.equal(cards.length,6);assert.ok(cards.every(c=>c.status===status&&c.value==='—'&&c.percent===null));
 }
});
test('only predefined synthetic scenarios and no data ingestion',()=>{
 assert.throws(()=>previewReport('production'));
 assert.equal(Object.keys(SCENARIOS).length,4);
 assert.equal(previewReport('balanced').source,'synthetic');
 const html=readFileSync(new URL('../previews/insights/index.html',import.meta.url),'utf8');
 assert.match(html,/Todos os números são fictícios/);
 assert.match(html,/connect-src 'none'/);
 assert.match(html,/brand\/logo\.svg/);
 assert.doesNotMatch(html,/<input|https?:\/\//i);
});
