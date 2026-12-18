import { aggregateSynthetic } from '../../scripts/insights-aggregate.mjs';

const DAY=86400000, start=Date.parse('2026-12-17T03:00:00Z'), end=start+DAY, week=end-7*DAY;
export const SCENARIOS=Object.freeze({
  balanced:'Comunidade em crescimento',
  low:'Baixa participação',
  small:'Amostra reduzida',
  empty:'Sem dados'
});
export function previewReport(scenario) {
  if(!Object.hasOwn(SCENARIOS,scenario))throw Error('Cenário inválido.');
  if(scenario==='empty')return null;
  const small=scenario==='small', low=scenario==='low';
  const n=small?8:60, members=[],events=[];
  for(let i=0;i<n;i++){
    const id='fixture-'+i, first=i<20?start-DAY+3600000:i<40?start-7*DAY+3600000:start-20*DAY;
    members.push({id,eligibleFrom:start-30*DAY,eligibleUntil:end,firstSocialAt:first});
    const access=i<20?i<(low?6:13):i<40?i<20+(low?5:11):i<40+(low?5:14);
    if(access)events.push({type:'access',id,at:start+7200000});
    if(i<(low?5:12))events.push({type:'post',id,at:start});
    if(i>=20&&i<(low?25:35))events.push({type:'comment',id,at:week+DAY});
  }
  for(let i=0;i+1<Math.min(n,low?6:22);i+=2)events.push({type:'mutual',id:'fixture-'+i,peer:'fixture-'+(i+1),at:start+7200000});
  return aggregateSynthetic({source:'synthetic',periodEnd:'2026-12-17',coverageStart:start-8*DAY,coverageEnd:end,members,events});
}
const descriptions={
 activation24h:'Primeira ação social em até 24h.',
 retentionD1:'Retorno no dia seguinte ao primeiro acesso.',
 retentionD7:'Retorno no sétimo dia após o primeiro acesso.',
 weeklyActive:'Acesso social nos últimos sete dias.',
 weeklyParticipation:'Publicou, comentou ou ingressou em comunidade.',
 weeklyConnections:'Participou de uma nova conexão mútua.'
};
const order=['weeklyActive','activation24h','retentionD1','retentionD7','weeklyParticipation','weeklyConnections'];
const labels={available:'Disponível na simulação',suppressed:'Amostra protegida',unavailable:'Sem dados'};
export function previewCards(report) {
 return order.map(key=>{
  const m=report?.metrics[key];
  const status=m?.status??'unavailable';
  return {key,title:m?.label??({weeklyActive:'Membros ativos na semana',activation24h:'Ativação em 24 horas',retentionD1:'Retenção D1',retentionD7:'Retenção D7',weeklyParticipation:'Membros com participação social na semana',weeklyConnections:'Membros com conexão mútua na semana'})[key],description:descriptions[key],status,statusLabel:labels[status],value:status==='available'?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(m.ratePercent)+'%':'—',detail:status==='available'?m.members+' de '+m.eligible+' membros':status==='suppressed'?'Contagens ocultas por privacidade.':'Nenhuma observação disponível.',percent:status==='available'?m.ratePercent:null};
 });
}
