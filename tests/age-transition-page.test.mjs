import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('public age transition page describes the current pilot without collecting data or announcing a deadline',()=>{
  const html=readFileSync(new URL('../seguranca-etaria.html',import.meta.url),'utf8');
  assert.match(html,/piloto restrito/);
  assert.match(html,/A data da ampliação ainda não foi definida/);
  assert.match(html,/não representam novas regras de cadastro em vigor/);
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
