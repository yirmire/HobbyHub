# Engage 2.0 — checklist de homologação antes do lançamento

Status: NÃO HOMOLOGADO / NÃO PUBLICAR. Cache candidato 73. PR #245 integra frontend; laboratórios #246–250 ficam fora. Registrar head testado, data, navegador, sistema, viewport, tipo de conexão, evidência sem PII, resultado PASS/FAIL/NOT RUN. Não usar dados reais de terceiros, enviar denúncias falsas, abrir pedidos de exclusão reais ou alterar permissões produtivas. Ambiente autenticado de teste autorizado deve ser preparado antes dos testes.

| ID | Caso | Critério de aceitação | Resultado |
|---|---|---|---|
| H01 | Android PWA, desktop, claro/escuro | entrada, feed, menu, sem overflow; foco e teclado | NOT RUN |
| H02 | Descoberta | recolhida inicialmente, expandir, Daily/Weekly, Local sem leitura até ação | NOT RUN |
| H03 | Feed | 12 iniciais, mais 12, filtro, ordem, troca de conta | NOT RUN |
| H04 | Grupos e bloqueios | sugestões filtradas; não prometer privacidade de leitura global | NOT RUN |
| H05 | Creators, Missions, Achievements, Spotlight | rascunhos preservados; indicadores privados; nenhum publish automático | NOT RUN |
| H06 | Match e Founders | informativos, sem concessão real ou piloto novo | NOT RUN |
| H07 | Salvos/comentários | detalhes sob demanda, saída da tela, troca de conta, reentrada | NOT RUN |
| H08 | Privacy e Trust | acesso no perfil próprio, links, avisos, bloqueios, consulta de status sem enviar pedido ou denúncia | NOT RUN |
| H09 | FCM | dois usuários autorizados, app fechado, aviso de teste, opt-out, troca de conta | NOT RUN |
| H10 | PWA/cache | atualização do shell, recarregar, sem worker FCM alterado, offline sem vazamento entre contas | NOT RUN |
| H11 | Performance | comparar main e RC sob mesmas condições, tempo até feed, bytes, memória, sem atribuir economia de Firebase sem medição | NOT RUN |
| H12 | CI e diff | cinco workflows aprovados no head exato; main atual; nenhuma alteração backend/FCM/regras | NOT RUN |
| H13 | Aprovação | evidência de testes, revisão de limitações, autorização explícita do responsável | NOT RUN |

Falha em autorização, isolamento de conta, age gate, notificações ou acesso ao conteúdo: bloquear release. Falha visual/acessibilidade: corrigir e repetir. Não realizar deploy por este documento. Plano de rollback: preservar versão anterior, revert de release frontend e incrementar monotonicamente cache acima do último publicado; verificar CI e cache em dispositivo. Sem deploy Firebase. Confirmar acesso de preview autenticado antes de indicar URL de teste; não tratar GitHub Pages produtivo como ambiente de RC.
