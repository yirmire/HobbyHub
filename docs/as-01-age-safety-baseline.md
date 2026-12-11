# AS-01 — baseline e critérios de entrega
Data: 11/12/2026. Estado: revisão documental e amostral do código; não é auditoria independente nem certificação. Referência main: dde8a943fd3be0e8dc0d9573150f84a3bfb21c10. Complementa PR #221; reconciliar diferenças antes de qualquer merge.

## Evidências revisadas
- docs/age-assurance.md, firebase.json, firebase.age-test.json, firestore.rules, firestore.age-test.rules, functions/index.mjs, functions/kai-age-test.mjs, functions/hobbyhub-now-http.mjs, functions/mobile-push.mjs, functions/gallery-pilot.mjs, functions/private-audio.mjs, app.js (amostra), termos.html, privacidade.html, .github/workflows/quality.yml e testes existentes.
- PRs #217 (Now), #218 (Kai em emulador), #221 (especificação) permanecem em rascunho. Avaliar diferenças com main antes de reaproveitar código; não presumir que um PR antigo representa produção.
- A documentação da main registra aferição simulada adulta em ambiente isolado em 11/12; não equivale a idade real ou liberação de produção. Os resultados experimentais são separados de decisões reais. O workflow da main consta como concluído com sucesso em 11/12 para o commit de referência (https://github.com/yirmire/HobbyHub/actions/runs/48804598562). A configuração de CI revisada verifica sintaxe e testes Node; a aprovação não certifica todos os testes de emulador ou ambiente real.
- O registro da comunicação com o fornecedor em docs/age-assurance.md informa consentimento verificável, sem vinculação contínua/supervisão no produto atual. Confirmar contrato, associação a conta, revogação e tratamento de dados antes do uso real.

## Matriz de trabalho
| Superfície | Evidência existente | Critério para expansão |
|---|---|---|
| Identidade e aferição | Firebase Auth; piloto Kai; testes unitários | Contrato validado, decisão confiável vinculada à conta, expiração e contestação |
| Autorização e dados | Firestore, regras dedicadas ao teste | Política central versionada; isolamento e negação por padrão |
| Perfil, descoberta, feed, comunidades | app.js e firestore.rules | Elegibilidade do autor/leitor, segmentação, minimização, revisão de cache |
| Mensagens | Regras, bloqueios e testes de emulador | Proibições por faixa, cobertura de leitura/escrita e notificações |
| Áudio e galeria | Functions e testes Node | Permissões de mídia e revogação; Teens sem mídia no piloto |
| Eventos, Now | Functions, regras e testes | Verificar gates adultos; Teens sem Now e encontros no piloto |
| Push | Functions e testes | Avaliar elegibilidade de destinatário, conteúdo mínimo e revogação |
| Direitos e moderação | Termos, privacidade, denúncias e encerramento | Triagem humana, recurso, exclusão, segregação de papéis e política etária |
| Supervisão parental | Proposta documental | Vínculo verificável, revogável e auditado, não apenas consentimento |
| Operação | CI, testes de regressão, ambiente experimental | Staging, matriz E2E, plano de migração e rollback, revisão jurídica |

Este repositório é público. Detalhes de lacunas de segurança, provas de conceito, resultados sensíveis, credenciais e dados pessoais devem permanecer em canal privado. Esta matriz publica apenas requisitos e evidências não sensíveis.

## Próximas entregas
1. AS-02 (P0): confirmar associação entre resultado e conta, nível de garantia, ciclo de vida, privacidade, exclusão e limites comerciais com o fornecedor; testar somente dados sintéticos. Se necessário avaliar alternativa sem contratar nem ativar produção.
2. AS-03 (P0): especificar política pura e testes, sem ativação de menores; adaptar de modo incremental backend e regras em PRs distintos.
3. AS-04 a AS-09: aplicar a política a todas as superfícies; supervisionar, moderar, atualizar documentos, realizar testes isolados e estabelecer operação. Testar faixas 12/13/15/16/17/18, desconhecida, pendente, vencida, revogada, conta antiga, alteração de vínculo e segregação de experiências.
4. AS-10: piloto fechado 16–17, só após validação dos gates, capacidade operacional, revisão jurídica e aprovação explícita. AS-11/12 dependem de nova avaliação.

## Revisão jurídica
A redação literal do art. 24 da Lei 15.211/2025 é “até 16 (dezesseis) anos de idade”; harmonizar termos e privacidade em revisão jurídica, sem sugerir que a proteção já existe em produção. Fonte: https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm.
A ANPD publicou em 09/12/2026 guia de aferição e informou adequação aos parâmetros até 17/03/2027; não é moratória geral. Fonte: https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes.

## Gate
Não habilitar menores nem publicar regras, funções ou migrações por esta entrega. Manter a política de lançamento 18+; não confundir política declarada com controle efetivo implantado. Antes de produção, evidenciar controles de autorização, privacidade, fornecedor, revisão jurídica, moderação, reversão e aprovação do proprietário. AS-01 parcial: revisão de código amostral, sem execução independente de testes, sem acesso ao console Firebase/Kai e sem validação de implantação real.
