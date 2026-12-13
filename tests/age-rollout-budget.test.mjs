import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateKaiCost} from '../scripts/age-rollout-budget.mjs';

test('Kai: faixa incluída e cobrança somente das sessões excedentes', () => {
  for (const count of [0, 100, 1000, 9999, 10000]) assert.equal(estimateKaiCost(count).usdCents, 0);
  assert.equal(estimateKaiCost(10001).usdCents, 2);
  assert.equal(estimateKaiCost(10500).usdCents, 1000);
  assert.equal(estimateKaiCost(10500, 6).estimatedBrlCents, 6000);
  assert.equal(estimateKaiCost(15000).usdCents, 10000);
});
test('Kai: sinalização para revisão antes da franquia, sem bloquear usuários', () => {
  for (const [n, expected] of [[6999,'normal'], [7000,'70%+'], [8500,'85%+'], [9500,'95%+'], [11000,'95%+']]) {
    assert.equal(estimateKaiCost(n).review, expected);
  }
});
test('Kai: recusa valores inválidos e estimativas fora do intervalo seguro', () => {
  for (const n of [-1, 2.1, NaN, Infinity, '5', Number.MAX_SAFE_INTEGER]) assert.throws(() => estimateKaiCost(n), RangeError);
  for (const fx of [0, -1, NaN, Infinity, '6', 1e20]) assert.throws(() => estimateKaiCost(10001, fx), RangeError);
});
test('Calendário proposto: 14 dias de aviso, 30 de adaptação e margem de 21 dias', () => {
  const day = 86400000;
  const notice = Date.parse('2027-01-11T09:00:00-03:00');
  const cutoff = Date.parse('2027-01-25T09:00:00-03:00');
  const deadline = Date.parse('2027-02-24T09:00:00-03:00');
  const regulatory = Date.parse('2027-03-17T09:00:00-03:00');
  assert.equal((cutoff - notice) / day, 14);
  assert.equal((deadline - cutoff) / day, 30);
  assert.equal((regulatory - deadline) / day, 21);
});
