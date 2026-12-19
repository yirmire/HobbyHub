# Insights 0.3 — interface demonstrativa

Continuação do PR #224, sem integração com produção. Prévia estática em previews/insights/index.html. Servir a raiz do checkout com um servidor local (por exemplo python3 -m http.server 8000) e abrir http://localhost:8000/previews/insights/. Não publicar na rota de produção nem adicionar link ao aplicativo nesta etapa.

- Reutiliza logo oficial e tokens de cor da styles.css; estilos isolados e fontes de sistema como fallback offline, sem Google Fonts ou dependências.
- Quatro cenários predefinidos: crescimento, baixa participação, amostra reduzida e ausência de dados. Calcula taxas por aggregateSynthetic e buildInsights; o núcleo puro foi extraído para preservar o CLI Node e permitir reuso no navegador.
- Não aceita importação de arquivos, identificadores de membros, credenciais ou dados reais. Não contém endpoint, chamadas Firebase, storage, analytics, autenticação nem exportação. CSP bloqueia conexões de rede; assets e módulos locais são carregados da mesma origem.
- Indicadores de coortes distintas são exibidos separadamente, não como funil sequencial. Pequenas células e dados ausentes não exibem barras ou valores.
- Controles de teclado, textos de status, layout responsivo e progress nativo. Testes automatizados de modelo e contrato HTML, não teste de navegador ou auditoria de acessibilidade.
- Próxima etapa: validar visualmente em desktop/mobile, fechar contrato de autorização e minimização e testar um adaptador isolado de coleta. Nenhum dado real deve entrar nesta página pública, mesmo após merge; a interface administrativa real exigirá autorização server-side e rota/infraestrutura própria.

Comando: node --test tests/insights-preview.test.mjs tests/insights-report.test.mjs tests/insights-aggregate.test.mjs
