// Demonstration only. Fixed fictional identities, no Firebase, remote requests,
// persistent data, real proof, or connection to a HobbyHub account.
const byId=id=>document.getElementById(id);
const labels={none:'Sem vínculo',pending:'Convite simulado pendente',active:'Vínculo fictício ativo',in_review:'Em revisão simulada',revoked:'Vínculo fictício revogado'};
let state='none';
function render(){
  byId('link-state').textContent=labels[state];
  byId('invite').disabled=!['none','revoked'].includes(state);
  byId('approve').disabled=state!=='pending';
  byId('review').disabled=!['active','pending'].includes(state);
  byId('expire').disabled=state!=='active';
  byId('revoke').disabled=!['active','pending','in_review'].includes(state);
  byId('controls').disabled=state!=='active';
  byId('link-hint').textContent=state==='active'?
    'A demonstração simulou a confirmação de maioridade e relação legal. Nenhum vínculo real foi criado.':
    'A verificação de um adulto e a comprovação do vínculo legal serão obrigatórias antes de ativar o vínculo real.';
  if(state!=='active')byId('control-status').textContent='Os controles ficam indisponíveis até o vínculo simulado estar ativo.';
  else byId('control-status').textContent='Controles da demonstração prontos para revisão.';
}
byId('invite').addEventListener('click',()=>{if(['none','revoked'].includes(state)){state='pending';render();}});
byId('approve').addEventListener('click',()=>{if(state==='pending'){state='active';byId('community').checked=false;byId('contacts').checked=false;byId('minutes').value='60';render();}});
byId('review').addEventListener('click',()=>{if(['active','pending'].includes(state)){state='in_review';render();}});
byId('expire').addEventListener('click',()=>{if(state==='active'){state='in_review';render();byId('link-hint').textContent='A comprovação fictícia expirou. Os controles ficam suspensos até nova revisão; o suporte permanece disponível.';}});
byId('revoke').addEventListener('click',()=>{if(['active','pending','in_review'].includes(state)){state='revoked';render();}});
byId('controls').addEventListener('change',()=>{if(state==='active')byId('control-status').textContent='Preferências fictícias atualizadas — nenhuma alteração na rede.';});
byId('reset').addEventListener('click',()=>{state='none';byId('community').checked=false;byId('contacts').checked=false;byId('minutes').value='60';render();});
render();
