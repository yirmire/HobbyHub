# Aferição de idade e proteção de famílias

Decisão de lançamento: HobbyHub para pessoas a partir de 18 anos, com abertura a menores somente em uma fase posterior, após a preparação dos controles correspondentes.

## Integração Kai (teste)

- Configurar o produto no portal Kai com audiência **Adults only** e confirmar as regras brasileiras aplicadas ao produto.
- A página separada `kai-pilot.html` usa o SDK oficial `@k-id/core-react` 1.0.0, com localização pt-BR e chave publicável de teste confirmada na página Build. O endereço oficial foi autorizado no portal Kai. A página valida a conta e App Check através da função antes de montar o widget da Kai.
- O código da interface e dependências fixadas estão em `kai-pilot/`; para reproduzir o bundle estático, executar `npm ci` e `npm run build` nessa pasta. A página não é um bloqueio de acesso à rede e não aparece na navegação geral.
- Os IDs recebidos pelo SDK ficam apenas na sessão local do navegador, separados por conta, para retomar a etapa. Eles nunca são enviados à função como prova de idade. O servidor conserva suas próprias referências recebidas diretamente da Kai.
- O cliente autenticado envia exclusivamente o token do callback `onClaim` a uma função HTTPS protegida por Firebase Authentication e App Check.
- O servidor troca o token de uso único (válido por 10 minutos) por uma referência da Kai em `/client/claim` e consulta `/session/get`. Se a referência for um desafio pendente, consulta `/challenge/get-status` após o sinal `onSession` da interface. A base da API confirmada pelo portal do produto é `https://kai-api.test.k-id.com/api/v1/`.
- O servidor exige um resultado ativo, adulto, brasileiro e uma idade aferida de pelo menos 18 anos. O registro retém o estado, a referência técnica associada à conta e a data da consulta. Não conserva data de nascimento, idade exata, imagem, documento ou token de uso único.
- O resultado de teste fica em coleções privadas `ageAssuranceTests` e `ageAssuranceTestReferences` no banco isolado `hobbyhub-age-test`. O Firestore nega o acesso direto dos clientes a esse banco. A conta de serviço recebe acesso de dados apenas a esse banco. Nenhum resultado de teste concede acesso ao aplicativo de produção.
- A função `hobbyHubAgeTest` tem lista de contas autorizadas vazia por padrão. Sua chave de teste é fornecida pelo Secret Manager sob o nome `HOBBYHUB_KAI_TEST_SECRET` e aceita apenas o prefixo `kgs_test_`. A publicação inicial autoriza uma única conta verificada; as solicitações sem autenticação e sem App Check são bloqueadas.

### Rodada de validação

- Em 11/12/2026, a conta piloto completou a experiência simulada de adulto e o servidor confirmou uma sessão válida. O estado `verified_adult_test` foi conferido no banco isolado; não é evidência de idade real.
- A opção **Iniciar nova tentativa de teste** arquiva o último resultado no servidor, gera um novo identificador de tentativa e mantém os vínculos anteriores protegidos contra reutilização. Não modifica a conta de produção. Ao testar uma idade inferior a 18 anos, não deve existir nova sessão adulta, e a confirmação do servidor deve permanecer sem resultado adulto.
- Em 11/12/2026, o operador confirmou que a simulação de menor de idade foi recusada e a tentativa interrompida não foi aprovada. O banco isolado foi consultado para confirmar que nenhuma dessas tentativas tinha estado adulto ativo. Os resultados adultos anteriores permaneceram no histórico.
- Ainda devem ser validados a recuperação, o comportamento em indisponibilidade e uma verificação Live por uma conta autorizada. Não utilizar documentos reais, biometria real ou resultados de teste como prova em produção.

### Base de produção e piloto Live privado

