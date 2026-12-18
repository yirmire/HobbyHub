# HobbyHub Insights — Sprint 01 (fundação offline)

Baseline: main 4046f9ed (18/12/2026). Escopo: relatório local com agregados sintéticos. Sem coleta, deploy, acesso a dados reais, mudanças de regras ou novos serviços. Não equivale a dashboard publicado.

## Diagnóstico e continuidade
- Front-end nativo (app.js, index.html, styles.css), Firebase Functions Node 22, regras e bancos separados para Now e aferição etária.
- Workflow quality.yml verifica sintaxe e executa tests/*.test.mjs. A execução 50285705404 da baseline aparece como sucesso; não substitui teste de integração nem auditoria.
- A árvore da main não contém módulos nomeados Insights/analytics/retention/metrics/activation. Busca textual amostral no app.js não evidenciou painel específico. Não prova ausência de toda telemetria.
- PR 217: piloto antigo, arquitetura descrita como superada no PR 219. Comparar com main antes de decidir encerramento.
- PR 218: Kai sandbox; comparar com implantação Live posterior. PR 219: endurecimento Now, revisar lacunas e testar em emulador isolado antes de qualquer expansão.
- PR 220: Didit sandbox alternativo, manter isolado. PRs 221–223: documentação de expansão etária, confrontar com calendário e decisões atuais. Nenhum PR fechado ou mesclado.
- Preservar calendário proposto em docs/age-rollout-calendar.md, seus gates, controles e decisão inicial 18+. Não antecipar ativação.
- PR 1 é anterior e fora do escopo da sprint.

## Contrato de métricas v1
Dia civil em America/Sao_Paulo. periodEnd = último dia completo. Cada par eligible/members representa pessoas únicas deduplicadas; não somar usuários diários para obter WAU. O futuro produtor deve excluir contas de teste, encerradas, operadores e eventos inválidos. Definições propostas:
- activation24h: coorte com janela completa de 24h após primeiro acesso social elegível; numerador com uma primeira ação social válida (publicação, comentário ou ingresso em comunidade) nessa janela.
- retentionD1 / retentionD7: coortes com dia civil D+1 / D+7 completo no período, numerador com acesso social autenticado e elegível nesse dia; D0 é o primeiro dia de acesso social elegível.
- weeklyActive: membros elegíveis ao menos um dia da janela de sete dias completos; numerador com acesso social elegível.
- weeklyParticipation: mesmo denominador semanal; membros que publicaram, comentaram ou ingressaram em comunidade de forma válida.
- weeklyConnections: mesmo denominador semanal; membros envolvidos em nova conexão mútua válida. Não contar conversas, texto ou localização.

O utilitário recebe agregados prontos; não comprova deduplicação, elegibilidade, janelas ou origem. O rótulo validated-aggregate é declarativo, não uma atestação.
 
## Execução local
Criar JSON de teste fora do repositório:
 
    {"periodEnd":"2026-12-17","source":"synthetic","metrics":{"weeklyActive":{"eligible":30,"members":11}}}
 
Executar:
 
    node scripts/insights-report.mjs caminho.json
    node --test tests/insights-report.test.mjs
 
Ausência/null = indisponível; coorte <10 ou célula/complemento <5 = suprimido. Os limites são proposta conservadora inicial, não garantia de anonimização. Não publicar relatórios reais, nem permitir filtros ou comparações sobrepostas sem revisão do risco de inferência. O formato rejeita campos extras e contagens inválidas.

## Gates para próximos PRs
1. Revisar definições e inventário de eventos existentes; avaliar finalidade, base legal, transparência, retenção, exclusão e custos antes de qualquer coleta.
2. Projetar agregação autenticada de menor privilégio, sem conteúdo de chat, localização precisa, prova etária, dados biométricos ou IDs no relatório. Avaliar ataques por diferenças entre períodos; testar permissões, exclusão, dados faltantes, duplicação, janelas e limites de consultas.
3. Construir painel administrativo com Design System existente, sem dados fictícios apresentados como reais; validar acessibilidade e autorização no servidor.
4. Validar o funil com pequeno grupo voluntário elegível. Só então priorizar Discover/Daily/Founders por evidência. Nenhuma ativação do Now ou mudança na aferição etária integra esta entrega.

## Decisões
Manter código de produção intacto. Usar apenas Node padrão e testes existentes. Não criar dependências nem custo Firebase nesta etapa. Revisão e testes independentes de segurança seguem pendentes.
