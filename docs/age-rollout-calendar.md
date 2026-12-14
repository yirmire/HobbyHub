# Cronograma de adaptação à aferição de idade

**Calendário previsto comunicado antecipadamente em 13/12/2026.** As datas de abertura voluntária e exigência dependem da validação final e da decisão de implantação. Os planos no Firebase permanecem desligados. O primeiro lançamento planejado é 18+ (decisão do produto, não uma exigência universal da ANPD). A oferta para menores e o vínculo legal com responsáveis são uma fase independente, ainda não habilitada.

## Calendário proposto

Horários de Brasília (UTC−03:00).

| Data | Etapa | Resultado esperado |
|---|---|---|
| 12–22/12/2026 | Preparação | Revisão de riscos, contrato Kai, privacidade, exclusão, capacidade, despesas e atendimento. |
| 04–10/01/2027 | Validação e decisão | Ensaio integrado real e delimitado, cobertura de contas, acessibilidade, contingência e aprovação do responsável. |
| 11/01/2027, 09h | Reforçar comunicação e abrir etapa voluntária | Após a validação final, apresentar orientações de inscrição; sem exigência surpresa. |
| 25/01/2027, 09h | Novas contas | Exigir e-mail confirmado e prova adulta Live antes do acesso social; contas anteriores ao corte têm adaptação conforme plano validado. |
| 10/02 e 21/02 | Lembretes | Avisos apenas a quem ainda precisa concluir; não enviar dados etários por push. |
| 24/02/2027, 09h | Encerrar adaptação | Aplicar a exigência nas contas existentes remanescentes; manter suporte, revisão e direitos acessíveis. |
| 25/02–17/03/2027 | Acompanhamento | Tratar incidentes, revisar evidências e adequação; não pressupor que esta janela suspenda obrigações atuais. |

São 14 dias de aviso antes do corte de novos cadastros, 30 dias de adaptação após o corte e 21 dias de margem entre o prazo interno e 17/03. O [novo guia da ANPD e comunicado de 09/12](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes) informa a adaptação até 17/03/2027 e a fiscalização das soluções com referência ao guia a partir de 18/03, sem interromper o monitoramento já existente. Revisão jurídica específica é necessária; esta proposta não certifica conformidade.

## Critérios para avançar

- [ ] Aprovar o calendário, classificação 18+, avaliação de riscos e tratamento de dados, contrato e responsabilidades com a Kai; atualizar os avisos e termos conforme o fluxo efetivo.
- [ ] Validar o cadastro/entrada integrado com Authentication, App Check, Kai Live e sincronização assíncrona em piloto real autorizado, sem abrir a aferição a terceiros antes da aprovação. O ensaio local e a prova dos pilotos existentes não substituem este teste.
- [ ] Exercitar prova válida, negativa, pendência, falha, expiração, revogação, conta encerrada, recuperação, acessibilidade e revisão. Confirmar que nenhum resultado de teste, marcador forjado ou dado fornecido pelo cliente concede acesso.
- [ ] Verificar regras e funções de feed, chat, mídias, comunidades, eventos, grupos, Now e notificações; confirmar vigência da autorização de ponta a ponta.
- [ ] Preparar inventário privado de contas anteriores ao corte com data de criação do Firebase; validar cobertura, inclusive contas criadas entre o inventário e o corte. Nunca usar ausência de marcador como concessão.
- [ ] Revisar retenção e exclusão da sessão Kai, grant e inscrição em bancos separados; manter acesso a suporte e exercício de direitos mesmo sem acesso social.
- [ ] Confirmar preço/limite contratado, contabilização real de sessões, orçamento Cloud e canais de suporte. Registrar aprovação antes do comunicado e novamente antes de cada ativação.
- [ ] Validar plano coerente em todos os serviços, monitoramento e contingência. Não ativar interruptores isolados nem usar rollout total como atalho. Em caso de falha relevante, interromper novas expansões, preservar segurança e atender membros afetados; replanejar com orientação jurídica dentro das obrigações aplicáveis. Não desabilitar proteção por custo.

## Custos e controles

Fontes consultadas em 12/12/2026: [condições Kai, seção 5](https://k-id.com/kai/terms-of-service), [produto Kai](https://k-id.com/products/kai), [preços Firestore](https://firebase.google.com/docs/firestore/pricing) e [orçamentos Cloud Billing](https://docs.cloud.google.com/billing/docs/how-to/budgets).

A tabela pública da Kai inclui 10.000 identificadores distintos de sessão de produção por aplicativo e mês civil UTC; o excedente custa US$ 0,02 por ID. Consultas repetidas à mesma sessão no mesmo mês não adicionam cobrança; uma pessoa pode gerar mais de uma sessão e contar mais de uma vez. Sessões de teste não contam. Validar condições efetivas da conta, impostos, câmbio e eventuais alterações contratuais no painel de faturamento antes de expandir.

| IDs de sessões no mês | Custo Kai em USD, antes de tributos | Conversão ilustrativa R$ 6/US$ |
|---:|---:|---:|
| 100 | 0,00 | 0,00 |
| 1.000 | 0,00 | 0,00 |
| 10.000 | 0,00 | 0,00 |
| 10.100 | 2,00 | 12,00 |
| 10.500 | 10,00 | 60,00 |
| 11.000 | 20,00 | 120,00 |
| 15.000 | 100,00 | 600,00 |

O câmbio é uma hipótese de planejamento, não uma cotação. As quantidades são cenários, não telemetria nem fatura real. O cálculo local é reproduzível com:

    node scripts/age-rollout-budget.mjs 10500 6

Separadamente, no Firebase Blaze, estimar leituras e escritas dos bancos dedicados, acessos adicionais das regras, funções, Secret Manager, App Check/reCAPTCHA e registros, conforme os serviços e tarifas de região efetivamente usados. Apenas um banco Firestore por projeto pode receber a franquia gratuita. Para despesas incrementais, multiplicar operações medidas pelos preços regionais correspondentes (por exemplo, leituras adicionais / 100.000 × tarifa por 100.000 leituras) e somar os demais serviços. Sem medição e tarifas confirmadas não declarar custo total zero. O orçamento Cloud não cobre a fatura Kai e um alerta de orçamento não impede cobranças.

Recomendações de acompanhamento:
- Conferir semanalmente os IDs de produção distintos no painel Kai, e diariamente durante expansão; revisar aos 7.000, 8.500 e 9.500 IDs (70%, 85%, 95% da franquia publicada). Ao se aproximar do limite revisar previsão de gasto e obter aprovação para novas despesas; não negar suporte ou remover proteção para economizar.
- Acompanhar separadamente despesas Firebase, requisições, erros, tempo de resposta e consultas adicionais. Confirmar configuração dos alertas no painel de faturamento.
- Monitorar conclusão, pendência, falhas e pedidos de revisão apenas em agregados; não lançar IDs de sessão, biometria, datas de nascimento ou token em logs/relatórios.
- Registrar as decisões e custos reais em controle privado do operador, não no repositório.

Consulte [modelos de comunicação](age-rollout-communications.md). Nenhuma mensagem foi enviada e nenhum agendamento ou alteração de produção é realizado por este documento.

A primeira etapa de preparação foi iniciada em 13/12/2026: [inventário de cobertura, confirmação de e-mail e prévia administrativa](age-transition-preparation.md). Não houve ativação ou comunicado de datas em produção.
