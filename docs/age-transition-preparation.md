# Implantação gradual — etapa de preparação

Registro de 13/12/2026. A implantação gradual começa pela preparação das contas, sem antecipar as datas propostas de aviso (11/01), novo cadastro (25/01) ou fim da adaptação (24/02). O plano ainda não está gravado como cronograma ativo. Os dois pilotos Live anteriores permanecem independentes.

## Conferência de cobertura

O utilitário de leitura scripts/check-age-transition-inventory.mjs usa a proposta de datas declarada em scripts/age-transition-inventory.mjs, com os milissegundos exatos da criação da conta em Firebase Authentication. Consulta o mínimo necessário: UID, criação, estado desativado e confirmação de e-mail; projeta a lista de encerramentos apenas para identificadores e verifica os campos completos dos marcadores de adaptação, caso existam. Não consulta e-mail como endereço, nomes, documentos, senhas, biometria ou sessões Kai. A saída mostra apenas contagens agregadas e não grava ou exporta registros pessoais.

A ferramenta verifica duas leituras da lista de contas, dos encerramentos e dos marcadores para identificar alterações durante a consulta. Detecta datas inválidas, duplicatas, paginação incompleta, contas desativadas ou encerradas, marcadores incompletos, inválidos ou órfãos e a fronteira exata do corte. Os resultados nunca autorizam ativação. Uma fotografia atual não comprova a cobertura de contas que serão criadas até o corte; nem duas leituras idênticas constituem uma transação entre serviços.

Antes de 25/01:
- Resolver a cobertura de todas as contas elegíveis com marcadores server-only e plano idêntico nos dois bancos; não conceder prazo a uma conta criada no corte ou depois. A criação de marcadores reais é uma etapa separada, auditável e somente após revisão.
- Preparar e testar a reconciliação das contas criadas entre o levantamento e o corte, incluindo uma recuperação autenticada para membro legítimo sem marcador (verificar data de criação na fonte confiável, não no cliente). Repetir a conferência imediatamente antes do corte e após ele; não tratar falta de marcador como autorização.
- Revisar alterações concorrentes, reativação legítima de contas, encerramentos e retenção. Se a cobertura não estiver demonstrada, não ativar antecipadamente a exigência geral; encaminhar para decisão operacional e revisão jurídica.
- Conferir novamente a integração da inscrição real para um piloto delimitado e autorizado, a sincronização/revogação de prova, suporte/revisão, custo, regras sociais e a exclusão nos bancos isolados. Um teste real da sessão administrativa do painel não substitui o teste integrado de inscrição.
- Confirmar os critérios de autorização e a comunicação descritos no [cronograma](age-rollout-calendar.md). Nenhuma operação de escrita ou envio foi incorporada à ferramenta.

## Preparação de e-mail

O levantamento de produção identificou contas com e-mail ainda não confirmado. A página inicial passa a oferecer uma orientação discreta e opcional apenas na sessão do próprio membro nessa situação. A confirmação segue o mecanismo Firebase existente, por ação explícita do usuário, e pode ser dispensada durante a sessão. Não dispara mensagens em massa, não altera os requisitos existentes e não inicia a Kai. O motivo é reduzir dificuldades na futura etapa de aferição, sem tornar a confirmação uma nova barreira no presente.

A Central de Operação apresenta as datas propostas e a prévia do comunicado, somente após autorização do painel de aferição. A seção não pode alterar cronograma, enviar mensagens, aprovar alguém ou conceder acesso. A central pública continua informando o piloto atual sem apresentar datas como compromisso em vigor.

## Verificação

Em 13/12/2026 foram executadas duas leituras da cobertura usando a conexão administrativa autorizada. Os resultados agregados confirmaram consistência do levantamento, sem marcadores novos, sem inscrições gerais e sem alteração de contas; há preparação de e-mail pendente. O total real de contas e as contagens detalhadas não são registrados no repositório. As 18 verificações de infraestrutura da inscrição e transição também passaram: o cronograma permanece desligado, os serviços anteriores ativos, a invocação de inscrição privada e o piloto anterior preservado.

Referência técnica: [Identity Platform — listagem paginada de contas](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/projects.accounts/batchGet).
## Piloto integrado de inscrição voluntária

A rota de entrada privada (?entrada-18=1) apresenta o botão Iniciar inscrição piloto após a entrada das contas já protegidas. A função hobbyHubEnrollmentPilot exige App Check do aplicativo, token de conta ativa com e-mail confirmado, data de criação anterior ao início e correspondência com uma lista privada de exatamente dois UIDs. A autorização deve ser revogada também nessa lista caso um participante saia do piloto.

