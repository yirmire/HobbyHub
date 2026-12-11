# AS-02 — critérios de aceitação do fornecedor de aferição etária
Data: 11/12/2026 | Status: avaliação documental; produção não aprovada.
Complementa #221 e #222. Não altera cadastro, permissões, Firebase ou produto Kai.

## Decisão de arquitetura
Manter o Kai no ambiente de teste. Separar a prova de idade do motor de autorização próprio. Nenhum resultado experimental ou idade autodeclarada deve autorizar acesso protegido. Não assumir que ACTIVE indica uma idade comprovada em todos os modos de audiência.
Não habilitar Everyone nem menores em produção. Não contratar serviços ou cadastrar meios de pagamento por esta entrega.

## Fontes públicas e confirmação de escopo
- https://k-id.com/products/kai — anúncio de aferição, consentimento e vinculação parental; a disponibilidade efetiva por produto e configuração precisa ser confirmada.
- https://k-id.com/kai/terms-of-service — franquia mensal de 10 mil IDs de sessão distintos de produção, US$ 0,02 por excedente. Múltiplas sessões de um mesmo indivíduo podem contar separadamente; teste não conta. Revisar condições e mecanismos de controle de custo antes do live.
- https://k-id.com/kai/privacy-policy — o aplicativo cliente mantém suas responsabilidades de privacidade e conformidade.
- https://docs.k-id.com/agekit-plus/quick-start e https://docs.k-id.com/agekit-plus/waterfall-flow — opção documental de integração iniciada pelo servidor, sujeita a confirmação de acesso, custos e adequação ao projeto.
- https://security.k-id.com/subprocessors — revisão de fornecedores e transferências.
- docs/age-assurance.md e PR #218 — evidências experimentais existentes; não constituem certificação de produção.
Correspondência comercial e dados de conta são mantidos fora do repositório público. Não reproduzir credenciais, identificadores de usuários ou achados sensíveis.

## Critérios de aceite (todos pendentes de evidência suficiente para produção)
| ID | Requisito | Evidência necessária |
|---|---|---|
| V01 | Prova da faixa necessária (18+ primeiro) | Contrato autenticado de resultado; nível de garantia e jurisdição avaliados; não confundir idade declarada com aferida |
| V02 | Associação à identidade | Contrato que permita vincular a tentativa à conta autenticada, avaliação de garantia e testes isolados com duas contas fictícias |
| V03 | Ciclo de vida | Expiração, revogação, renovação e falhas documentadas; decisões vencidas/revogadas negam acesso protegido |
| V04 | Faixas 13–15 e 16–17 | Sinais confiáveis para distinguir faixas e transições, antes de qualquer expansão |
| V05 | Responsável legal | Processo verificável de legitimidade, vínculo contínuo, escopo, revogação, contestação; consentimento isolado não basta |
| V06 | Privacidade e LGPD | DPA, inventário, bases legais, retenção, transferências, suboperadores, exclusão e revisão de decisões; análise jurídica |
| V07 | Custos e operação | Franquia, contagem, cobrança, alertas e orçamento aprovados; procedimentos de contingência sem afrouxar proteção |
| V08 | Validação de ponta a ponta | Ambiente separado; casos sintéticos, logs mínimos, monitoramento e rollback; aprovação do proprietário |

## Plano de teste do fornecedor
Usar somente contas fictícias e dados de teste oficiais. Registrar método, categoria de resultado, versão do contrato, ambiente, resultado esperado e observado sem evidência pessoal. Casos: adulto verificado, menor, resultado apenas declarado, pendente, cancelado, falha/indisponibilidade, expiração, revogação, mudança de faixa, exclusão e contestação. Verificar associação e segregação entre contas em ambiente autorizado; detalhes sensíveis em canal privado. Não considerar resultado simulado como prova de idade real.

## Próximos passos
1. Obter esclarecimentos específicos do suporte sobre vínculo de conta, níveis de garantia, faixas etárias, consentimento/vínculo parental, ciclo de vida, DPA e custos; resolver divergências entre marketing e contrato.
2. Se o Kai atual não satisfizer V01–V03, avaliar AgeKit+ e alternativas de sessão iniciada pelo servidor em sandbox, sem contratação. V04–V05 são requisitos adicionais para Teens.
3. AS-03 pode avançar em paralelo como módulo puro de política com entradas sintéticas e testes unitários. Sem integração com credenciais, sem grants de produção, sem habilitar menores. Integração ao backend exige aprovação dos critérios aplicáveis.
4. Registrar a decisão formal de fornecedor e evidências privadas após resposta e testes.

AS-02 permanece em andamento; não aprovar produção por esta revisão.
