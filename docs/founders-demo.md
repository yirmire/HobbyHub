# Founders — ensaio de concessão 0.1

Módulo exclusivamente sintético, sem integração ao aplicativo, Firestore, API, autenticação real ou concessão de selos. Complementa a proposta no PR #225. Usa atores fixture-N e portas confiáveis de elegibilidade/operador; não aceitar UID de corpo de requisição real.

Fluxo: convite de operador elegível → aceite voluntário pelo membro → concessão por operador → exibição opcional e revogável. Projeção contém apenas founder:true quando elegível, ativo e visível; nenhum benefício de segurança, prioridade, dinheiro ou moderação. Limite histórico de 50 concessões, sem reuso de vagas revogadas, é hipótese de política, não aprovação do responsável. Não deduz status por data de cadastro ou inventa participantes. O limite em memória não comprova concorrência nem persistência; processo reiniciado perde os dados. Perda de elegibilidade oculta projeção enquanto durar; retomada/revocação automática exige definição de política.

Antes de qualquer integração real: aprovar critérios e lista legítima de convites/aceites, política de reocupação, privacidade e retenção, revisar elegibilidade social e idade, desenhar transação server-owned e projeção pública segura com IAM, trilha administrativa, encerramento/exclusão, regras Firestore e testes em emulador. Nenhum selo real concedido.
 
Testes: node --test tests/founders-demo.test.mjs. Sem dependências novas.
