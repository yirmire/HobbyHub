# HobbyHub Engage 2.0 — candidato integrado

Base main 665675163915abd4230e6f3662f842afebeb8f14; Weekly ec6a483d35b6109923a1c8df1e7953f545a89ef5 estava 11 commits à frente e zero atrás. Cadeia #237, #239, #240, #241, #242, #243, #244 consolidada sem cherry-pick ou merge duplicado. RC único para main; os PRs anteriores são registros de desenvolvimento, não devem ser mesclados separadamente. Cache shell 68.

## Interface
Central Descubra algo novo compacta por padrão, com atalhos Comunidades e Weekly sempre acessíveis. Daily, Discover, Challenges, Missions, Local e Founders são renderizados somente quando o usuário expande a central. Estado em memória por conta, redefinido na desmontagem da sessão, sem novos dados persistidos. Preserva composer, feed, alertas de agenda, controles de instalação e notificações. Não remove recursos. Nenhum ganho de tempo de carregamento medido; redução de markup inicial é verificável, desempenho real exige medição.

## Escopo e riscos
A comparação inicial não alterava regras/Functions de produção nem worker FCM; emuladores Founders e Match isolados. Revalidar o diff final, os cinco workflows (regressão, Quick Start, Discover, Founders, Match). Sem concessão real de emblemas, Match ativo, monetização, novos listeners ou ampliação etária. Bloqueios próprios não equivalem à verificação bilateral; revisar moderação e privacidade antes de ampliar recomendações. Não autoriza publicar.

## Checklist de homologação
- Android PWA instalado e navegador desktop, claro/escuro: foco, expansão/recolhimento, navegação por teclado, feed visível sem abrir a central; preservar estado em render da mesma sessão, redefinir no logout. Medir tempo até feed, bytes transferidos e memória com perfil de rede móvel; comparar à main.
- Dois usuários de teste autorizados: bloqueio, silenciamento, grupo membro/não membro, autor de evento, agenda e rascunho; nenhum envio real necessário. Verificar indicadores privados, Spotlight, Creators, Weekly. Não testar com dados pessoais de terceiros.
- App fechado: notificações de teste autorizadas, opt-out, troca de conta, atualização PWA; confirmar que o worker FCM não mudou.
- Revisar diff e CI no head exato; comparar novamente com main; aprovação explícita de publicação. Se falha, interromper. Rollback por revert do release e cache superior ao publicado; não reusar 68. Nenhum deploy Firebase ou regras.

Aprovação automatizada dos módulos individuais não é homologação do RC. Medições de performance, teste físico autenticado, auditoria de autorização e decisão de release continuam pendentes.
