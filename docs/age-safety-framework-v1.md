# HobbyHub Age Safety Framework 1.0

**Status:** proposta técnica, não aprovada para produção. 11/12/2026. Escopo inicial: Brasil, web, uma única marca. Este documento define requisitos; não representa conformidade certificada, implementação ou autorização de lançamento.

## 1. Decisões de produto

- Preservar o modelo 18+ como política de lançamento; esta especificação não altera o acesso em produção.
- Piloto Teens 16–17 somente após aprovação formal de todos os requisitos. Por prudência, exigir vínculo parental verificado para todo o piloto, inclusive aos 17 anos; revisar proporcionalidade e autonomia antes da expansão.
- Expandir para 13–15 apenas após validação do piloto, recursos de supervisão e capacidade operacional de moderação.
- Family: inicialmente catálogo de atividades educativas e familiares operado por adultos responsáveis, sem contas sociais autônomas de crianças, perfis infantis pesquisáveis, mensagens ou encontros entre desconhecidos. Qualquer tratamento de dados de crianças exige avaliação própria.
- Classificação indicativa não é sinônimo de elegibilidade de cadastro. Não anunciar classificação livre sem avaliação específica.
- Escopo fora do MVP: expansão internacional, encontros organizados por menores, monetização direcionada a menores, integração escolar com dados de alunos.

## 2. Matriz normativa de produto (proposta, não código)

| Capacidade | Adultos elegíveis | Teens piloto | Family (conta adulta) |
|---|---|---|---|
| Feed | Permitido conforme regras existentes | Comunidades Teens moderadas, conteúdo aprovado | Catálogo curado |
| Perfil / busca | Conforme privacidade | Privado por padrão; descoberta limitada à comunidade e faixa apropriada | Sem perfil público infantil |
| Publicar texto | Permitido | Em comunidade moderada | Adulto responsável, quando aplicável |
| Foto, vídeo, áudio, links e anexos | Conforme moderação | Bloqueados no primeiro piloto | Sem mídia identificável de crianças no MVP |
| Mensagens privadas / chamadas | Conforme política adulta | Bloqueadas no primeiro piloto | Bloqueadas para crianças |
| Contato social adulto–menor | Não aplicável | Bloqueado, inclusive convites, busca e sugestões; canal de suporte e responsáveis segregado | Não disponível |
| Localização / proximidade | Opt-in e mínima | Sem localização precisa, distâncias, horários ou escola | Catálogo sem localização da criança |
| HobbyHub Now / encontros | Apenas após gates próprios | Bloqueado | Catálogo sem convites individuais |
| Publicidade comportamental | Revisão separada | Proibida | Proibida para crianças |
| Supervisão | Não aplicável | Vínculo verificado, permissões limitadas, revogação | Gestão por adulto |
| Denunciar, bloquear, contestar, solicitar exclusão | Disponível | Disponível e acessível | Disponível ao responsável |

Separar 13–15, 16–17 e 18+ no motor de políticas. Faixas não devem ser públicas. Não permitir descoberta entre segmentos no piloto; comunidades de adolescentes não devem ser indexadas ou aparecer para adultos comuns. Moderadores autorizados atuam em ferramentas segregadas, auditadas e sem contato social privado.

## 3. Arquitetura e dados

Front-end não concede autorização. A identidade autenticada recebe uma decisão calculada por servidor confiável, com política versionada. Aferição, elegibilidade, vínculo parental e permissões são conceitos distintos. Nenhuma decisão baseada apenas em data informada, retorno visual do SDK ou parâmetro do navegador.

Modelo conceitual (nomes provisórios): eligibility (faixa, estado, versão de política, jurisdição, validade, vínculo opaco com provedor); guardian relationship (identificadores opacos, status, escopo, revogação, validade); policy (versão, capacidades por segmento); audit events (evento, decisão, razão categórica, instante, identificador mínimo). Segregar dados de autorização de perfis e conteúdo. Sem armazenar selfies, documentos, data completa de nascimento ou resposta bruta do provedor sem necessidade demonstrada. Definir retenção, eliminação efetiva e exceções legais em inventário de tratamento. Segredos somente no servidor. Revisar custos de leituras e funções.

