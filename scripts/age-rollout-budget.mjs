import {pathToFileURL} from 'node:url';

// Local planning calculator, no provider requests, state changes or actual bill.
export function estimateKaiCost(sessionIds, brlPerUsd = 6) {
  if (!Number.isSafeInteger(sessionIds) || sessionIds < 0 || sessionIds > Math.floor(Number.MAX_SAFE_INTEGER / 2)) {
    throw new RangeError('Informe a quantidade inteira de IDs de sessão de produção distintos no mês.');
  }
  if (!Number.isFinite(brlPerUsd) || brlPerUsd <= 0) throw new RangeError('Informe uma taxa de câmbio positiva.');
  const included = 10000;
  const billable = Math.max(0, sessionIds - included);
  const usdCents = billable * 2;
  const estimatedBrlCents = Math.round(usdCents * brlPerUsd);
  if (!Number.isSafeInteger(estimatedBrlCents)) throw new RangeError('Estimativa fora do intervalo seguro.');
  const review = sessionIds >= 9500 ? '95%+' : sessionIds >= 8500 ? '85%+' : sessionIds >= 7000 ? '70%+' : 'normal';
  return {sessionIds, included, billable, usdCents, estimatedBrlCents, brlPerUsd, review};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length < 3 || process.argv.length > 4 || !/^\d+$/.test(process.argv[2])) throw new Error('Uso: node scripts/age-rollout-budget.mjs <IDs distintos no mês> [BRL por USD]');
    const result = estimateKaiCost(Number(process.argv[2]), process.argv[3] === undefined ? 6 : Number(process.argv[3]));
    console.log(JSON.stringify({...result, estimateOnly: true, excludes: 'Firebase, impostos, taxas e cobranças contratuais adicionais'}, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
