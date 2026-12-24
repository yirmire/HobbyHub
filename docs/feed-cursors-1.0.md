# Feed cursors 1.0 — experimento isolado

Base Engage 2.0 RC 57b7ebea. Branch separada para não tornar o RC dependente de uma migração de dados. Não importado pelo app nem Functions, sem endpoints, sem alteração de regras, índices, cache ou configuração de produção. O Admin SDK opera somente com projeto demo-hobbyhub-feed-cursors, host de emulador loopback e IDs fictícios; regras demo negam clientes. Escopos de fixture não representam autenticação/autorização real.

Consulta ordenada por createdAt DESC, ID DESC, limit(12), startAfter(timestamp, ID). Valores de cursor independem da existência do documento anterior. Empates estáveis; assume createdAt imutável. Último lote exatamente cheio pode exigir uma consulta vazia. Controlador em memória permite uma requisição por geração, descarta sucesso/erro antigo após reset, rejeita respostas inválidas e duplicadas, preserva cursor no erro. Novas publicações acima do cursor exigem refresh. Remoção conhecida retira card local; remoções/edições desconhecidas não sincronizam automaticamente: não é snapshot consistente entre páginas. Sem armazenamento.

Testes sintéticos e emulador real planejados: 25 documentos, empates, exclusão de cursor, inserção, refresh, troca de escopo, concorrência, falha e repetição, limite, negação de acesso direto. Nenhuma execução produtiva. Não interpretar quantidade de documentos retornados como cobrança real: consulta vazia, entradas de índice, regras e outras funcionalidades precisam de medição.

## Portões de migração
1. Inventariar posts sem createdAt válido (orderBy exclui campo ausente), impor timestamp estável e validar IDs.
2. Desenhar autorização de público/grupo, membros, bloqueio bilateral, silenciamento e proteção etária; filtro local não autoriza leitura. Não usar Admin bypass em endpoint real.
3. Resolver salvos, grupos, perguntas, recaps, links profundos e acompanhados por consultas autorizadas independentes; não remover listener legado até paridade.
4. Avaliar índices e regras com emulador de cliente autenticado e testes negativos, remoções, reconexões, atualização ao vivo e rollback.
5. Medir leituras, bytes e latência em ambiente de teste sem duplicar consultas produtivas, obter homologação e autorização explícita. Não ativar este protótipo nem alegar economia financeira.
