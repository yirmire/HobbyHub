# Insights 0.4 — contrato de integração isolada

Dependência: PR #224. O código em experiments/insights/demo-store.mjs não é importado por functions/index.mjs nem pelo app. Não há endpoint, implantação, acesso Firebase real ou ativação de coleta. Somente IDs fixture-N. Guardas de projeto demo-hobbyhub-insights e host loopback; o chamador deve configurar FIRESTORE_EMULATOR_HOST no processo antes de inicializar o SDK e verificar o projeto. A guarda não garante sozinha a conexão real ao emulador.

## Registro diário
- Serviço recebe credenciais de identidade e App Check a serem verificadas por portas injetadas. Exige identidade ativa, email confirmado, UID sintético e resultado App Check verdadeiro. Corpo deve ser vazio, horário vem do relógio injetado do servidor.
- Transação relê política sintética do membro (piloto, acesso social, conta ativa, adulto confirmado) e registro diário. Criação condicional deduplica concorrência. Não retorna se o registro já existia. Repetições leem novamente a política. Falha de infraestrutura retorna 503; sem fallback permissivo.
- Documento daily contém dia e expiresAt, sem IP, conteúdo, hobbies ou localização. O ID do documento é pseudônimo identificável, não dado anônimo. Prazo de 30 dias é somente proposta para fixture; TTL não foi habilitado e expiresAt sozinho não exclui nada.
- Permissão de relatório tem verificação separada e revogável. Não existe endpoint de relatório real nem leitura de eventos individuais.
- firestore.insights-demo.rules nega toda leitura/escrita cliente. firebase.insights-demo.json é configuração separada, jamais usar para deploy. Admin SDK ignora regras: autorização e IAM são indispensáveis.
- Testes atuais usam double em memória com transações serializadas; NÃO são prova de concorrência/isolamento reais do Firestore. Integração real com Auth, App Check, emulador, políticas de entrada social, exclusão e IAM permanece pendente. O contrato de política sintética não substitui a política da main. Revalidação cross-service e revogação entre autenticação e transação precisam de projeto específico.

## Custo candidato
Para A tentativas autorizadas/dia e U membros únicos/dia: aproximadamente 2A leituras de documentos (política + registro) e até U criações, antes de retries, probes de segurança, Auth, funções, armazenamento, exclusão e relatórios. Cada tentativa negada pode ler apenas a política. Exemplo 100 membros, 1 tentativa/dia por membro, 30 dias: 6.000 leituras e até 3.000 escritas. 500 membros com 2 tentativas/dia: 60.000 leituras e até 15.000 escritas. Não são custos faturados nem estimativa total; sem tarifa regional, volume medido e franquias não afirmar custo zero. Evitar chamadas por clique; medir e limitar retries sem enfraquecer segurança.

## Gates de produção
Aprovar finalidade/base legal/transparência, retenção e exclusão efetiva; integrar verificação social oficial server-side (incluindo encerramento e idade quando aplicável); definir papéis de menor privilégio, revogação e trilha administrativa; testar emulador real, operação sob concorrência e fechamento de contas; proteção contra inferência em relatórios e limites de custo. Não capturar acesso antes da autorização social. Primeira entrada, ações, conexão e agregação persistente ainda não implementadas. Não usar protótipo para métricas reais.
 
Validação unitária: node --test tests/insights-demo-store.test.mjs. Config de emulador dedicada para etapa posterior: firebase emulators:start --project demo-hobbyhub-insights --config firebase.insights-demo.json --only auth,firestore (requer Firebase CLI instalado; não executado nesta etapa).
