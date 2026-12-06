# Homologação e operação do SwiftWapDrive

## Antes de liberar clientes

- Concluir a conexão de um cliente novo, com conta Meta e Google próprias, sem intervenção técnica. Testar cancelamento, pop-up bloqueado e reconexão.
- Repetir com dois clientes independentes e confirmar que cada um só vê suas próprias conexões, regras, arquivos e logs.
- Homologar o uso simultâneo do aplicativo WhatsApp Business com um número elegível. Enquanto isso, manter a coexistência desativada para clientes. Validar com a Meta as obrigações para sincronização e exibição de eventos, assim como os efeitos no aplicativo.
- Testar imagem, vídeo, áudio e documento recebidos automaticamente, incluindo extensão, abertura e destino no Drive.
- Simular interrupção antes e durante o upload e confirmar a recuperação automática sem duplicação, inclusive contagem e cobrança.
- Em ambiente de teste Stripe, validar assinatura, cobrança, inadimplência, cancelamento, renovação e atualização do plano. Conferir os preços e webhooks configurados no ambiente real antes de vender.
- Revisar política de privacidade, termos, exclusão de dados, canal de suporte e obrigações legais antes da abertura comercial.

## Recuperação de mídia

A rotina `media-recovery-every-5min` procura arquivos novos registrados na fila segura que ficaram pendentes ou tiveram falhas temporárias. Há até três tentativas de processamento; falhas permanentes e arquivos ignorados por configurações ou limites não são repetidos automaticamente. Um processamento parado por mais de 30 minutos pode voltar à fila.

O processador reserva um identificador do Google Drive antes do envio. Uma nova tentativa com o mesmo identificador pode confirmar o arquivo já criado em vez de enviar uma segunda cópia. Se a conta Google mudar depois da reserva, a operação para e deve ser analisada pelo suporte.

Registros anteriores à implantação da fila não são incluídos automaticamente: uma tentativa antiga pode ter criado um arquivo sem confirmação. O suporte deve primeiro verificar o Drive e os logs antes de reprocessá-los.

Para investigar, consulte a página de arquivos e os logs da conta, o estado da conexão Google e a execução do job no Supabase. Não coloque tokens, números de telefone ou conteúdo de arquivos em chamados sem necessidade. Falhas persistentes exigem análise e, quando necessário, reconexão pelo titular.
