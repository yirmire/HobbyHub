import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateSynthetic} from '../scripts/insights-aggregate.mjs';
const D=86400000, start=Date.parse('2026-12-17T03:00:00Z'),end=start+D;
const fixture=()=>({source:'synthetic',periodEnd:'2026-12-17',coverageStart:start-8*D,coverageEnd:end,members:Array.from({length:20},(_,i)=>({id:'fixture-'+i,eligibleFrom:start-10*D,eligibleUntil:end,firstSocialAt:start-D+3600000})),events:[]});
const event=(i,type,at=start+7200000)=>({id:'fixture-'+i,type,at});
test('D1 and weekly access deduplicate events; activation counts actions before 24h',()=>{
 const f=fixture();
 for(let i=0;i<10;i++)f.events.push(event(i,'access'),event(i,'access'),event(i,'post',start),event(i,'comment',start));
 const r=aggregateSynthetic(f).metrics;
 assert.equal(r.retentionD1.ratePercent,50);
 assert.equal(r.activation24h.ratePercent,50);
 assert.equal(r.weeklyParticipation.ratePercent,50);
 assert.equal(r.weeklyActive.status,'suppressed'); // everyone first accessed this week
});
test('D7 respects civil day and excludes day outside target',()=>{
 const f=fixture();for(const m of f.members)m.firstSocialAt=start-7*D+3600000;
 for(let i=0;i<10;i++)f.events.push(event(i,'access',start),event(i+10,'access',start-1));
 assert.equal(aggregateSynthetic(f).metrics.retentionD7.ratePercent,50);
});
test('mutual connections count both participants once',()=>{
 const f=fixture();for(let i=0;i<10;i+=2){const e={...event(i,'mutual'),peer:'fixture-'+(i+1)};f.events.push(e,e);}
 assert.equal(aggregateSynthetic(f).metrics.weeklyConnections.ratePercent,50);
});
test('rejects incomplete coverage, duplicate members and ineligible events',()=>{
 for(const modify of [f=>f.coverageStart=start, f=>f.coverageEnd=end-1,f=>f.members.push(f.members[0]),f=>f.events.push(event(0,'access',end)),f=>{f.members[0].eligibleUntil=start;f.events.push(event(0,'access'));},f=>f.events.push({...event(0,'mutual'),peer:'fixture-0'}),f=>f.events.push({...event(0,'access'),email:'fixture'}),f=>f.source='validated-aggregate']) {
 const f=fixture();modify(f);assert.throws(()=>aggregateSynthetic(f));}
});
test('activation uses half-open 24h window and excludes incomplete eligibility',()=>{
 const f=fixture();for(let i=0;i<10;i++)f.events.push(event(i,'post',start+3600000-1));
 for(let i=10;i<20;i++)f.events.push(event(i,'post',start+3600000));
 assert.equal(aggregateSynthetic(f).metrics.activation24h.ratePercent,50);
 for(let i=15;i<20;i++){f.members[i].eligibleUntil=start+1800000;f.events=f.events.filter(e=>e.id!=='fixture-'+i);}
 assert.equal(aggregateSynthetic(f).metrics.activation24h.eligible,15);
});
