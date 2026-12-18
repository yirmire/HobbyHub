# Homologação Quick Start — dispositivo real

## Antes
Confirmar origem HTTPS www.hobbyhub.app.br, manifest e service workers carregados, versão de homologação autorizada, regras e App Check. Não testar em conta de membro sem autorização. Função hobbyHubPushTest e botão remoto desligados por padrão; provisionar conta de serviço e revisar IAM mínimo, retenção do registro de tentativa, limites e custo. Autorizar explicitamente até cinco contas de teste. Não publicar todo o pacote de Functions para testar uma função.
 
## Android (Chrome) e iPhone (Safari, iOS compatível)
1. Acessar em navegador normal, conferir instalação e ícone, reabrir em modo instalado.
2. Confirmar que não há prompt de permissão sem ação. Escolher ativar, permitir, verificar registro nas configurações.
3. Testar aviso local; confirmar apresentação, mas não confundir com entrega FCM.
4. Com duas contas de teste autorizadas, enviar mensagem privada de B para A com HobbyHub em segundo plano (não forçar parada pelo sistema). Verificar bandeja e abertura pelo aviso.
5. Se diagnóstico remoto estiver explicitamente habilitado, A solicita um aviso próprio e coloca app em segundo plano; verificar aceitação FCM, presença do aviso, hora aproximada e abertura correta. Limite de uma tentativa/hora, sem retry automático. A aceitação do servidor não prova a chegada. Testar permissão negada e app em primeiro plano separadamente (FCM em foreground precisa tratamento específico; não considerar falha de bandeja como prova de falha do transporte).
6. Desativar em Configurar avisos. Reabrir e reconectar; confirmar que não registra novamente. Repetir offline e depois voltar à internet; conferir remoção do registro pendente. Testar logout e troca de conta, inclusive offline, e duas abas. Se registro de outra conta impedir novo registro, parar e investigar sem alterar regras.
7. Testar permissões do SO, navegador interno, economia de bateria, notificações bloqueadas e versões de iOS/Android suportadas.
8. Desligar flags de piloto ao terminar. Registrar versão, aparelho/SO, resultado e etapa falha, sem tokens, IDs pessoais, capturas com mensagens ou dados identificáveis.

## Saída
CI unitário e Chromium aprovados; inspeção de capturas sintéticas; teste de dispositivo real registrado; revisão de privacidade, IAM, retenção e custos; aprovação explícita do release e rollback de PWA. A suite de navegador não prova instalação nativa nem entrega em celular: utiliza UI real com permissões e serviços simulados. Reconnect #229 depende desta branch e precisa ser reconciliado após alterações. Não ativar scheduler antes da própria homologação.
