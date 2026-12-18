# Insights 0.7 — ponte de autorização social (somente emulador)
 
CI 0.6 aprovado: 50299513265 (integração) e 50299513229 (regressão). Baseline main 4046f9ed. A ponte reutiliza createSocialAccessVerifier de functions/age-access-policy.mjs e o caminho ageAccessCheck das regras oficiais. Diferentemente do uso condicionado dos serviços existentes, o novo ensaio exige probe sempre, inclusive fora do piloto. Não altera os serviços existentes.
 
## Contrato
Identidade ativa e e-mail confirmado, App Check verificado por porta injetada, UID fixture derivado exclusivamente do token. Probe local com ID token próprio, sem redirects; 200 ou 404 com status NOT_FOUND do Firestore são aceitos pela função oficial. Qualquer erro, resposta ambígua ou falta de autorização nega acesso. A leitura de relatório exige também papel Insights separado; revalida política social antes da resposta. Não há rota HTTP, nem coleta conectada ao app. A revalidação não torna Auth, regras e armazenamento uma transação única; revogação concorrente e papel administrativo ainda exigem controles de produção.
 
## Validação
A suíte unitária cobre falhas, identidade forjada, resposta 404 ambígua e revogação. O ensaio em emulador usa as regras reais da main somente no projeto demo (substitui as regras locais após o teste deny-all e restaura ao terminar), Auth emulado e App Check simulado. Testa autorização, prova adulta ausente/válida/expirada, transição com configuração ausente e encerramento. Nenhuma prova Kai real, alteração de configuração de produção, ou acesso a dados reais. O ensaio não prova paridade total com configuração implantada.
 
## Pendências
Integrar registro diário à política oficial com consistência entre serviços; autorização de publicação, trilha administrativa e suspensão; decidir base legal, retenção e eliminação, orçamento, revisão jurídica e risco de inferência; validar UI em navegador. Não aprovar piloto sem esses gates. Não mesclar/deploy automaticamente.
