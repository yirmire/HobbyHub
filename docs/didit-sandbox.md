# Piloto 18+ da Didit no HobbyHub

O piloto roda apenas com os emuladores Firebase `demo-hobbyhub`. O servidor local exige uma chave `sk_test_…` e consulta o ambiente da aplicação antes de cada criação. Também envia um cenário que a Didit documenta como exclusivo de sandbox. A Didit informa que sessões de sandbox ficam fora da cobrança e que a organização pode criar até 500 sessões por 24 horas. [Sandbox](https://docs.didit.me/integration/sandbox-testing) · [Aplicações](https://docs.didit.me/console/applications)

## Configurar o sandbox

1. Abra o [painel da Didit](https://business.didit.me/) e entre em **Test mode**. Use o plano **Free**. Nenhum cartão ou recarga é necessário para o sandbox.
2. Em **Workflows**, configure um fluxo de teste para pessoa com um passo de **ID Verification** somente e idade mínima de **18 anos**, com negativa abaixo desse limiar. Garanta que o resultado de teste exponha `id_verifications[].age` e `id_verifications[].status`. Anote o **Workflow ID** estável, que é um UUID diferente do ID de uma versão específica. Use os documentos de exemplo do sandbox. A captura de documento real ou selfie pode armazenar mídia no fornecedor mesmo em sandbox. [Configuração do fluxo](https://docs.didit.me/management-api/workflows/feature-configs) · [Documentos de teste](https://docs.didit.me/integration/sandbox-testing)
3. Em **Developers → API keys**, obtenha uma chave do **Test mode**. Se usar uma chave com escopo restrito, inclua leitura de sessões, criação de sessões e leitura de webhooks para a confirmação de ambiente. O piloto não registra webhooks. Se a aplicação não tiver destinos, ele consulta uma sessão de exemplo da Didit para confirmar que a API responde com `environment: sandbox`. Se os exemplos foram removidos, restaure-os pela faixa **Example data** no sandbox. [Chaves da API](https://docs.didit.me/console/api-keys) · [Dados de exemplo](https://docs.didit.me/integration/sandbox-testing)
4. Na sua cópia local, crie o arquivo `kai-test/.didit.local` com as duas linhas abaixo, substituindo as reticências. O arquivo fica fora do Git e do diretório servido no navegador.

```dotenv
DIDIT_SANDBOX_API_KEY=sk_test_...
DIDIT_SANDBOX_WORKFLOW_ID=...
```

## Abrir no Windows

Na raiz da branch `codex/didit-age-sandbox`, instale as dependências, gere o frontend e inicie Auth e Firestore locais.

```powershell
npm.cmd ci --prefix kai-test
npm.cmd run build --prefix kai-test
npx.cmd firebase-tools emulators:start --only auth,firestore --project demo-hobbyhub --config firebase.kai.json
```

Abra outros dois PowerShells na mesma pasta. Rode um comando em cada janela.

```powershell
node .\kai-test\didit-server.mjs
```

```powershell
py -m http.server 3000 --bind 127.0.0.1 --directory kai-test/.web
```

Abra [HobbyHub com Didit](http://localhost:3000/?didit=1). Crie uma conta fictícia e confirme seu e-mail pelo link impresso no Auth Emulator. Clique em **Verificar idade com a Didit** e escolha **Simular adulto** ou **Simular menor**. Abra a sessão hospedada em outra aba, use somente o material de exemplo e, ao voltar, clique em **Consultar resultado**. Use uma segunda conta fictícia para o cenário de menor. Uma conta que já possua aprovação local vigente de outro teste passa pela mesma regra de acesso do Firebase.

O servidor associa o ID da sessão e uma referência aleatória à conta autenticada antes de entregar o link. Ele consulta apenas a sessão armazenada para aquela conta e exige correspondência de ambiente, sessão, referência, fluxo e cenário. Para liberar acesso, também exige uma decisão automática aprovada e um único resultado documental sintético com idade inteira de pelo menos 18 anos. Nenhum documento, idade, resposta completa ou URL hospedada é gravado no Firebase.

Os testes automatizados usam respostas simuladas e os emuladores locais. A validação real com a API da Didit depende de uma chave e de um fluxo de sandbox do HobbyHub. Este piloto não valida o tratamento de dados reais nem resolve o caso de uma pessoa completar a verificação usando o link de outra. A integração do Kai continua no seu PR próprio.
