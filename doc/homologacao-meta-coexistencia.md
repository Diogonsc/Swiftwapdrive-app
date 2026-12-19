# Homologação Meta — coexistência WhatsApp (checklist manual do Diogo)

Criado na Etapa 4 (2026-12-19). **Nada foi submetido à Meta por este
documento** — é o roteiro do que falta e dos passos manuais no painel
Meta for Developers / Business Manager. Complementa
`doc/checklist-coexistencia-antes-de-abrir.md` (teste piloto) e
`doc/meta-embedded-signup-requirements.md`.

Estado conhecido: coexistência (mesmo número do WhatsApp Business App)
é o fluxo principal desde 2026-12-07, provada com o número do Diogo e
arquivos reais. **Homologação/aprovação formal da Meta não confirmada**
— sem ela, a Meta pode recusar a conexão de clientes novos ou limitar
o app. Não apresentar a coexistência como aprovada pela Meta até o
painel mostrar isso por escrito.

## 1. Conta e empresa (Business Manager)

- [ ] Business Manager da empresa criado e com o app vinculado.
- [ ] Verificação da empresa (Business Verification) concluída:
      documentos da empresa, domínio confirmado (swiftwapdrive.com),
      e-mail corporativo no domínio.
- [ ] Conta do WhatsApp Business (WABA) vinculada ao Business Manager.
- [ ] Papéis: Diogo como administrador do app e da WABA; ninguém
      externo com acesso desnecessário.

## 2. App no Meta for Developers

- [ ] App do tipo Business, com o produto WhatsApp adicionado.
- [ ] URLs públicas preenchidas e no ar: política de privacidade
      (https://www.swiftwapdrive.com/privacy), termos
      (https://www.swiftwapdrive.com/terms), ícone do app e e-mail
      de contato.
- [ ] Domínios do app e URI de redirecionamento OAuth conferidos
      (somente domínios reais do produto).
- [ ] Webhook configurado: URL da função `whatsapp-webhook`, token de
      verificação igual ao secret, campos assinados incluindo
      mensagens e os eventos de coexistência/histórico que o fluxo usa.
- [ ] Embedded Signup: configuração (config ID) criada para
      coexistência, com as permissões solicitadas mínimas
      (`whatsapp_business_messaging`, `whatsapp_business_management`).

## 3. Tech Provider e App Review

- [ ] Cadastro como Tech Provider (provedor de tecnologia) concluído,
      se a Meta exigir para onboarding de clientes via Embedded Signup
      com coexistência.
- [ ] Acesso avançado (Advanced Access) solicitado para as permissões
      do WhatsApp que o fluxo usa, com justificativa por permissão:
      o que o app faz, por que precisa, como o usuário autoriza.
- [ ] Vídeo de demonstração (screencast) gravado mostrando, sem dados
      reais de clientes: login no Swiftwapdrive → conectar WhatsApp
      (coexistência) → cliente de teste envia documento → arquivo
      organizado no Drive → painel/checklist. Legendas em inglês
      ajudam a revisão.
- [ ] Usuário de teste / instruções para o revisor: como criar conta,
      conectar número de teste e reproduzir o fluxo sem ajuda.
- [ ] Submeter o App Review **somente quando o Diogo decidir** e
      guardar o protocolo/resultado (print ou PDF) fora do repo.

## 4. Template de lembrete (documento faltante)

- [ ] Criar template de utilidade para lembrete de documento faltante
      (categoria utility, idioma pt_BR), texto sem promessa e com
      variáveis para nome e documentos.
- [ ] Aguardar aprovação do template; só então configurar
      `WHATSAPP_REMINDER_TEMPLATE_NAME` nos secrets e testar com
      aprovação manual no painel (o código já bloqueia envio fora da
      janela de 24h sem template).
- [ ] Lembrar: template aprovado tem custo por conversa da Meta —
      decisão de produto é não cobrar envio ao cliente final por
      padrão; aviso ao profissional é push no PWA (Etapa 4).

## 5. Evidências e critério de "homologado"

Guardar (fora do repo, sem segredos): status da verificação da
empresa, resultado do App Review por permissão, status Tech Provider,
template aprovado e data de cada aprovação.

Critério: só dizer "homologado/aprovado pela Meta" quando o painel
mostrar verificação + acessos avançados aprovados. Até lá, ativação
de cliente novo é acompanhada manualmente e o risco fica explícito
na venda.

## O que NÃO fazer

- Não submeter App Review com vídeo contendo documento real de cliente.
- Não pedir permissão que o produto não usa.
- Não trocar app/WABA/número no meio do processo sem registrar o impacto
  nas conexões existentes.
- Não expor tokens (app secret, access token) em vídeo, print ou repo.
