# Discover & Daily 0.1 — ativação no feed

Base main 4046f9ed. O objetivo é tornar útil a primeira visita sem depender de dados do Insights ou criar nova infraestrutura.
- Discover: até três comunidades ainda não integradas que correspondam aos hobbies declarados no perfil, ordenadas alfabeticamente. Reutiliza dados já carregados e a prévia existente. Aguarda lista de bloqueios e comunidades; exclui criadores bloqueados pelo próprio membro. Não recomenda pessoas, não infere localização, idade ou compatibilidade, não amplia permissões, nem promete atividade inexistente.
- Daily: uma das 14 ideias de conversa editoriais, rotativa por dia de Brasília, sem publicação automática, notificação ou coleta. Abre o compositor existente sem sobrescrever rascunhos.
- Estados sem interesse e sem sugestões orientam ações reais. Link de exploração limpa pesquisa anterior. Estilos isolados, tema claro/escuro por tokens existentes, cache shell incrementado. Sem novos listeners, Firebase, dependências, perfis falsos ou anúncios.
- Founders 2.0: próxima etapa separada, somente com critérios de reconhecimento aprovados e fonte server-side verificável; não conceder status nem prometer recompensa financeira sem aprovação. Now permanece sujeito à validação de segurança e idade.
- Testes unitários VM e regressões existentes. Teste manual em desktop/mobile, tema escuro, navegação e acessibilidade ainda necessário antes de merge. Nenhum deploy. Não é prova de retenção; validar impacto após aprovação e uso voluntário.

## 0.2 — continuidade de conversa e participação
Daily abre o compositor com a pergunta editorial em contexto de leitura, sem inserir texto, enviar publicação, ignorar a confirmação de rascunho ou mudar seu destino. O contexto é descartado ao fechar o compositor e não persistido. A ideia é fixada ao abrir, mesmo se o dia virar durante a escrita. Atalho de eventos usa a agenda recomendada existente e limpa filtros antigos. Convite para ajudar a construir a HobbyHub abre o formulário de feedback existente; não concede status Founders, não cria outro fluxo de dados e não envia automaticamente. Ações somente voluntárias.

## 0.3 — Local e revisão de interface
HobbyHub Local direciona para agenda existente de próximos eventos presenciais filtrados pela cidade já declarada no perfil. Cidade genérica não é tratada como localização; edição é opcional. Sem GPS, novos registros ou inferência de distância. A lista não promete que existam eventos. Reforça contraste dos componentes novos, área de toque e quebra de linha. Teste unitário de filtros e estado vazio.
A suíte de navegador isolada testa os componentes reais do app (inicialização Firebase e service worker desativadas no harness), usando dados fictícios e sem conexões externas. Não é teste de ponta a ponta do ambiente autenticado nem auditoria de acessibilidade integral.

## 0.4 — correção de descoberta e checklist de release
CI anterior e00d0370: Chromium 50303458053 e regressão 50303458039 aprovados. Revisão identificou que a agenda de descoberta ainda incluía organizadores bloqueados e comunidades silenciadas, e a aba Próximos também podia incluir cancelamentos. Corrigido para Próximos/Para você, opções derivadas de filtro e prévia de próximo encontro da comunidade. Histórico, salvos, eventos confirmados e demais abas não foram alterados para preservar informação operacional. Usa estado de bloqueio/silenciamento existente; não é regra de autorização nem garante bloqueio bilateral. Não há novos listeners nem mudanças Firebase.

Antes da publicação:
- [ ] CI unitário e Chromium verdes no commit final, sem regressões.
- [ ] Revisão manual desktop/mobile com teclado e dispositivo real; avaliar fluxo autenticado, tema escuro, textos e links.
- [ ] Confirmar regras/versão de produção e ensaio de conta autorizada em ambiente permitido; verificar que age-entry, Now e encerramento permanecem intocados.
- [ ] Confirmar revisão de privacidade das prévias existentes e limitação do bloqueio (cliente, não controle de acesso).
- [ ] Autorizar release explicitamente e confirmar configuração de GitHub Pages; registrar SHA de retorno 4046f9ed (revalidar main antes de merge). Se regressão, reverter commit de merge e incrementar cache shell, evitando mudanças de regras ou dados.
- [ ] Após aprovação e publicação, verificar carregamento PWA, navegação, fluxo de rascunho e agenda. Coletar feedback voluntário pelo canal existente; não ativar Insights real para medir o piloto sem os gates próprios.

PR separado de Insights (#224), Founders (#226) e Now (#219). Nenhum lançamento ou mudança na produção até aprovação.

## 0.5 — correção da fonte privada de cidade e evidências de homologação
A revisão verificou que firestore.rules exige location='Brasil' no perfil público. A versão anterior utilizava esse campo e, portanto, não representava corretamente o cenário de produção. Local agora consulta o documento privado do próprio membro exclusivamente após toque em Ver agenda local (uma leitura por solicitação concluída, sem listener automático). Usa filtro explícito city: derivado localmente; não copia a cidade para o perfil público, não altera myLocation, não grava a preferência nem usa GPS. Ausência/falha de leitura não revela dados e não abre agenda sem filtro; troca de sessão invalida resposta. A política de privacidade em revisão descreve a finalidade adicional. A validação Chromium usa perfil público Brasil, simula a porta de leitura privada e renderiza a agenda real com fixtures, excluindo eventos online, de outra cidade e cancelados. Capturas de tela sintéticas de home, Daily e agenda serão anexadas ao workflow (retenção de 7 dias). Não são screenshots da produção. A leitura real e as regras implantadas ainda exigem homologação autorizada. A API de GitHub Pages não está disponível no conector; configuração efetiva de deploy não confirmada. Não publicar sem revisão/aprovação.

## 0.6 — revisão das evidências visuais
Os workflows 50313785693 e 50313785716 aprovaram b215dcf4. O artefato 17234407565 contém 12 PNGs, inspecionados em revisão. O tema escuro dos cartões de descoberta mostrou botões com baixo contraste visual, apesar dos testes funcionais aprovados. Corrigidos pares explícitos de cor/fundo somente nos botões da seção nova, com anel de foco específico; cache atualizado. Nova asserção Chromium mede contraste de texto dos botões visíveis (mínimo 4,5:1) pelos estilos computados, em cada largura e tema. Não é auditoria completa de acessibilidade; ainda requer evidências atualizadas e homologação de sessão real autorizada. Capturas anteriores usam um harness isolado, sem shell completo e sem recursos externos (imagem da agenda ausente por bloqueio de rede), não são imagens da produção. Nenhuma alteração Firebase ou deploy.
