# Insights 0.2 — fontes e agregação sintética

Baseline 4046f9ed; dependência: PR #224. Sem escrita/leitura Firebase, endpoint, configuração, deploy ou dados de membros.

## Inventário amostral na main
- app.js 980–1050: autenticação antecede resolução de entrada etária e abertura do perfil. O callback de autenticação NÃO significa acesso social autorizado. Nenhum evento analítico diário identificado nessa inspeção.
- app.js 649: joinedAt usa now(); não é prova de primeira entrada elegível.
- app.js 8582 e 8876: publicações e comentários usam createdAt: now() do cliente. Não retrocalcular métricas confiáveis a partir desses horários sem validar origem, regras e semântica.
- app.js 8639: criação de grupo usa members e createdAt; uma lista atual não registra necessariamente quando cada membro entrou ou saiu.
- app.js 8251: follow com serverTimestamp; seguir não equivale automaticamente a conexão mútua.
- app.js 6714–6729: encerramento de conta já possui fluxo próprio. Um futuro produtor deve respeitá-lo, inclusive supressão/exclusão e revogação.
- Dados de mensagens, conteúdo, localização, provas etárias e biometria ficam fora do escopo analítico.

## Contrato executável de teste
scripts/insights-aggregate.mjs aceita exclusivamente objetos marcados synthetic e IDs fictícios fixture-N. Não importar dados reais (o marcador não prova origem). Sem persistência nem exportação dos registros intermediários. Limites: 10 mil membros e 100 mil eventos por chamada. A saída passa pelo gerador 0.1, que suprime células pequenas.
- Instantes em milissegundos UTC. Dia civil no protótipo fixo UTC−03:00, datas de relatório a partir de 2026; não é conversor histórico. Janela semanal = sete dias completos incluindo periodEnd; intervalo semiaberto.
- Cobertura declarada deve iniciar no máximo em D-7 e terminar no fim de D. A declaração não prova completude; fixtures representam um universo conhecido.
- Elegibilidade modelada como um intervalo contínuo por membro. Primeiro acesso social elegível é fornecido pelo produtor sintético (null se nunca acessou); eventos anteriores ou fora da elegibilidade são rejeitados. Contas excluídas/teste/operadores devem ser retiradas pelo produtor antes da agregação.
- D1/D7: coorte cujo dia-alvo é periodEnd, elegível o dia-alvo inteiro; retorno por acesso nesse dia. Ativação: janela de 24h cujo vencimento cai em periodEnd, elegibilidade durante toda a janela; publicação/comentário/ingresso antes do vencimento. A inclusão/exclusão de quem perde acesso é uma escolha provisória para validação.
- WAU: acesso, inclusive primeiro acesso conhecido, na semana. Participação: publicação/comentário/ingresso. Conexões: evento mutual pré-validado com dois membros distintos elegíveis, ambos contados uma vez. Denominador semanal: elegibilidade em qualquer instante na janela.
- Duplicatas de eventos não aumentam contagens de pessoas. Não se deduz acesso de uma ação; não há geração automática de evento mutual.
- O protótipo NÃO lida com intervalos descontínuos, fraude, identidade real, histórico incompleto, revisão retroativa ou diferença entre relatórios. Não usar para decisões com dados reais.

## Arquitetura candidata (não implementada)
A futura fonte deve validar autorização social vigente e App Check no servidor; derivar o membro da autenticação, nunca de UID declarado pelo cliente; usar relógio do servidor; não adicionar evento antes de acesso social realmente liberado. Ações de escrita devem ser registradas somente após sucesso e sem duplicidade. Evitar listeners adicionais no feed e escrituras por clique. Avaliar captura diária mínima, transações e custo em emulador. Proposta: um registro diário deduplicado por membro, agregação restrita e janela curta de retenção (prazo ainda não aprovado), sem identificadores nos relatórios. A primeira entrada precisa de evidência confiável própria; não reconstruir retroativamente.
 
Antes de qualquer implementação Firebase: aprovar base legal/finalidade, transparência, prazo, direitos, modelo de autorização, orçamento e proteção contra inferência entre janelas; testar revogação, exclusão, timestamps, repetição, falhas, dados incompletos, acesso administrativo e regras. Não habilitar Analytics SDK nem rastreadores terceiros por padrão. Manter painel local somente com demonstração até esses gates.

## Testes
node --test tests/insights-aggregate.test.mjs tests/insights-report.test.mjs
O CI existente inclui esses arquivos. Nenhuma alteração em app.js, regras, functions, cadastro ou verificação etária.
