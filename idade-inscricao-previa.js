// Interface ilustrativa. Não há login, rede, dados do usuário, armazenamento
// persistente nem configuração real nesta página.
const get=id=>document.getElementById(id);
function renderScenario(){
  const phase=get('phase').value,cohort=get('cohort').value,verified=get('email').value==='yes';
  let view;
  if(phase==='off')view=['Sem exigência nova','A implantação geral ainda está desligada','O acesso dos demais membros não muda. As contas já inscritas no piloto continuam sujeitas às regras atuais.'];
  else if(phase==='notice')view=['Aviso prévio','Comunicado antes da mudança','A pessoa recebe orientação. Se desejar e estiver disponível, poderá iniciar a verificação voluntariamente. Nenhuma inscrição obrigatória nesta fase.'];
  else if(phase==='grace'&&cohort==='existing')view=['Prazo de adaptação','A conta existente pode continuar a utilizar a rede','A verificação pode ser concluída voluntariamente durante a janela de adaptação. A inscrição automática obrigatória ocorrerá somente após o prazo.'];
  else if(!verified)view=['Confirmação pendente','Primeiro confirme seu e-mail','A conta ainda não pode ser inscrita automaticamente na aferição. A recuperação, a ajuda e a revisão devem permanecer disponíveis.'];
  else view=['Inscrição automática simulada','Próxima etapa: confirmar maioridade','O servidor identifica a data de criação da conta e prepara uma inscrição pendente. O acesso dependerá da confirmação real, não da inscrição.'];
  get('result-label').textContent=view[0];get('result-title').textContent=view[1];get('result-detail').textContent=view[2];
}
for(const id of ['phase','cohort','email'])get(id).addEventListener('change',renderScenario);
renderScenario();
