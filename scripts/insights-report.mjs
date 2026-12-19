// Offline report from pre-aggregated counts; no network or identifiers.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { buildInsights } from './insights-core.mjs';
export { buildInsights, METRICS } from './insights-core.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw Error('Uso inválido.');
    const input = JSON.parse(readFileSync(process.argv[2],'utf8'));
    console.log(JSON.stringify(buildInsights(input),null,2));
  } catch {
    console.error('Não foi possível gerar o relatório. Confira o formato em docs/insights-sprint-01.md.');
    process.exitCode = 1;
  }
}
