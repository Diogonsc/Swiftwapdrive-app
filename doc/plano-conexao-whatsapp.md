# Conexão WhatsApp: implementação e ativação

Este documento descreve o estado do código local. Nenhuma configuração da Meta ou implantação é comprovada por ele.

## Caminho de número novo

O cliente escolhe um número disponível, define e guarda um PIN de seis dígitos e conclui a autorização da Meta. O backend troca o código por um business token, verifica se o número pertence à conta autorizada e se não está no aplicativo Business, reserva a conexão, inscreve o aplicativo nos webhooks e registra o número. O estado passa a conectado após essas etapas. Isso não comprova, por si só, que um arquivo chegou ao Drive: é necessário testar com um arquivo real enviado de outro número.

O PIN configura a verificação em duas etapas do número. Não é armazenado pelo SwiftWapDrive; o cliente precisa guardá-lo. Se ocorrer falha após a Meta registrar o número, o suporte deve investigar antes de repetir a operação ou alterar o PIN.

## WhatsApp Business no celular

O código contém uma implementação inicial protegida por duas configurações: `META_COEXISTENCE_ENABLED=true` no Supabase e `VITE_META_COEXISTENCE_ENABLED=true` no frontend. Para homologação restrita, `META_COEXISTENCE_PILOT=true` libera somente usuários administradores; o backend também verifica essa função. As configurações gerais devem permanecer desativadas até a homologação e a conferência da aprovação e dos webhooks na Meta. A implementação reconhece o evento específico, solicita as duas sincronizações uma vez e registra o resultado; não importa conversas ou contatos para o produto. É necessário avaliar os requisitos de tratamento e apresentação das mensagens da Meta para este produto antes da ativação, além de validar o comportamento com conta real. Falhas ambíguas exigem análise de suporte; não repita a solicitação automaticamente.

Antes de iniciar a coexistência, explicar os efeitos que a Meta informa para recursos existentes, aparelhos vinculados e privacidade. A interface mantém essa opção bloqueada para clientes enquanto o piloto estiver limitado aos administradores. Não orientar clientes a excluir contas ou migrar números como solução genérica.

## Conferência antes de ativar o fluxo de número novo

- Verificar Tech Provider, verificação da empresa, App Review e acessos avançados aplicáveis no painel da Meta.
- Verificar o Embedded Signup v4, configuração para fluxo padrão, domínios HTTPS e `VITE_META_APP_ID` e `VITE_META_CONFIG_ID`.
- Configurar o callback e os campos necessários na Meta; conferir `META_APP_ID`, `META_APP_SECRET` e `META_WEBHOOK_VERIFY_TOKEN` nas Edge Functions sem expor valores.
- Publicar frontend e funções conforme o processo do projeto e testar primeiramente com conta de teste; confirmar em seguida com número real autorizado e arquivo enviado de outro número.
- Verificar validade e renovação/reconexão dos business tokens para a configuração efetiva. A resposta de sucesso não valida a entrega de webhook nem um upload ao Drive.
- Cobrir no backend limites de plano, reconexão, falhas parciais e concorrência; revisar o resultado das funções em ambiente de homologação antes de uso comercial.

## Fontes oficiais

- [Embedded Signup e webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview)
- [Onboarding como Tech Provider](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider)
- [Usuários do aplicativo WhatsApp Business](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)
