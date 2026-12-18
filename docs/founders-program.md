# HobbyHub Founders 2.0 — proposta de programa, ainda não ativado

Objetivo: pertencimento e reconhecimento dos membros iniciais, sem incentivos financeiros, competição por quantidade de publicações ou vantagens de moderação. A campanha dos 50 membros fundadores é uma meta histórica, não evidência de 50 inscrições aprovadas.

## Critérios propostos para aprovação do responsável
- Elegibilidade: membro que recebeu e aceitou convite específico para Founders, conta ativa e acesso social permitido pelas regras vigentes. Nunca inferir status por data de cadastro, nome, seguidores ou autoatribuição. Não exigir divulgação pública de identidade, nem usar dados de aferição etária no selo.
- Limite: até 50 reconhecimentos históricos, condicionado à revisão da lista legítima e registros de aceitação. Definir se vagas revogadas podem ser reocupadas antes de implementar. Não inventar membros nem publicar contador não verificado.
- Reconhecimento: selo opcional no perfil, agradecimento institucional, convite voluntário a testes e canal de sugestões existente. Nenhuma promessa de dinheiro, propriedade, participação societária, benefícios premium futuros ou privilégio de segurança.
- Participação: feedback voluntário, direito de recusar sem perder acesso social. Não atrelar selo a número de posts, streak, tempo de tela ou convites.
- Privacidade: optar por exibir ou ocultar o reconhecimento, retirar consentimento de divulgação, eliminar dados nos fluxos existentes de encerramento conforme política aprovada. Sem lista pública de participantes por padrão.

## Arquitetura candidata
Registro de concessão server-owned e separado de perfil editável. Escritas apenas por operador autorizado e auditado; emissão idempotente com limite transacional, revogação explícita e validação de conta. Projeção pública somente do sinal de exibição autorizado, sem motivo, data ou informações internas. Regras Firestore devem negar autoatribuição, listagem indevida, escalada de privilégios e escrita de terceiros; considerar caches, clientes offline, revogação e encerramento. Não modificar perfil/regras antes de aprovação e testes de emulador.

## Entrega inicial
O feed Discover/Daily inclui convite genérico para feedback, aproveitando o formulário existente, aberto a todos. Não é uma concessão Founders nem inscrição automática. A próxima implementação de reconhecimento depende de aprovação dos critérios, inventário de convites, definição da fonte e testes. Nenhum benefício contratado, nova coleta, despesa ou publicação nesta etapa.
