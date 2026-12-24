# Security & Privacy 2.0 — laboratório de escopos de leitura

Base #246 19e42728, regressão e emulador de cursores aprovados. Este PR usa projeto demo-hobbyhub-feed-privacy, Auth e Firestore loopback. Não importa código para app ou Functions; não modifica firestore.rules, índices, configurações produtivas ou cache. Admin SDK apenas prepara fixtures; as requisições de teste usam tokens emitidos pelo Auth Emulator e REST do Firestore (sem bypass Admin nas operações avaliadas).

## Modelo proposto
Escopo público: feedPublic/{author}/posts/{post}; escopo restrito a membros: feedGroups/{group}/authors/{author}/posts/{post}. Identidade do autor/grupo é determinada pelo caminho; não aceita filtro cliente como autorização. A regra exige conta ativa, concessão adulta sintética válida, ausência de bloqueio em ambas as direções e, no grupo, vínculo ativo do leitor. A conta autora também precisa ser elegível, exceto leitura própria em que a elegibilidade do leitor já foi verificada. Proposta deliberadamente conservadora: oculta histórico de autores inativos ou com concessão vencida, e não dá exceção de moderador. A associação atual do autor ao grupo não é exigida para ler seu histórico. Metadados de conta, blocos, vínculos e todas as escritas permanecem negados ao cliente. Consultas por escopo limitadas a 12; collection group global negada. Não há mecanismo de publicação, agregador multi-autor ou materialização em produção.

Motivação: Firestore rules não são filtros; uma consulta global com verificações variáveis por documento não é substituto seguro para consulta autorizada. Com autor e grupo fixos, as verificações de dependência são compartilháveis dentro da consulta. Ainda é necessário medir custo das leituras de regras, confirmar limites e avaliar fan-out. Não prometer economia.

## Limites / decisões a validar
- A produção atualmente lê posts com loggedIn() e tem mecanismos de elegibilidade e bloqueio específicos; este protótipo NÃO corrige essas regras. O grant de fixture não é a prova k-ID real, nem integração com LGPD/idade. Validar sem ampliar acesso a menores.
- Definir público vs. restrito, sem converter todos os grupos reais em privados sem decisão de produto; planejar migração de posts, comentários, mídias, links, salvos, moderação e relatórios. Impedir que o caminho legado permaneça um bypass.
- Revogação de novos gets/queries não apaga conteúdo que o dispositivo já recebeu. Planejar invalidação e cache, armazenamento offline, listeners, acesso a mídias, relatórios e notificações. Bloqueio não equivale a remoção de histórico de terceiros.
- O feed multi-autor exige arquitetura de agregação segura, e não N consultas ilimitadas. Não ativar protótipo nem deploy Firebase. Homologação, custo, regras e decisão explícita antes de migração.
