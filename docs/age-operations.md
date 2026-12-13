# Painel administrativo de aferição (Live)

A central existente em https://www.hobbyhub.app.br/?operacao=1 recebe o painel apenas após aprovação do servidor. A autorização requer o UID de operador especificamente configurado, e-mail confirmado, conta ativa (consulta da própria conta), token de App Check do app oficial, e permissão existente para a fila de encerramentos. A função não aceita consultas arbitrárias ou UID-alvo. O operador não consegue conceder maioridade, editar resultados ou abrir a expansão.

## Dados e interpretação

- Registros Live totais e último estado registrado: adulto confirmado, pendente, não confirmado. Não confirmado não equivale a menor de idade ou falha técnica. Uma requisição que falha antes de gravar pode não aparecer nesses totais; acompanhar os erros operacionais de forma agregada no Cloud Logging, sem consultar dados individuais.
- Provas com prazo registrado vigente/vencido: contagem pelo campo de validade, não uma prova de acesso efetivo; autorização social continua controlada pelas regras originais e pelo sincronizador.
- Inscrições de adaptação: quantidade de documentos de inscrição, não quantidade de pessoas com prova pendente. Contagens independentes podem se sobrepor e variar durante atualizações.
- Não há lista de usuários, referências Kai, tokens, datas de nascimento, documentos ou biometria. Não há consulta ao fornecedor, mudança de estado, registro adicional nem envio de avisos.
- Sete consultas de agregação por atualização, sob demanda, com limite de 100.001 entradas por consulta, cache de 60 segundos em memória e sem instâncias mínimas. A resposta HTTP usa no-store e o estado da interface é descartado ao trocar de conta. A consulta de autorização não aciona as agregações.
- A estimativa de custos é local e manual: usar o número de IDs de sessões Live distintos no mês UTC do painel Kai, não o total de registros. A faixa e a tarifa seguem a tabela pública consultada em 12/12/2026; revisar periodicamente. Firebase, impostos e câmbio são separados.

## Atendimento e operação

1. Conferir indicadores e custos regularmente; abrir a central de segurança se houver dificuldade de verificação. Revisar falhas do serviço via Cloud Logging e ocorrências do suporte, sem copiar informações pessoais para relatórios.
2. Acompanhar solicitações no canal oficial de suporte existente, confirmar titularidade e orientar revisão com o fornecedor; nunca aprovar manualmente uma prova por este painel. Não pedir imagem de documento ou selfie por e-mail. A fila de exclusão permanece independente.
3. Não ativar o cronograma nesta página. Confirmar os critérios de [adaptação](age-rollout-calendar.md), a validação real do novo fluxo e os [avisos](age-rollout-communications.md) antes do início.

## Isolamento

A função hobbyHubAgeOperations fica em codebase independente, sem segredo Kai, permissão de escrita, administração Auth, ou leitura administrativa do banco social. O papel dedicado de IAM usa somente datastore.entities.get/list, ambos exigidos pela API de agregação, condicionados aos dois bancos nomeados de aferição. IAM não diferencia leitura de agregação de leitura de documentos nesses bancos; por isso a identidade fica exclusiva da função e o código só efetua consultas COUNT fixas. O banco social é consultado apenas por um probe de autorização usando o token do próprio operador e as regras existentes. O UID configurado fica fora do repositório. Nenhuma regra existente é modificada.

Referências: [consultas agregadas](https://firebase.google.com/docs/firestore/query-data/aggregation-queries), [permissões Firestore](https://cloud.google.com/firestore/docs/security/iam) e [preços das consultas](https://firebase.google.com/docs/firestore/pricing).

O painel não substitui teste real do login/cadastro com o fornecedor, monitoramento financeiro efetivo, avaliação legal ou vínculo de responsáveis. Não altera o estado de transição da rede.

## Validação de implantação (13/12/2026)

A função foi implantada separadamente; scripts/check-age-operations.mjs confirmou identidade, papel, configuração de operador, ausência de segredo, limite de instâncias e negativas de acesso sem credenciais válidas. A consulta agregada independente nos bancos reais foi bem-sucedida, sem leitura de registros individuais. A camada Google Cloud pode recusar credenciais malformadas antes do handler. Os testes automatizados verificam o controle de acesso e a interface; falta conferir a sessão real autenticada do operador na Central. As 18 verificações anteriores de configuração de transição/inscrição também passaram, sem alterar regras ou interruptores.
