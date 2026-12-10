# Acesso 18+ no HobbyHub

**PR de desenvolvimento. O verificador aceita apenas o ambiente de teste do Kai e roda somente nos emuladores locais com o projeto fictício `demo-hobbyhub`. As regras desta branch bloqueariam as áreas privadas em produção sem um emissor de aprovações de produção.**

## Compatibilidade e escopo do Kai

- A página do Kai informa que o plano inclui aferição de idade, com gratuidade para os primeiros 10.000 usuários ativos por mês por aplicativo e cobrança de US$ 0,02 por usuário adicional. Os termos contam IDs de sessão distintos em produção, inclusive quando um usuário recebe um novo ID. O modo de teste fica fora da contagem. Antes de qualquer uso real, confirme no painel ou com o suporte se há um limite rígido que impeça cobrança. [Página do Kai](https://k-id.com/products/kai) · [Termos do Kai](https://www.k-id.com/kai/terms-of-service)
- O pacote publicado `@k-id/core-react@1.0.0` requer React e React DOM 18 ou 19. O HobbyHub continua em HTML, CSS e JavaScript nativos no GitHub Pages. A montagem React e o build existem apenas no componente local de verificação, que usa localização oficial `ptBR` e cores da HobbyHub. [Pacote npm](https://www.npmjs.com/package/@k-id/core-react) · [SDK oficial](https://github.com/kidentify/k-id-core-sdk-react)
- O passo **Set up your server**, copiado do painel Kai, especifica `/client/claim`, `/challenge/get-status`, `/session/get` e `/session/delete` no host de teste. O esquema publicado com o SDK descreve `ageVerification.verifiedAge` como idade provada e `ageVerification.verifiedAt` como data da aferição. O backend exige `jurisdiction` igual a `BR`, o ID da sessão que salvou, idade inteira de pelo menos 18 anos e uma data de aferição válida. Idade declarada, `ageStatus`, permissões, callback e `PASS` de um desafio não liberam o acesso. O servidor mantém o bloqueio se os campos estiverem ausentes ou o formato divergir da implementação. O teste manual confirmou que o endpoint de teste retornou os campos exigidos no cenário adulto simulado. O nível de garantia do método para usuários em produção ainda precisa ser avaliado. [SDK oficial](https://github.com/kidentify/k-id-core-sdk-react)
- O portal público de documentação e o catálogo oficial de habilidades descrevem CDK e AgeKit+, inclusive endpoints, webhooks e credenciais próprios. Nenhum desses contratos foi utilizado como evidência de disponibilidade no Kai gratuito. O SDK React documenta que suas chamadas de navegador são assinadas para a URL do Kai e devem chegar diretamente ao provedor. [Documentação](https://docs.k-id.com/) · [Agent Skills](https://docs.k-id.com/get-started/agent-skills) · [Repositório das habilidades](https://github.com/kidentify/skills)

## Arquitetura e controles

| Superfície | Arquitetura e controle desta branch |
| --- | --- |
| Cadastro e autenticação | Firebase Authentication com e-mail e senha, confirmação de e-mail, recuperação e observação de sessão. A autenticação permite consultar a própria elegibilidade. A criação ou migração do perfil, os listeners de dados e o registro de push começam apenas depois da confirmação do servidor. A regra vale para contas novas e existentes. |
| Feed, perfis, comunidades, eventos e mensagens | As regras do Firestore mantêm as verificações existentes de autoria, participação, moderação e encerramento. A função comum de autorização também exige elegibilidade vigente, inclusive em chamadas diretas ao Firestore. A coleção `adultAccess` permite apenas leitura individual pelo titular autenticado com conta ativa. A criação e alteração por clientes são negadas. |
| Áudio, galeria e HobbyHub Now | As três Cloud Functions HTTP verificam a conta Firebase e consultam sua elegibilidade. O banco separado do Now permanece reservado ao servidor por regras e IAM. App Check continua conforme a configuração de cada função. Push verifica a elegibilidade do autor e do destinatário, inclusive para aparelhos registrados anteriormente. |
| Storage e links | As regras do Storage negam acesso direto de clientes. As funções existentes leem e escrevem objetos privados com IAM. URLs externas já publicadas estão sob o controle dos seus hospedeiros. |
| Privacidade e suporte | Conta autenticada sem aprovação ainda pode exercer direitos pelo canal de privacidade. O Firestore conserva o acesso do titular autenticado à própria solicitação de encerramento e permite abri-la com e-mail confirmado. A tela de bloqueio oferece o contato de suporte. |

O documento `adultAccess/{uid}` guarda a versão da política e o vencimento. Uma aprovação de teste dura até 24 horas e nunca ultrapassa 30 dias contados desde a aferição. A remoção do registro revoga a permissão. A Function exige e-mail Firebase confirmado e associa tentativa, desafio e sessão ao UID no Firestore privado. O hash do token é reservado em transação antes do resgate, com vencimento de 24 horas. O Kai informa que o token original vence em 10 minutos. Nenhum token original, idade declarada, fotografia facial, documento ou payload do provedor é gravado pela HobbyHub. O componente envia a informação necessária diretamente ao Kai.

O navegador consulta o servidor ao receber `onSession` e após o resgate. O servidor usa o ID privado do desafio para consultar o Kai, promove apenas um desafio com `PASS` e então busca a sessão. Uma sessão meramente declaratória continua restrita e pode passar pela etapa de aferição do SDK. Cancelar ou fechar o widget mantém a conta bloqueada quando não houve aprovação. Os estados de tentativa e o acesso já concedido podem ser consultados ao retomar a sessão. A exclusão individual de uma conta do Firebase aciona a revogação e a exclusão das sessões Kai de teste conhecidas, com repetição em caso de erro. A instrução do painel não inclui cancelamento de desafio pendente. A exclusão em lote do Firebase Admin não dispara o evento individual e exige tratamento próprio.

## O que confirmar no painel Kai

1. Abra o produto HobbyHub no [portal do k-ID](https://portal.k-id.com), em modo de teste. Autorize `http://localhost:3000` como origem da chave publicável `kgp_test_…`. Use o par `kgp_test_…` e `kgs_test_…` do mesmo produto. Cada valor fica no local indicado abaixo. O teste do HobbyHub no Windows funcionou com `localhost`, enquanto o Kai devolvia HTTP 403 para `http://127.0.0.1:3000`.
2. Confirme a configuração de produto exclusivo para adultos no Brasil e obtenha os casos oficiais para idade de 18, menores, autodeclaração, cancelamento e falha. Verifique o nível de garantia do método selecionado e como o Kai comunica revogação e renovação.
3. O suporte do Kai confirmou no chat do produto HobbyHub (ID 21217) que o `claimToken` é entregue e resgatado uma única vez, que o SDK usa DPoP contra falsificação de tokens e que o Kai **não oferece ID externo nem nonce** para esse fluxo. O resgate bem-sucedido confirma a autenticidade do token no Kai. A proteção descrita pelo suporte não fornece ao servidor um vínculo entre esse token e um UID Firebase. A transação local impede reuso e vincula a sessão à primeira conta que apresentou o token de forma aceita. O contrato atual não permite confirmar se é a conta que iniciou a aferição caso um token genuíno ainda não consumido seja apresentado em outra conta.

## Critérios para avançar além do teste local

1. **Vinculação à conta.** O contrato atual do Kai deixa esse requisito em aberto para produção. Se a vinculação for obrigatória, é preciso um contrato de aferição cuja resposta autenticada permita ao servidor associar a prova à tentativa ou conta antes de liberar acesso. O e-mail enviado pelo cliente, um ID de sessão informado pelo navegador e o ID de tentativa local não satisfazem essa condição. A integração mantém o escopo de teste enquanto essa decisão estiver pendente.
2. **Validação em ambiente separado.** Com um contrato que vincule a prova à conta, valide que o servidor rejeita a tentativa de outra conta mesmo antes do primeiro resgate. Cubra também aprovação, negativa, cancelamento, revogação e expiração. Mantenha credenciais de teste e live separadas. Use um ambiente Firebase autorizado e separado para validar hostname, CORS, IAM, Secret Manager e chamadas do navegador. Os emuladores cobrem os testes locais enquanto esse ambiente não existe.
3. **Retenção e operação.** Defina a política de limpeza dos registros de resgate. O campo `expiresAt` em `kaiClaimDigests` registra o vencimento, mas o Firestore só remove o documento automaticamente se uma política de TTL for configurada. Confirme com o Kai o canal de revogação e com a equipe responsável o prazo de acesso, o atendimento de falsos resultados e o custo antes de ativar recursos fora do emulador.
4. **Liberação.** A Function atual exige emuladores locais e chaves de teste. Uma etapa de entrega futura precisa definir o verificador autorizado, uma forma de avaliar contas novas e existentes com as mesmas regras e um procedimento de reversão que preserve a proteção dos dados. Valide a coordenação entre frontend, regras do Firestore e Storage e Functions antes de pedir aprovação para publicar. A aplicação isolada das regras desta branch bloquearia contas sem uma aprovação vigente.

## Alternativas com sessão criada pelo servidor

| Opção | Como o servidor associa o resultado à conta | Condições conhecidas |
| --- | --- | --- |
| Didit | A API cria a sessão com uma referência opaca da conta em `vendor_data`. A consulta autenticada devolve essa referência, `session_id`, `workflow_id` e o estado. Um fluxo de aferição ISO/IEC 27566-1 devolve apenas a decisão de idade em produção, segundo a documentação. | Sandbox gratuito, com até 500 criações em 24 horas por organização. A estimativa facial em produção custa US$ 0,10 por consulta. A verificação por documento tem preço próprio. A Didit divulga crédito mensal gratuito de US$ 10 para cadastro com e-mail profissional e informa que as consultas param quando o saldo acaba, salvo se a recarga automática estiver ativada. [Criar sessão](https://docs.didit.me/sessions-api/create-session) · [Consultar resultado](https://docs.didit.me/sessions-api/retrieve-session) · [Aferição de idade](https://docs.didit.me/core-technology/age-estimation/overview) · [Sandbox](https://docs.didit.me/integration/sandbox-testing) · [Preços](https://didit.me/pricing/) |
| Yoti Age Verification | A API cria uma sessão com limiar de idade e retorna um ID com vencimento. O HobbyHub pode salvar esse ID por conta antes de abrir o fluxo e consultar o resultado via API. | Existe sandbox documentado. O onboarding solicita dados de faturamento, e o preço aplicável ao HobbyHub não foi confirmado. [Criar sessão](https://developers.yoti.com/age-verification/create-a-session) · [Resultados](https://developers.yoti.com/age-verification/results) · [Sandbox](https://developers.yoti.com/age-verification/sandbox-introduction) · [Onboarding](https://developers.yoti.com/age-verification/onboarding) |
| k-ID AgeKit+ | O servidor inicia a verificação, recebe um ID próprio para cada tentativa e consulta o resultado por esse ID. | Usa credenciais do Compliance Studio. A disponibilidade e o preço para o HobbyHub não foram confirmados, e essa API não faz parte do contrato do Kai gratuito validado aqui. [Guia oficial](https://docs.k-id.com/agekit-plus/quick-start) |

**Candidato para o próximo teste local:** Didit no sandbox, com um fluxo dedicado a 18+ e somente dados simulados. Antes de qualquer chamada de criação, confirme o modo sandbox da chave. O sandbox pode armazenar mídias reais se forem capturadas, então use cenários de teste do fornecedor sem enviar documentos, selfies ou dados de usuários.

O servidor cria a sessão para uma conta Firebase autenticada e salva o ID do provedor com uma referência opaca antes de abrir o link. A URL de retorno apenas informa que o usuário voltou. A liberação exige a consulta autenticada da sessão salva, a conferência do fluxo de 18+ e uma decisão final aprovada, sem aprovação manual que contrarie o resultado de idade. Os testes devem cobrir adulto, menor, ausência de resultado, cancelamento, sessão vencida, falha do provedor e tentativa de consultar ou usar uma sessão que tenha sido criada para outra conta. A associação à conta impede que o sistema credite o resultado a outra conta. Um link hospedado ainda pode ser compartilhado e essa associação, por si só, não demonstra quem o concluiu.

Esta comparação foi documental. Nenhuma conta, chave, cobrança ou sessão foi criada, e a integração Kai continua sendo a única implementada nesta branch.

## Configuração segura para quem só tem o Firebase de produção

O emulador usa um projeto fictício, sem criar recursos no Console Firebase. Coloque `KID_PUBLISHABLE_KEY=kgp_test_…` em `kai-test/.env.local`. A Function vinculou a credencial privada com `defineSecret('KID_SECRET_KEY')`. A forma oficial de usar esse parâmetro localmente é o override `kai-test/.secret.local`, que está ignorado pelo Git. O comando Bash abaixo recebe a chave silenciosamente e cria o arquivo com permissão restrita. Se já houver um arquivo, edite-o de forma privada. [Segredos no emulador](https://firebase.google.com/docs/functions/config-env#secrets-and-credentials-in-the-cloud-functions-emulator)

```sh
(umask 077; set -o noclobber; read -rs -p 'Chave secreta de teste do Kai: ' kai_test_secret
printf '\n'
printf 'KID_SECRET_KEY=%s\n' "$kai_test_secret" > kai-test/.secret.local)
```

O único projeto Firebase disponível é o de produção. Nenhum segredo foi cadastrado nele. Se a equipe tiver um projeto de desenvolvimento separado no futuro, o comando `npx firebase-tools functions:secrets:set KID_SECRET_KEY --project ID_DO_FIREBASE_DE_TESTE` cadastra o valor via prompt do Secret Manager. A Function desta branch continua restrita ao emulador. Consultas de regras a documentos adicionais e verificações de push podem aumentar leituras e latência em uma implantação futura. [Firebase Secret Manager](https://firebase.google.com/docs/functions/config-env#secret-manager)

## Riscos e obrigações da HobbyHub

- **LGPD.** Determine a base legal de cada operação, documente finalidade, necessidade e retenção, mantenha registro das operações e avalie um RIPD. Confirme os papéis de controlador e operador, suboperadores, local de tratamento, salvaguardas para transferências internacionais, descarte e atendimento a direitos. O tratamento eventual de biometria ou documento pelo provedor exige avaliação própria, ainda que a HobbyHub só receba o resultado. Avalie a base para dados sensíveis quando aplicável e o melhor interesse no tratamento que alcance menores. Mantenha canal de contestação e revisão de negativa automatizada, além de processo de resposta e comunicação de incidentes. [LGPD](https://www.lexml.gov.br/urn/urn:lex:br:federal:lei:2018-08-14;13709) · [Termos do Kai e tratamento de dados](https://www.k-id.com/kai/terms-of-service)
- **ECA Digital.** Avalie se a HobbyHub é de acesso provável por crianças e adolescentes apesar da política 18+. Analise os riscos de conteúdo, mensagens, comunidades, mídia e encontros. Valide a confiabilidade, proporcionalidade, acessibilidade e resistência à fraude do método, inclusive perto do limiar, e revise deveres de prevenção, denúncia, moderação e transparência com assessoria jurídica. Uma política de acesso 18+ requer controles efetivos e acompanhamento das orientações da ANPD. [Lei 15.211/2025](https://www.lexml.gov.br/urn/urn:lex:br:federal:lei:2025-09-17;15211) · [Decreto 12.880/2026 e orientações da ANPD](https://www.gov.br/anpd/pt-br/assuntos/eca-digital)
- **Controles fora do Git.** Verifique, em ambiente autorizado, as regras publicadas de cada bucket, IAM, URLs assinadas, tokens de download Firebase e o acesso público do Google Cloud Storage. Regras Firebase não substituem IAM. Revise URLs externas antigas e retire links públicos ou transfira seu conteúdo para armazenamento privado quando a política exigir. Uma revogação futura não recolhe conteúdo guardado por usuários ou notificações já entregues.
- **Migração.** Atualize termos e aviso de privacidade antes de encaminhar pessoas para o provedor. Planeje a comunicação e revalidação das contas existentes, exclusão de dados de contas restritas e acesso aos canais de suporte. Confirme que os fluxos de perfil e moderação funcionam no ambiente de desenvolvimento e que as regras, Functions e frontend serão ativados de forma coordenada após o teste do provedor.

## Como testar localmente

```sh
npm ci --prefix kai-test
npm run build --prefix kai-test
npx firebase-tools emulators:start --only auth,firestore,functions --project demo-hobbyhub --config firebase.kai.json
```

Em outro terminal, sirva **apenas a pasta pública gerada** com `python3 -m http.server 3000 --bind 127.0.0.1 --directory kai-test/.web`. Abra `http://localhost:3000/?kai=1`, crie uma conta fictícia e confirme o e-mail pelo link que o Auth Emulator imprime. Use **Verificar idade com o Kai** e os cenários de teste autorizados pelo fornecedor. O conteúdo privado usa Firestore local, e o HobbyHub Now não se conecta à produção nesse modo.

### Alternativa HTTP para o Windows

Se o emulador de Functions registrar `Listening to port` em um canal `fire_emu_…` e a requisição HTTP travar, mantenha Auth e Firestore abertos. Na raiz do repositório, rode `node kai-test/local-server.mjs` em outro terminal e abra `http://localhost:3000/?kai=1&kai-http=1` após reconstruir o frontend. O servidor alternativo usa a mesma Function em `127.0.0.1:5002`, com os mesmos arquivos locais de chaves e os mesmos controles. Caso esteja iniciando do zero, pode iniciar apenas Auth e Firestore com `--only auth,firestore`. O evento automático de exclusão de conta continua sendo um teste separado do emulador de Functions.

```sh
node --check app.js
node --test tests/*.test.mjs
npx firebase-tools emulators:exec --only auth,firestore --project demo-hobbyhub --config firebase.kai.json 'node tests/kai-test.emulator.mjs'
npm ci --prefix functions
npx firebase-tools emulators:exec --only auth,firestore,storage --project demo-hobbyhub 'node tests/adult-access.emulator.mjs && node tests/messages.emulator.mjs && node tests/account-closure.emulator.mjs && node tests/hobbyhub-now-live-flow.emulator.mjs'
```

Os cenários automatizados usam Auth e Firestore reais do emulador e respostas sintéticas do Kai. Eles cobrem limiar de 18, idade declarada, resposta adulterada, reuso e resgate concorrente, acesso direto, promoção de desafio, indisponibilidade, revogação e exclusão.

No teste manual do produto HobbyHub em 10 de dezembro de 2026, o Kai enviou um link por e-mail e apresentou a aferição em **Test Mode** com **Use Mock Data**. Após a conclusão do cenário adulto, o HobbyHub exibiu a tela de boas-vindas da área privada. No cenário de menor, o Kai mostrou a restrição de idade e a conta continuou bloqueada. Esse teste confirmou o fluxo com o serviço Kai de teste e dados simulados do próprio fornecedor. O teste manual de bloqueio evidencia a barreira inicial do Kai. A rejeição pelo backend de uma sessão com prova aferida de idade inferior a 18 foi verificada com respostas sintéticas nos testes automatizados.