- `functions/kai-age-live.mjs` distingue estritamente chaves Live e Test, não aceita o endereço de teste, separa as referências e exige banco nomeado `hobbyhub-age-live`. O operador confirmou o endpoint Live `https://kai-api.k-id.com/api/v1/` e a origem web autorizada. A função HTTPS `hobbyHubAgeLive` é protegida por Firebase Authentication, e-mail verificado, App Check e lista restrita de UIDs.
- A confirmação exige sessão ativa vinculada à conta, jurisdição BR, classificação adulta e idade efetivamente aferida de pelo menos 18 anos. A autorização interna contém somente faixa 18+, emissor Live, horário da consulta e prazo. Avaliação periódica proposta: 24 horas; um resultado de teste, uma autorização expirada ou um retorno de erro não pode renovar a autorização.
- O módulo prevê chamada de revogação de sessão para um futuro processo autorizado de encerramento de conta; não disponibiliza operação de exclusão para o cliente.
- A chave Live está configurada exclusivamente no Secret Manager, como `HOBBYHUB_KAI_LIVE_SECRET`; a identidade do serviço tem acesso limitado a essa chave e ao banco Live isolado. As regras do banco negam todo acesso direto de clientes e a proteção contra exclusão está ativada. A página `kai-live.html` usa a chave publicável Live e o endereço `https://kai-api.k-id.com/fapi/v1`, depois de confirmar no servidor a autorização da conta. Reproduzir o bundle com `npm ci` e `npm run build:live` em `kai-pilot/`.
- O piloto real utiliza somente a conta autorizada pelo operador, com aviso explícito antes de abrir o fornecedor. Ele não concede nem revoga acesso a recursos da rede. Os testes simulados continuam no ambiente Test; não realizar simulações de menores usando dados reais no ambiente Live. Em 11/12/2026, a primeira aferição real foi conferida no banco isolado como `verified_adult_live`, com faixa 18+ e autorização válida.
- A prévia de entrada `/?entrada-18=1` consulta a função Live depois do login e antes de carregar perfil e assinaturas sociais. Apenas a resposta adulta Live permite abrir a interface dentro da prévia; pendência, conta não autorizada, falha de App Check e indisponibilidade mostram uma orientação. A página Live oferece retorno para essa rota. Cadastro novo permanece desativado na prévia e o login normal não é afetado. Isso é exclusivamente um ensaio de interface, não uma barreira de autorização de produção: não foram alteradas as regras do banco social nem as permissões dos membros existentes.

### Ordem de implantação e pontos de proteção

| Componente | Próxima ação antes de aplicar 18+ |
| --- | --- |
| Firebase Authentication | Manter autenticação e confirmação de e-mail; mostrar etapa de aferição a seguir. Identificar o UID pelo token verificado, nunca pelo corpo do pedido. |
| Feed, perfis, mensagens, comunidades, eventos | Revisar as regras a partir de `loggedIn()` e `isMe()`. A autorização precisa ser criada pelo servidor e consultada nas operações de dados, nunca escrita pelo cliente. |
| Áudio, galeria e Now | Aplicar o mesmo estado de produção nas funções HTTPS `privateAudio`, `privateGallery` e `hobbyHubNow`, que possuem acesso servidor a recursos. |
| Notificações push | Impedir o envio de conteúdo/notificações protegidas a contas sem autorização válida quando a restrição entrar em vigor. |
| Conta e direitos | Não bloquear autenticação, recuperação de senha, suporte, contestação ou pedido de encerramento de conta. Manter fluxo de revisão e exclusão de sessão independente da autorização social. |
| Contas existentes | Avisar antes da ativação e oferecer janela de transição; não apagar contas nem conteúdo por ausência de aferição. Validar acesso das contas autorizadas e bloqueio das demais em ambiente de teste antes de qualquer mudança real. |

Publicar o primeiro fluxo Live em piloto privado, sem alterar as regras sociais. Validar a identidade de conta, a vinculação de sessão, a revogação e a ausência de dados desnecessários antes de integrar a autorização à rede. Em seguida, revisar e testar as regras e funções com o piloto desligado e ligado. Monitorar falhas e custos; manter uma reversão clara. Nunca usar a chave de teste ou o estado de teste para liberar contas.

### Proteção no Firebase — implantação controlada

