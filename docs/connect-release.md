# HobbyHub Connect 1.0 — candidato integrado
Base main 4046f9ed; Quick Start PR #228 e46c49c1 e Discover/Daily/Local PR #225 a83b3ba9 (ambos com regressão/Chromium aprovados individualmente). Integração sem mudança na main; branch release/connect-1.0-rc contém as duas histórias. Patch do Discover verificado reproduzindo o arquivo original antes de aplicação sobre Quick Start. CSS preserva os dois conjuntos; cache shell v2-53 preserva ícones PNG. Teste Quick Start agora renderiza o feed integrado com fixtures e verifica coexistência de Daily/Local, instalação, autorização e opt-out. Testes Discover permanecem independentes. Diagnóstico remoto segue desativado por flags no cliente/servidor. Nenhuma alteração de regras Firestore ou ativação Now/Insights/Founders/Reconnect.

## Critérios para release
- CI geral, Discover Chromium e Quick Start Chromium aprovados no head integrado; capturas inspecionadas.
- Teste manual autorizado no Android/iOS e origem HTTPS, com duas contas de teste: instalação, acesso, autorização, entrega FCM existente e opt-out. Não confundir teste local com entrega remota.
- Confirmar hospedagem e configuração de produção, revisão de privacidade (cidade privada), limites IAM e retenção; não publicar Functions desnecessariamente. Função de diagnóstico nova permanece desabilitada até autorização e provisionamento.
- Revalidar main e definir rollback (reverter merge e incrementar cache). Aprovação explícita do responsável antes de publicar.
- Após release, acompanhar feedback voluntário, não ativar coleta adicional de Insights nem lembretes promocionais sem seus próprios gates.

Reconnect PR #229 depende de Quick Start anterior, exige reconciliação; excluído do Connect 1.0 até homologação. PRs #225 e #228 não devem ser mesclados separadamente se o candidato integrado for escolhido. Nenhum merge em main, deploy ou envio real foi realizado.
