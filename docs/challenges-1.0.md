# HobbyHub Challenges 1.0 — candidato editorial

Base: Engage RC, PR #237, head af26b6ec. Oito propostas criativas rotativas por semana civil de Brasília. Card em Descubra algo novo, contexto no editor de publicação existente, participação voluntária. Nenhum contador, prêmio, ranking, notificação automática, inscrição, etiqueta automática ou novo dado persistente. O usuário pode praticar sem postar; publicação normal só por ação explícita, respeitando controles já existentes. Sem novas dependências, endpoints, Functions ou regras.

## Validação e release
- Testes unitários: virada semanal, ciclo editorial, sessão, navegação, prompt permitido e editor.
- Chromium: integração com Discover, teclado, contraste, viewport e preservação do rascunho. Dados fictícios, sem rede Firebase.
- Cache shell 62; reconciliar com main atual antes de publicação. PR empilhado sobre release/engage-1.0-rc; não publicar antes da aprovação de Engage 1.0, nova comparação de base, CI e homologação em aparelhos reais.
- Revisar experiência: desafio distinto de Daily e da inspiração comunitária, sem pressão por frequência. Não anunciar pontos, medalhas, missões ou participação registrada. Avaliar feedback existente antes de projetar funcionalidades com persistência.
