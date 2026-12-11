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
- Cenários seguintes: menor proibido, falha simulada, desafio pendente ou interrompido, nova aprovação adulta. Não utilizar documentos reais, biometria real ou resultados de teste como prova em produção.

## Preparação para produção 18+

1. Validar com a Kai o método de comprovação, a estrutura do resultado, o tratamento de erros e o comportamento após expirar ou revogar uma sessão.
2. Exercitar a experiência com casos simulados de adulto, menor, resultado pendente, falha, repetição de token e troca de conta. Testar a contestação e a acessibilidade.
3. Preparar registro de produção separado do ambiente de teste. Garantir que a autorização seja verificada também nas regras e funções do servidor para feed, mensagens, mídia, eventos e Now. Uma indicação na interface não é uma barreira de segurança.
4. Planejar a transição das contas existentes, o canal de revisão e as alterações de Termos e Política de Privacidade antes de ativar a restrição, incluindo o fornecedor, as finalidades, a retenção e as transferências de dados. Integrar a exclusão de sessão na Kai (`/session/delete`) ao encerramento de contas. Documentar os testes e a avaliação de riscos.
5. Ativar a restrição de produção somente com o resultado de produção validado, mecanismo de revisão acessível e fluxo de recuperação definido.

## Vínculo com responsáveis (fase futura)

A Kai informou que seu produto atual oferece consentimento parental verificável, mas não inclui vinculação contínua de contas nem supervisão parental. Portanto, o consentimento isolado não deve ser interpretado como vínculo legal ou autorização permanente.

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