- As regras do banco social contêm um controle central de maioridade em `loggedIn()`. Em 11/12/2026 (horário de Brasília), o interruptor compilado `ageAccessSwitch()` foi habilitado após as validações, e a configuração privada `artifacts/hubbyhub-98c71/ageAccessConfig/rollout` foi criada em modo **pilot**, com exatamente uma conta autorizada. A regra geral continua desligada; `off` ou documento ausente não exige aferição, e `all` não deve ser ativado antes de preparar a expansão.
- A autorização deve estar em `ageAccessGrants/{uid}`, contendo somente `issuer: "kai-live"`, `ageBand: "18+"`, `checkedAt` e `validUntil` (milissegundos, com validade de 24 h), e o e-mail da conta precisa estar verificado. Ambas as coleções são inacessíveis para gravação, leitura ou listagem por clientes; o usuário não pode criar a própria prova. O acesso de conta encerrada permanece proibido.
- A função interna `syncAgeAccessGrant` observa alterações do registro Live da conta piloto, relê a fonte privada e espelha exclusivamente os quatro campos da autorização, sem prorrogar o prazo. Usa uma transação com ordem de leitura para evitar que um evento antigo restaure uma aprovação revogada. Revogação, ausência ou expiração substituem o espelho por um marcador sem autorização. A identidade dedicada não tem chave Kai, nem permissão de listar ou excluir documentos; os papéis personalizados são condicionados a cada banco. A escrita no banco principal ainda é uma permissão de banco, não de coleção: o gatilho não é um endpoint público, valida UID e só escreve nos caminhos de autorização e controle.
- `ageAccessCheck/{uid}` é uma verificação de permissão de leitura para a própria conta, sem conteúdo sensível. As funções de áudio, galeria e Now consultam esse caminho quando o parâmetro `HOBBYHUB_AGE_ACCESS_CHECKS_ENABLED` está ativado para os UIDs inscritos no piloto; as demais contas não passam por essa consulta. O filtro de notificações também só avalia o piloto. Para ampliar o lançamento será necessário revisar explicitamente essa lista e estender os controles; não ativar `all` com funções ainda restritas ao piloto.
- A rota normal de login consulta `ageAccessEnrollment/{uid}`, que não revela a lista; somente a conta inscrita recebe permissão de consulta. Para o piloto, a interface revalida a sessão Live antes de abrir os dados sociais, aguarda a autorização do Firebase e tenta renovar enquanto a sessão está aberta em intervalos de seis horas. A autorização expira mesmo se não houver nova comunicação. O resultado de uma indisponibilidade do fornecedor não prorroga o prazo. A revogação automática por webhook da Kai e as mudanças de titularidade/e-mail ainda exigem implementação e revisão para escala.
- Recuperação de senha, autenticação e suporte não dependem da aprovação. A regra de pedidos de encerramento mantém o acesso do titular autenticado e dos revisores já autorizados, mesmo que não tenham aferição. A futura tela de entrada terá de disponibilizar a solicitação de encerramento e revisão antes do acesso social geral.
- Validação no emulador: interruptor desligado mesmo com configuração geral; piloto apenas para UID listado; modo geral; ausência, expiração, origem de teste, data futura e campos forjados de autorização; tentativa de escrever a configuração ou o próprio grant; conta sem e-mail verificado; feed, perfis, grupos, eventos e conversas; pedido de encerramento e reversão. Regressões das regras existentes de mensagens, denúncias e encerramento também foram exercitadas.
- Ativação do piloto: espelho real confirmado com os quatro campos exatamente iguais ao registro Live e prazo preservado; sincronizador interno processou o evento com sucesso; dez funções sociais confirmadas ativas com o mesmo único UID; interface de recuperação publicada; testes de regressão de mensagens e moderação passaram no emulador também com a regra de idade ativa para um remetente fictício verificado. Configuração de piloto conferida após publicação no Firebase. A próxima validação é o uso real pelo participante. Manter `all` desligado. A reversão é pela configuração `mode: 'off'` e, se necessário, retorno do interruptor a false e desativação das funções auxiliares.

### Expansão voluntária de adultos

- A primeira conta confirmou o funcionamento normal. Novos voluntários com e-mail verificado e concordância explícita são admitidos por convites privados `ageAssuranceInvitations/{uid}` no banco Live, com validade máxima de sete dias. A função Live e o sincronizador verificam a autorização de convite no servidor, sem aceitar indicação de idade ou UID pelo cliente. A existência do convite não representa maioridade.
- O novo participante pode utilizar a página Live, mas não integra automaticamente a lista de restrição social. A ampliação da regra exige resultado real confirmado, autorização sincronizada e confirmação do participante para a etapa de restrição, além da atualização alinhada das funções sociais.

