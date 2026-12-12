import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../idade-inscricao-previa.html',import.meta.url),'utf8');
const source=readFileSync(new URL('../idade-inscricao-previa.js',import.meta.url),'utf8');

test('enrollment illustration has no personal fields, no network and begins with rollout off',()=>{
  assert.match(html,/Prévia · dados fictícios/);
  assert.match(html,/Ativação geral desligada/);
  assert.match(html,/não há calendário de lançamento definido/);
  assert.doesNotMatch(html,/<form\b|<input\b|<iframe\b|kai-live\.html/);
  assert.doesNotMatch(source,/\b(fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB)\b/);
  const elements=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
    textContent:'',value:'',events:{},addEventListener(name,fn){this.events[name]=fn;}
  }]));
  const el=id=>elements.get(id);
  el('phase').value='off';el('cohort').value='existing';el('email').value='yes';
  vm.runInNewContext(source,{document:{getElementById:el}});
  assert.equal(el('result-label').textContent,'Sem exigência nova');
  const select=(id,value)=>{el(id).value=value;el(id).events.change();};
  select('phase','notice');assert.equal(el('result-label').textContent,'Aviso prévio');
  select('phase','grace');assert.equal(el('result-label').textContent,'Prazo de adaptação');
  select('cohort','new');assert.equal(el('result-label').textContent,'Inscrição automática simulada');
  select('email','no');assert.equal(el('result-label').textContent,'Confirmação pendente');
  select('cohort','existing');assert.equal(el('result-label').textContent,'Prazo de adaptação');
  select('phase','deadline');assert.equal(el('result-label').textContent,'Confirmação pendente');
  select('email','yes');assert.equal(el('result-label').textContent,'Inscrição automática simulada');
  select('phase','off');assert.equal(el('result-label').textContent,'Sem exigência nova');
});
