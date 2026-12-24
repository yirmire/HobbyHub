# Engage 2.0 — Firebase, fase 1: ciclo de vida de listeners

Base 42be64c, cinco verificações aprovadas. O listener de metadados de comentários salvos continua ativo (necessário ao botão salvar/remover). Os listeners individuais de conteúdo agora existem apenas em Salvos > Comentários, são liberados ao sair/trocar subaba/conta, e reabertos quando necessário. A sincronização de escopo ocorre em render; snapshots de posts e salvos reconciliam referências como antes. Respostas atrasadas são descartadas; remover o item ou o post encerra o listener. Não altera as regras nem a visibilidade original. Notificações e acompanhamento de conversas permanecem intactos. Cache 71.

## Inventário de dependências antes de paginação Firestore
- posts: feed, busca, Spotlight, grupos/perguntas, salvos, posts acompanhados, comentários, links profundos e recaps; não reduzir o snapshot global sem resolver acesso direto, união/deduplicação, remoções e fontes de verdade.
- members: identidade/autores e perfil próprio, diretório e sugestões; separar cache por sessão, revisar dados públicos/privados e bloqueios antes de consultas limitadas.
- followedPosts: listeners limitados a 50 comentários por conversa seguida; abastecem notificações, não desligar automaticamente por aba.
- savedComments: metadados por conta + detalhe sob demanda; candidato implementado.
- events/bulletins: recados, agenda, avisos, presença e links; revisar ciclo de vida, acesso e erros antes de mudar.
- weekly answers: já consulta apenas no modal com filtro e cache por conjunto de IDs; avaliar invalidação e custos.
- listeners de DM/FCM: preservar sem mudanças até homologação em duas contas.

Custo: evitar listeners de detalhe fora da tela reduz o número de assinaturas simultâneas; reaberturas podem gerar leituras adicionais. Não há métricas de faturamento ou economia confirmada. Usar testes com callbacks sintéticos para contagem e regressão; medição autenticada e painel Firebase ainda necessários.

Próxima fase: projetar consulta por cursor isolada do snapshot legado, migração com índice/ordenação estáveis, resolução autorizada de IDs para salvos e deep links, testes de concorrência e exclusão. Não ativar em produção sem revisão de regras, custo e autorização. Nenhum merge/deploy.