### Conferência prévia de uma expansão

O utilitário de leitura `scripts/check-age-rollout.mjs` compara a configuração atual, as contas propostas, as autorizações Live e seus espelhos e as configurações ativas das dez funções sociais e das duas funções de aferição e sincronização. Recebe um token administrativo existente exclusivamente pela variável de ambiente de processo `HOBBYHUB_PREFLIGHT_ACCESS_TOKEN` e os e-mails das pessoas autorizadas como argumentos. A saída contém apenas verificações booleanas e números ordinais, não os registros ou identificadores. Não registra nem altera nenhuma conta. A consulta de titulares usa o endpoint administrativo de leitura de Authentication. Não inspeciona o conteúdo compilado das funções nem substitui a validação das regras e os testes ponta a ponta.

- A lista de entrada deve incluir todos os participantes atuais e os candidatos. O código rejeita modo geral, listas duplicadas ou participantes atuais omitidos, conta encerrada/desativada, e-mail não verificado, convite expirado, origem de teste, autorização divergente/expirada e funções que ainda apontam a outra lista.
- Um resultado negativo na lista ampliada significa que ela não está pronta: não altera a configuração em vigor. Conferir também a lista atual isoladamente para distinguir uma expansão pendente de uma inconsistência no piloto existente.
- Saída 0 significa aptidão técnica para **revisão pelo operador**, não consentimento nem ativação automática. Saída 1 indica pendências; 2 indica que não foi possível concluir a conferência. Não usar a saída como autorização para ampliar o acesso; a concordância de cada participante e a revisão das regras, de custos e do plano de reversão são separadas.
- Preparação da ampliação: primeiro comprovar o resultado da segunda conta e obter concordância para a regra obrigatória; em seguida, alinhar a lista nas funções sem alterar a configuração do Firestore; verificar o estado com o utilitário e somente então considerar a alteração controlada da lista de regras. Se a publicação falhar, manter o piloto atual.
- Conferência inicial de 12/12/2026: piloto de uma conta tecnicamente consistente; expansão ainda não pronta enquanto o segundo convite aguardava resultado.
- Ativação posterior em 12/12/2026: segunda aferição Live bem-sucedida, confirmação do participante, espelho válido e idêntico à fonte. As duas funções de aferição/sincronização e as dez funções sociais foram atualizadas com exatamente as duas contas. A identidade dedicada permaneceu como única invocadora do sincronizador. O emulador verificou que a segunda conta inscrita é bloqueada sem autorização, recebe acesso com a prova válida e perde acesso após revogação, sem afetar a primeira ou um terceiro membro não inscrito. A configuração foi atualizada exclusivamente no campo `pilotUids` com pré-condição de versão, e a conferência posterior confirmou as duas contas inscritas e elegíveis, as funções alinhadas e o modo `pilot`. A configuração geral das demais contas permanece inalterada. Revalidar uso real de ambas as contas; não ativar `all`.

**Texto proposto para a etapa futura de cadastro/login (ainda não publicado):**

> Confirme sua faixa etária. O HobbyHub será disponibilizado inicialmente a pessoas com 18 anos ou mais. Para concluir essa etapa, você poderá realizar a aferição por meio da k-ID. Seu resultado será confirmado pelo servidor antes do acesso às funcionalidades. Se não conseguir concluir ou discordar de um resultado, procure o suporte; você também poderá solicitar o encerramento de sua conta.

Antes de publicar esse texto, atualizar os Termos e a Política de Privacidade com a configuração real da Kai, o aviso de transição, a finalidade e base jurídica aplicável, as categorias de dados e os fornecedores, a retenção, direitos de revisão e exclusão e transferências internacionais. Validar os contratos e a avaliação de riscos; não prometer que o fornecedor não retém dados sem confirmação de sua política e condições aplicáveis.

## Preparação para produção 18+