Estados: não verificado, pendente, aprovado, negado, expirado, revogado, contestação. Ausência de evidência, conflito, idade desconhecida ou indisponibilidade implicam negar novo acesso protegido; direitos de titular e suporte continuam disponíveis. Vínculos e consentimentos verificáveis, específicos e revogáveis. O responsável não pode liberar recurso proibido pela política. Ao atingir nova faixa, reavaliar elegibilidade e apresentar regras novas; nenhuma alteração pública automática.

Aplicar controles por identidade, recurso, destinatário e contexto em Firestore, Storage, Functions, busca, feed, notificações, URLs de mídia, caching, exportações e jobs. Negar por padrão. Autorizações emitidas pelo servidor, sem caminhos alternativos de privilégio. Feature flags de servidor por fase e ambiente; todas as flags Teens e Family sociais desativadas por padrão. Migração de contas existentes planejada, sem atribuir idade adulta por ausência de prova. Rollback deve preservar proteção e revogar privilégios de forma segura.

## 4. Fornecedor de idade

Manter Kai em modo de teste enquanto o contrato de produção não estiver aprovado. Confirmar por escrito com a k-ID: faixas e sinais confiáveis disponíveis no Brasil; garantia de associação da decisão à conta autenticada; verificação de responsável legal e vínculo contínuo; consentimento, revogação, contestação, mudança de faixa e expiração; recursos disponíveis no Kai versus CDK/AgeKit+; DPA, suboperadores, retenção, transferências, exclusão; limites e cobrança; suporte em português e origem web. Não presumir que os endpoints do CDK estão disponíveis no plano atual.

Avaliar opções alternativas de sessão criada pelo servidor em sandbox apenas se o contrato Kai não satisfizer requisitos. Critérios: qualidade da aferição, privacidade, vínculo de conta, experiência, acessibilidade, custo total e exclusão. Não contratar, ativar produção ou enviar dados reais de menores sem autorização.

## 5. Segurança, moderação e operação

- Política clara contra assédio, exploração, aliciamento, sexualização de menores, discriminação, bullying, divulgação de dados pessoais, fraude e incentivo a danos.
- Denúncia e bloqueio acessíveis; fila restrita por papéis; triagem por gravidade; preservação legal de evidências quando aplicável; encaminhamento conforme obrigação legal e protocolo; recurso e registro auditável.
- Conteúdo Teens pré-moderado no primeiro piloto; texto apenas; evitar links externos, pedidos de contato, exposição de escola e endereço. Automação auxilia, mas não substitui revisão humana. Estabelecer cobertura, escalonamento e contingência; não abrir piloto se não houver capacidade real de atendimento.
- Sem recomendações de adultos a menores, publicidade perfilada, padrões manipulativos ou notificações incentivando uso compulsivo. Controles de notificações e tempo de uso.
- Supervisionar apenas o necessário; informar adolescente sobre o que responsável vê; prever contestação de vínculos e situações de risco familiar com canal apropriado. Não expor mensagens privadas a responsáveis como padrão.
- Canal de privacidade; avisos adequados à idade; incidentes com responsável definido, contenção, análise, comunicações legais e revisão pós-incidente.
- Documentar RIPD, inventário de operações, bases legais, minimização, direitos, fornecedores, política de retenção e exclusão, avaliação de riscos infantojuvenis e termos adequados à idade. Rever com profissional jurídico brasileiro antes da abertura.

## 6. Backlog e critérios de aceite

