# Insights 0.8 — ensaio operacional e decisão de piloto

A versão 0.7 passou no CI de regressão 50300042550 e integração 50300042555. A nova composição experimental conecta o gate social oficial (emulado) ao registro diário e à leitura protegida. Controle ausente, inválido ou desligado nega operações. Leitura e registro podem ser ligados separadamente em documento exclusivo do emulador. Não há endpoint, integração com app ou habilitação de produção. App Check segue simulado.
 
Limites: controle, autorização Auth/social e transação de dados são operações separadas; ainda existe janela de corrida durante registro. Rechecagem reduz mas não elimina. O desligamento de relatório é rechecado antes de responder. Não usar como kill switch produtivo sem consistência, autenticação administrativa, auditoria e IAM. A configuração demo não é vinculada à classificação etária da produção.
 
## Gate de saída para 0.9 (todos pendentes de aprovação)
- [ ] Finalidade/base legal e aviso de privacidade revisados; registro de tratamento e direitos do titular.
- [ ] Retenção aprovada, expiração e exclusão verificáveis, inclusive agregados e backups.
- [ ] Fonte real de elegibilidade e eventos; App Check e Auth real em ambiente de homologação autorizado; nenhuma coleta retroativa.
- [ ] Separação de papéis, IAM, trilha administrativa, desligamento transacional e teste de revogação concorrente.
- [ ] Revisão de inferência longitudinal e limiares, limites de exposição, ausência de números fictícios em painel real.
- [ ] Orçamento e limites de uso aprovados; plano de contingência e critérios de interrupção.
- [ ] Revisão visual manual desktop/mobile, acessibilidade e tema escuro; validação operacional.
- [ ] Aprovação explícita do responsável para piloto restrito, com participantes e janela definidos.
 
Recomendação: não criar mais subversões meramente experimentais após a validação deste ensaio. Manter #224 em rascunho e concentrar a próxima entrega de valor em Discover/Daily (#225). A coleta real deve aguardar decisão de privacidade e ambiente autorizado. Não é certificação LGPD.
