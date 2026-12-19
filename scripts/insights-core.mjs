export const METRICS = Object.freeze({
  activation24h: 'Ativação em 24 horas',
  retentionD1: 'Retenção D1',
  retentionD7: 'Retenção D7',
  weeklyActive: 'Membros ativos na semana',
  weeklyParticipation: 'Membros com participação social na semana',
  weeklyConnections: 'Membros com conexão mútua na semana'
});
function exactKeys(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Estrutura inválida.');
  const keys = Object.keys(value);
  if (required.some(k => !Object.hasOwn(value,k)) || keys.some(k => !required.includes(k) && !optional.includes(k))) throw Error('Campos inválidos.');
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
function summarize(pair) {
  if (pair === null || pair === undefined) return { status: 'unavailable' };
  exactKeys(pair,['eligible','members']);
  const {eligible,members} = pair;
  if (!Number.isSafeInteger(eligible) || !Number.isSafeInteger(members) || eligible < 0 || members < 0 || members > eligible) throw Error('Contagem inválida.');
  // Both tails suppressed; not a guarantee of anonymity across repeated reports.
  if (eligible < 10 || members < 5 || eligible - members < 5) return { status: 'suppressed' };
  return { status: 'available', eligible, members, ratePercent: Math.round((members / eligible) * 1000) / 10 };
}
export function buildInsights(input) {
  exactKeys(input,['periodEnd','metrics'],['source']);
  if (!validDate(input.periodEnd)) throw Error('Data inválida.');
  if (input.source !== undefined && !['synthetic','validated-aggregate'].includes(input.source)) throw Error('Origem inválida.');
  exactKeys(input.metrics,[],Object.keys(METRICS));
  return {
    schemaVersion: 1, periodEnd: input.periodEnd, source: input.source ?? 'synthetic',
    metrics: Object.fromEntries(Object.entries(METRICS).map(([key,label])=>[key,{label,...summarize(Object.hasOwn(input.metrics,key)?input.metrics[key]:null)}]))
  };
}
