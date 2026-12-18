import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoundersDemo,HISTORICAL_CAP} from '../experiments/founders/demo-program.mjs';
function setup(){
 const disabled=new Set(),program=createFoundersDemo({source:'synthetic',operators:['fixture-0'],eligible:uid=>!disabled.has(uid)});
 return {program,disabled};
}
function enroll(p,id){assert.equal(p.invite('fixture-0',id),true);assert.equal(p.accept(id,{}),true);return p.grant('fixture-0',id);}
test('invitation and acceptance precede grant; public visibility is opt-in',()=>{
 const {program:p}=setup();assert.equal(p.grant('fixture-0','fixture-1'),false);
 assert.equal(p.invite('fixture-0','fixture-1'),true);assert.equal(p.grant('fixture-0','fixture-1'),false);
 assert.equal(p.accept('fixture-1',{}),true);assert.equal(p.grant('fixture-0','fixture-1'),true);
 assert.deepEqual(p.projection('fixture-1'),{});assert.equal(p.visibility('fixture-1',{visible:true}),true);
 assert.deepEqual(p.projection('fixture-1'),{founder:true});
 assert.equal(p.visibility('fixture-1',{visible:false}),true);assert.deepEqual(p.projection('fixture-1'),{});
});
test('rejects self-grant, untrusted operator, forged target and extra fields',()=>{
 const {program:p}=setup();
 assert.equal(p.invite('fixture-1','fixture-2'),false);
 assert.equal(p.invite('fixture-0','fixture-0'),false);
 assert.equal(p.visibility('fixture-1',{visible:true}),false);
 p.invite('fixture-0','fixture-1');
 assert.equal(p.accept('fixture-2',{target:'fixture-1'}),false);
 assert.equal(p.accept('fixture-1',{accepted:true}),false);
 assert.equal(p.grant('fixture-1','fixture-1'),false);
 assert.throws(()=>p.projection('real-user'));
 assert.throws(()=>createFoundersDemo({source:'production',operators:[],eligible:()=>true}));
});
test('historical cap is idempotent and revoked slots are not reused',()=>{
 const {program:p}=setup();
 for(let i=1;i<=HISTORICAL_CAP;i++)assert.equal(enroll(p,'fixture-'+i),true);
 assert.equal(p.grant('fixture-0','fixture-1'),true);
 assert.equal(p.revoke('fixture-0','fixture-1'),true);
 assert.equal(p.grant('fixture-0','fixture-1'),false);
 assert.equal(enroll(p,'fixture-51'),false);
});
test('revocation and loss of eligibility hide projection without granting privileges',()=>{
 const {program:p,disabled}=setup();enroll(p,'fixture-1');p.visibility('fixture-1',{visible:true});
 disabled.add('fixture-1');assert.deepEqual(p.projection('fixture-1'),{});
 assert.equal(p.visibility('fixture-1',{visible:true}),false);
 disabled.delete('fixture-1');p.revoke('fixture-0','fixture-1');assert.deepEqual(p.projection('fixture-1'),{});
 assert.equal(p.visibility('fixture-1',{visible:true}),false);
 disabled.add('fixture-0');assert.equal(p.invite('fixture-0','fixture-2'),false);
});
