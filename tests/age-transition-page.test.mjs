import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('public age transition page describes the current pilot with a conditional announced calendar and no personal data collection',()=>{
  const html=readFileSync(new URL('../seguranca-etaria.html',import.meta.url),'utf8');
  assert.match(html,/piloto restrito/);
  assert.match(html,/Comunicado oficial/);
  for(const date of ['2027-01-11T09:00:00-03:00','2027-01-25T09:00:00-03:00','2027-02-24T09:00:00-03:00'])assert.ok(html.includes(date));
  assert.match(html,/As datas dependem da validação final/);
  assert.match(html,/A exigência geral ainda está em preparação/);
  assert.match(html,/Se você já tem conta/);
  assert.match(html,/Se você ainda não tem conta/);
  assert.match(html,/id="direitos"/);
  assert.match(html,/mailto:hobbyhubsuporte@gmail.com\?subject=Revis/);
  assert.match(html,/mailto:hobbyhubsuporte@gmail.com\?subject=Solicita/);
  assert.doesNotMatch(html,/<script\b|<form\b|<input\b|<iframe\b|kai-live\.html/);
  const serviceWorker=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  assert.match(serviceWorker,/seguranca-etaria\.html/);
  assert.match(serviceWorker,/seguranca-etaria\.css/);
});
