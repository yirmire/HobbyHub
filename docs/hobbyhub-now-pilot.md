# HobbyHub Now — piloto controlado

## Ativação
Não publique esta branch diretamente em produção antes de validar as regras no emulador e revisar privacidade e moderação. O frontend usa ?piloto-now=1. O parâmetro apenas exibe a interface; o acesso aos dados exige regras do Firestore e autorização administrativa.
No ambiente de teste, crie via Console/Admin SDK um documento em artifacts/hubbyhub-98c71/nowPilotMembers/{uid} com enabled (boolean true) e cityId (string nova-friburgo-rj ou duas-barras-rj). Aprove manualmente somente adultos cuja elegibilidade tenha sido verificada. E-mail verificado não comprova idade ou identidade. Não crie marcadores para menores. Não habilite indiscriminadamente.
O piloto atual está restrito ao project ID de produção pelas regras; para testes no emulador use uma cópia isolada das regras e adapte o project ID local, nunca abra as permissões de produção. Não há deploy do Firebase neste PR.

## Testes obrigatórios antes do merge
- Sintaxe do app.js e now.js; regressão de autenticação, feed, mensagens, navegação móvel, service worker.
- Conta não autenticada, não verificada, sem aprovação, menor sinalizado, conta encerrada e cidade diferente devem ter acesso negado.
- Usuário não pode gravar a intenção de outro, inventar categoria, ampliar duração além do limite nem escrever campos extras.
- Dois adultos aprovados da mesma cidade: publicar photo/today/meet, verificar afinidade 100; trocar objetivo e verificar 85; atividade diferente deve excluir.
- Convite somente para intenção válida, de mesma atividade; verificar bloqueio em ambos os sentidos, aceite somente pelo destinatário, recusa, cancelamento, expiração e substituição da intenção.
- Confirmar que terceiros não leem convites, que revogação da aprovação impede novas operações, que chat existente preserva regras de contato.
- Testar limites de chamadas de documentos nas regras e índices das consultas, falha de rede, relógio incorreto, logout e troca de conta.

## Limitações deliberadas
- Um registro de intenção por usuário; janela Hoje segue fuso do dispositivo. Atualização manual da lista (até 50 intenções e 50 convites por direção); sem push, paginação ou agenda. Afinidade é heurística, não previsão de amizade.
- Descoberta mostra intenções da cidade para participantes aprovados; bloqueios de saída são filtrados na interface, e bloqueios bilaterais impedem convite/aceite no servidor. Não há invisibilidade bilateral garantida na leitura da lista. Não lançar publicamente sem resolver essa exposição.
- Denúncia usa o perfil existente, não um fluxo de denúncia de convite. Revisão dedicada, rate limiting robusto, eliminação de registros expirados e rotina de remoção por revogação/encerramento de conta ainda precisam ser implementados. Expiração na interface não equivale à exclusão de dados. Definir retenção e informar participantes.
- O chat existente segue suas próprias permissões, não se torna globalmente dependente de convite do Now. Não há check-in, verificação de identidade, rastreamento ou garantia de segurança física.
- Não há migração/deploy em produção, nem validação end-to-end realizada por esta alteração.
