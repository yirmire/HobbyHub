# Insights 0.6 — revisão de privacidade e divulgação (experimental)

Evidência: CI 0.5, execução 50298604753, job emulator e etapa de execução da suíte concluídos com sucesso; regressão 50298604596 também aprovada. Isso valida os cenários do emulador, não a produção, LGPD, App Check real ou Kai.

## Achados e tratamento
- Alto: contagens exatas e relatórios sobrepostos permitem inferência, sobretudo na comunidade inicial. O painel 0.3 permanece exclusivamente fictício. Novo contrato demo de divulgação libera somente weeklyActive em faixas de 20 pontos percentuais, por semanas civis fechadas (segunda–domingo, UTC−03 no protótipo), sem denominador, numerador, filtros ou reedição. Limiar de 30 elegíveis, 10 ativos e 10 não ativos, provisório. O resultado suprimido também pode revelar informação; não é anonimização formal. Risco longitudinal e conhecimento externo permanecem. Não publicar dados reais.
- Alto: fonte de elegibilidade demo não é a política oficial. Não integrar ao app antes de validar a autorização social server-side, revogação, encerramento, autenticação e App Check. 
- Alto: IDs de registros são pseudônimos, prazo de 30 dias é provisório; expiresAt não é exclusão. A limpeza explícita em emulador passou para um fixture, mas não valida TTL, agregados históricos, reabertura ou exclusão de produção.
- Alto: acesso Admin SDK ignora regras. Papéis de publicação e leitura separados no novo contrato demo, verificados na transação; UID deve vir de operador confiável. Não há endpoint de publicação, autorização HTTP ou função produtiva.
- Médio: o relatório demo tem período fixo, é imutável e legível só nos sete dias seguintes. Após isso não é servido; armazenamento não é apagado automaticamente. Sem reedição após correções para reduzir diferenças; se um relatório estiver incorreto, suspender leitura e decidir tratamento, nunca republicar silenciosamente. Ainda não há trilha administrativa nem mecanismo de suspensão global.
- Médio: custo ainda não medido em produção; o piloto precisa de orçamento e limites. Nenhum gasto Firebase real aprovado.

## Gates de decisão (todos pendentes para produção)
1. Definir finalidade específica, base legal após avaliação jurídica, transparência e direitos do titular. Não usar dados para publicidade, perfis comportamentais ou pontuação de pessoas.
2. Aprovar período de retenção e mecanismo de expiração/exclusão verificável, incluindo dados intermediários, agregados, backups e encerramento de conta.
3. Validar a fonte de eventos, deduplicação, relógio, exclusão de contas não elegíveis e cobertura. Definir acesso e segregação de funções, IAM, revogação e trilha de auditoria minimizada.
4. Avaliar risco de reidentificação e diferenças entre semanas, com especial cuidado em comunidade pequena. Não liberar novas dimensões sem revisão.
5. Testar emuladores e ambiente de homologação, orçamento e contingência. Aprovar piloto explicitamente, com critérios de interrupção. Não alterar classificação etária.

## Escopo técnico
experiments/insights/demo-disclosure.mjs: fonte synthetic apenas, período encerrado e imutável, banda ampla, supressão de ambos os extremos, papéis separados. Não persiste contagens brutas. Os testes unitários simulam armazenamento; a suíte de integração verifica armazenamento e regras no emulador. A origem declarada não prova que a contagem é válida; somente fixtures devem ser usadas. Sem endpoints, novos dados reais, deploy ou alterações às regras existentes. Os limites são escolhas conservadoras provisórias, não aprovação de política nem parecer jurídico.