| ID | Prioridade | Entrega | Evidência exigida |
|---|---|---|---|
| AS-01 | P0 | Auditoria de superfícies e dependências PR #217/#218 | Inventário de acessos e testes existentes; lacunas registradas em canal restrito |
| AS-02 | P0 | Contrato de aferição e vínculo de conta | Confirmação fornecedor + casos sandbox autenticados |
| AS-03 | P0 | Motor de elegibilidade / política versionada | Testes unitários, integração e negação por padrão |
| AS-04 | P0 | Segregação de dados e permissões backend | Testes em emulador de todas as superfícies e pares de faixa |
| AS-05 | P0 | Vínculo parental / revogação / contestação | Fluxos completos em sandbox, privacidade e revogação efetiva |
| AS-06 | P0 | Moderação, denúncias, bloqueios e suporte | Exercício operacional com casos simulados; equipe e escalonamento |
| AS-07 | P0 | LGPD/ECA Digital e documentação | Revisão jurídica e de privacidade; registro de decisões e riscos |
| AS-08 | P0 | UX Teens acessível e segregada | Testes de interface e acessibilidade; comunicação clara |
| AS-09 | P0 | Staging, migração, rollback e monitoramento | Evidência E2E em ambiente separado; aprovação explícita |
| AS-10 | P1 | Piloto 16–17 fechado | Todos os P0 aprovados; métricas e capacidade operacional |
| AS-11 | P1 | Expansão 13–15 | Reavaliação de riscos, vínculo, supervisão e evidência do piloto |
| AS-12 | P2 | Family sem contas infantis autônomas | Revisão de dados e conteúdo; novo gate jurídico |

## 7. Plano de testes mínimo

Usar identidades fictícias e dados sintéticos. Cobrir idades 12, 13, 15, 16, 17 e 18, idade ausente, mudança de faixa, resultado inválido, indisponibilidade, expiração, cancelamento, revogação e reavaliação. Matriz de acesso para todos os pares de segmentos, inclusive solicitações diretas ao backend e mídias, notificações, busca, recomendações, convites, contas antigas e sessões desatualizadas. Verificar que recursos desabilitados no piloto permanecem negados no servidor; consentimento não altera proibições absolutas. Testar exclusão, exportação, bloqueio, denúncias, recurso, acessibilidade, moderação e incidente simulado. Testes de segurança autorizados em ambiente isolado, não no serviço real.

Gate mínimo: nenhum teste de isolamento/autorizações crítico falhando, nenhuma pendência crítica de segurança/privacidade, contrato do fornecedor validado, revisão jurídica documentada, operação humana disponível, rollback ensaiado. Sem estes requisitos, **não liberar menores**. Métricas de piloto: incidentes, tempo de triagem, falsos resultados de idade, pedidos de recurso, falhas de autorização, revogações e custo; não otimizar tempo de tela. Interromper piloto diante de falha crítica.

## 8. Governança e sequência

Fase A: concluir auditoria e validação do 18+; PRs #217 e #218 continuam independentes e sujeitos a seus próprios critérios. Fase B: implementação incremental de política e isolamento com flags desligadas, em PRs pequenos; nenhum deploy automático. Fase C: piloto fechado 16–17, com vínculo parental para todos nesta fase, depois de revisão jurídica e autorização do proprietário. Fase D: 13–15 somente após nova avaliação. Fase E: Family separado por capacidades, sem rede infantil aberta.

Proprietário: aprovação de escopo, orçamento, operação e liberação. Engenharia: implementação/testes. Privacidade/jurídico: avaliação legal e tratamento. Moderação: protocolos e cobertura. Não pressupor equipe existente. O responsável pelo projeto deve designar titulares antes do piloto.

## 9. Referências e revisão

- [Lei 15.211/2025 — ECA Digital](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm), em vigor desde 17/03/2026; confirmar interpretação do art. 24 e demais requisitos com jurídico. Texto legal usa “até 16 anos”; não pressupor exclusão de quem já completou 16.
- [ANPD: guia de aferição de idade, 09/12/2026](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes): adequação aos parâmetros até 17/03/2027, não prorrogação geral das obrigações.
- [LGPD, Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm), inclusive melhor interesse no art. 14.
- [Kai](https://k-id.com/products/kai), [CDK](https://k-id.com/products/cdk), [configuração de verificação](https://docs.k-id.com/compliance-studio/product-verification), [termos do Kai](https://k-id.com/kai/terms-of-service).
- [PR #217](https://github.com/yirmire/HobbyHub/pull/217) e [PR #218](https://github.com/yirmire/HobbyHub/pull/218), consultados em 11/12/2026.

Este documento não é parecer jurídico. Revisar após alterações de legislação, fornecedor, arquitetura ou risco. Não incluir dados pessoais, credenciais ou detalhes de testes sensíveis no repositório público.