A janela termina em 11/01/2027 às 9h de Brasília. O plano privado é interno ao serviço. A coleção ageEnrollmentPilot do banco hobbyhub-age-enrollment guarda uma inscrição voluntária por conta. O serviço usa a transação de inscrição e relê o registro para validar o vínculo. O navegador consulta a Kai Live pela sessão existente e verifica a exigência e o acesso pelas regras atuais. A conta continua autorizada pela lista do piloto original. A validação de novos cadastros e da autorização baseada exclusivamente na inscrição requer um teste separado.

Após a participação, conferir no servidor a igualdade das provas Live e social com checkedAt posterior a enrolledAt para documentar a sincronização. A tela verifica o acesso vigente, que pode usar uma prova anterior ainda válida. Incluir ageEnrollmentPilot no procedimento de encerramento e remover os registros privados ao concluir a análise do piloto. A expiração da janela bloqueia novas inscrições e exige limpeza administrativa separada. O indicador de inscrições de adaptação da central conta somente a coleção geral.
## Recuperação administrativa do prazo de adaptação

O verificador de inventário padrão continua somente de leitura. Ele também informa quantos marcadores faltam e se os dois planos de produção coincidem com o cronograma aprovado. Antes do aviso, ou com qualquer plano desligado, o resultado indica que a recuperação ainda não está disponível.

Quando os dois planos estiverem programados com a mesma identificação e datas, dentro do período previsto, a execução explícita com --apply-grace permite criar até 100 marcadores faltantes por rodada. Cada conta é novamente consultada no Authentication por seu identificador interno. A transação no banco social relê o cronograma, o encerramento e o marcador. A gravação usa a precondição de inexistência. Um marcador válido é preservado, e um marcador divergente interrompe a rodada para revisão. Contas fechadas, desativadas, criadas no corte ou depois e o fim do prazo são tratados como inelegíveis. A rotina não escreve permissões Kai, dados de perfil ou configurações de cronograma.

Após qualquer execução de gravação, repetir a conferência somente de leitura. Novos cadastros até o corte exigem uma nova rodada. Mudanças de conta entre serviços permanecem sujeitas a reconciliação, pois Authentication e Firestore não constituem uma transação única. O estado de encerramento no banco social continua prevalecendo nas regras de acesso. Em caso de pedido de recuperação, o operador pode repetir a rotina de cobertura durante a adaptação, com o mesmo controle de criação exclusiva.

Referência técnica: [transações do Firestore](https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.documents/commit).

## Comunicação antecipada — 13/12/2026

As duas inscrições voluntárias foram conferidas em produção, com provas Live e espelhos sociais sincronizados após os respectivos registros. O comunicado antecipado está publicado no feed autenticado e na central pública, com as datas previstas, a preparação por e-mail e os canais de revisão. O aviso pode ser dispensado durante a sessão e continua acessível na central. O fluxo não envia e-mails ou push em massa. A inscrição geral e a recuperação efetiva dos marcadores continuam previstas para as etapas do calendário, sujeitas às verificações de lançamento. A prévia do inventário real passou com estabilidade e zero gravações.
## Conferência antes do teste real de cadastro

O verificador scripts/check-age-signup-readiness.mjs consulta a configuração de e-mail e domínio do Firebase, compara o JavaScript publicado com o repositório e confere o calendário, os links públicos e a recusa de uma solicitação anônima à Kai Live do HobbyHub. O resumo é somente de leitura e não imprime a configuração do Firebase, chaves ou identificadores de conta. Executar com o token administrativo já autorizado em HOBBYHUB_PREFLIGHT_ACCESS_TOKEN e complementar com os verificadores de inventário, transição e inscrições.

A aprovação desta conferência atesta a configuração e a versão em produção. A entrega do e-mail, a aferição e a criação de perfil na conta de teste requerem interação de um adulto que concordou em participar. O ensaio local e as duas inscrições do piloto anterior continuam sendo evidências separadas.

Para validar uma nova conta, delimitar previamente o ambiente, a autorização individual e a proteção de acesso antes da criação do perfil. Conferir e-mail realmente recebido e confirmado, inscrição associada à mesma conta, recusa antes da prova e autorização após sincronização. Em seguida, validar a conclusão e a reentrada no perfil, além da ausência de mudança para um membro fora do teste. Registrar apenas os resultados agregados e a hora do ensaio. A rota atual dos dois pilotos é de login e inscrição voluntária. Uma nova conta precisa de um percurso autorizado próprio para testar cadastro completo.

Na etapa de adaptação, conferir a sequência antes de cada mudança. Os dois planos devem coincidir, a inscrição autenticada e a sincronização precisam estar disponíveis e a interface deve seguir a regra do servidor. Conferir a cobertura dos membros antes do corte previsto e em nova leitura após o corte. Se a verificação falhar, interromper a expansão e preservar a entrada vigente até a correção.

Para conferir um endereço voluntário antes da inscrição, o operador pode fornecer HOBBYHUB_SIGNUP_TEST_EMAIL na sessão de execução. A conferência consulta o Authentication e retorna somente a disponibilidade. O endereço permanece fora do repositório e do relatório.
