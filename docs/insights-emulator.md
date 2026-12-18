# Insights 0.5 — integração no emulador

Escopo exclusivamente sintético, continuação de #224. A suíte tests/insights-firestore.emulator.mjs usa SDK Admin do lockfile existente e Firebase Auth/Firestore emuladores. App Check permanece uma porta simulada; não há teste Kai, regras sociais oficiais ou endpoint produtivo.

Workflow dedicado em .github/workflows/insights-emulator.yml: pull_request, permissões contents:read, sem secrets, sem deploy, projeto fixo demo-hobbyhub-insights, hosts loopback. Node 22, Java 21, Firebase CLI 14.27.0 fixada (dependências transitivas da CLI ainda resolvidas pelo npm). Instala SDK somente no runner. O workflow pode falhar por rede, Java ou download; sucesso do CI unitário não substitui esta suíte.

## Cenários
- Contas fictícias no Auth emulator, e-mail verificado, token inválido, conta desativada e App Check simulado.
- Transações simultâneas, repetição, fronteira do dia e expiração não renovada.
- Regras deny-all contra clientes, inclusive leitura/listagem, alteração de política e exclusão.
- Permissão administrativa separada e revogação social.
- Limpeza demo: remove política antes da consulta paginada pelo prefixo exato do UID sintético, não toca outro membro; repetir é seguro. Limite 100 páginas de 100 documentos, falha explícita se não terminar. Não recriar política enquanto limpa. Não é fluxo de exclusão da produção nem garantia transacional entre serviços. O expiresAt permanece marcador, não TTL ativo.

## Execução local
npm ci --prefix functions --ignore-scripts --no-audit --no-fund
GCLOUD_PROJECT=demo-hobbyhub-insights FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npx --yes firebase-tools@14.27.0 emulators:exec --project demo-hobbyhub-insights --config firebase.insights-demo.json --only auth,firestore "node tests/insights-firestore.emulator.mjs"

Não executar com credenciais cloud. Não publicar regras demo nem importar módulos experimentais em functions/index.mjs. A verificação explícita de exclusão não valida TTL automático, agregados históricos, concorrência entre múltiplos serviços ou reabertura de contas. Revisão de privacidade, autorização real e custos permanece obrigatória.