1. Validar com a Kai o método de comprovação, a estrutura do resultado, o tratamento de erros e o comportamento após expirar ou revogar uma sessão.
2. Exercitar a experiência com casos simulados de adulto, menor, resultado pendente, falha, repetição de token e troca de conta. Testar a contestação e a acessibilidade.
3. Preparar registro de produção separado do ambiente de teste. Garantir que a autorização seja verificada também nas regras e funções do servidor para feed, mensagens, mídia, eventos e Now. Uma indicação na interface não é uma barreira de segurança.
4. Planejar a transição das contas existentes, o canal de revisão e as alterações de Termos e Política de Privacidade antes de ativar a restrição, incluindo o fornecedor, as finalidades, a retenção e as transferências de dados. Integrar a exclusão de sessão na Kai (`/session/delete`) ao encerramento de contas. Documentar os testes e a avaliação de riscos.
5. Ativar a restrição de produção somente com o resultado de produção validado, mecanismo de revisão acessível e fluxo de recuperação definido.

## Vínculo com responsáveis (fase futura)

A Kai informou anteriormente que o produto disponível para o HobbyHub oferecia consentimento parental verificável, mas não vinculação contínua nem supervisão parental. A documentação pública atual da k-ID apresenta o [Family SDK](https://docs.k-id.com/family-sdk/overview), que inclui vinculação e gestão parental, com React para a web, e descreve sua integração com CDK. O operador não localizou a seção no projeto Kai Live; confirmar com a k-ID se o recurso está disponível no contrato/produto específico, em um ambiente separado. Não alterar o App type Adults only do projeto Live já validado. Consentimento isolado, uma conta adulta ou um convite não constituem prova de responsabilidade legal.

### Primeira estrutura simulada

- `functions/family-protection-test.mjs` é uma máquina de estados de demonstração, não exportada por nenhuma função HTTPS. Exige prova etária de ambas as contas e confirmação de vínculo legal por uma fonte confiável separada, com ambiente de teste, identificação correspondente e validade. Sem esse provedor o vínculo não avança.
- O convite fictício é de uso único, expira em 30 minutos e guarda só o hash; o menor não pode aprovar o próprio vínculo nem alterar controles. Um responsável não relacionado não recebe permissão. Revogação e revisão interrompem a autorização simulada.
- As propostas de perfil privado, leitura de comunidades adequadas e chat restrito a contatos aprovados são conservadoras. A política de teste bloqueia chat público, conversas aleatórias, exposição de localização, mídias, Now e encontros presenciais. Mesmo o responsável não pode sobrepor as restrições; a permissão do provedor e a verificação de contatos seriam exigidas no servidor. O limite diário é uma preferência de demonstração, não um contador de uso implementado.
- A avaliação simulada exige também provas atuais da maioridade do responsável **e** da sua relação legal com aquela conta adolescente. Se qualquer evidência estiver ausente, revogada, expirada ou pertencer a outra pessoa, a avaliação retorna apenas acesso ao suporte/revisão. A prévia permite simular a expiração e observar a suspensão dos controles. Isso não equivale a uma integração real de revalidação do fornecedor.
- A página `familia-previa.html` é exclusivamente ilustrativa, com identidades fictícias, sem login, Firebase, dados, rede ou gravação. Nenhum menor real é convidado ou vinculado nesta fase. A faixa mínima e classificação do produto ainda devem ser definidas. O lançamento para adolescentes depende de avaliação de riscos, controles adequados às idades, integração de evidências legais, supervisão, revogação, moderação, direitos e revisão dos documentos publicados.

- A conta de um responsável deve passar por verificação adulta e um procedimento adequado para confirmar a condição de responsável legal.
- O futuro vínculo deve ser criado no servidor, registrar as duas contas em identificadores privados, ter confirmação explícita do responsável e suportar estados pendente, ativo, revogado e em revisão.
- A conta do menor não poderá criar ou aprovar seu próprio vínculo. Cada alteração de permissão deverá verificar a titularidade e o estado atual do vínculo.
- Definir as permissões e salvaguardas por faixa etária, protegendo perfis, localização, contatos, mensagens e encontros. Preparar supervisão até os 18 anos e reavaliação na transição de faixa etária.
- Implementar e testar contestação, revogação, troca de responsável, exclusão, retenção e revisão jurídica antes de abrir o acesso aos menores.

Referências:

- [Kai](https://k-id.com/products/kai)
- [Troca do token de resultado](https://docs.k-id.com/api/endpoints/claim-client-token)
- [Consulta de sessão](https://docs.k-id.com/api/endpoints/get-session)
- [Guia de aferição de idade da ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-mecanismos-de-afericao-de-idade.pdf/@@display-file/file)
