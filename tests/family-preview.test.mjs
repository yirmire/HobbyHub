import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../familia-previa.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../familia-previa.html',import.meta.url),'utf8');
test('family preview is offline and controls follow the fictional link state',()=>{
  const elements=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
    disabled:false,checked:false,value:'',textContent:'',events:{},
    addEventListener(event,fn){this.events[event]=fn;}
  }]));
  const el=id=>elements.get(id);
  const click=id=>{if(!el(id).disabled)el(id).events.click();};
  vm.runInNewContext(source,{document:{getElementById:el}});
  assert.equal(el('controls').disabled,true);
  assert.equal(el('approve').disabled,true);
  click('invite');
  assert.equal(el('link-state').textContent,'Convite simulado pendente');
  assert.equal(el('controls').disabled,true);
  click('approve');
  assert.equal(el('controls').disabled,false);
  assert.equal(el('community').checked,false);
  assert.equal(el('contacts').checked,false);
  click('expire');
  assert.equal(el('link-state').textContent,'Em revisão simulada');
  assert.match(el('link-hint').textContent,/expirou/);
  assert.equal(el('controls').disabled,true);
  click('revoke');
  assert.equal(el('link-state').textContent,'Vínculo fictício revogado');
  click('reset');
  assert.equal(el('link-state').textContent,'Sem vínculo');
  assert.equal(el('controls').disabled,true);
  assert.doesNotMatch(source,/\b(fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB)\b/);
});
