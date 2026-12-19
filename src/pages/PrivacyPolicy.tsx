import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Shield } from "@/lib/icons";

export default function PrivacyPolicy() {
  const { t, i18n } = useTranslation();
  const en = i18n.language?.startsWith("en");

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto max-w-4xl min-w-0 px-4 py-8 overflow-x-hidden">
        <div className="mb-8">
          <Link to="/">
            <Button variant="ghost" size="sm" className="mb-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t("legal.backToApp")}
            </Button>
          </Link>
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary">
              <Shield className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {t("legal.privacy.title")}
              </h1>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>1. Introdução</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                O SwiftwapdriveSync ("nós", "nosso" ou "Serviço") está comprometido em proteger
                sua privacidade. Esta Política de Privacidade explica como coletamos, usamos,
                divulgamos e protegemos suas informações quando você usa nosso serviço de
                sincronização de mídias entre o WhatsApp Business (via API Meta / WhatsApp Cloud API)
                e o Google Drive.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Informações que Coletamos</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>Coletamos os seguintes tipos de informações:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Dados de conta:</strong> Endereço de e-mail e informações de
                  autenticação fornecidas durante o cadastro.
                </li>
                <li>
                  <strong>Tokens de acesso:</strong> Credenciais OAuth para conectar sua
                  conta do Google Drive (não armazenamos senhas).
                </li>
                <li>
                  <strong>Credenciais WhatsApp:</strong> Identificadores e tokens necessários para
                  conectar sua conta à <strong>API oficial Meta (WhatsApp Cloud API)</strong>. O Serviço
                  prioriza metadados e o processamento de <strong>mídias</strong>
                  sincronizadas ao Drive; mensagens apenas de texto podem não ser persistidas pela
                  plataforma quando não fazem parte do fluxo contratado.
                </li>
                <li>
                  <strong>Metadados de mídia:</strong> Nome de arquivo, tipo, tamanho e
                  timestamps das mídias processadas.
                </li>
                <li>
                  <strong>Logs de sincronização:</strong> Registros de ações realizadas
                  pelo sistema para fins de auditoria e suporte.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Como Usamos suas Informações</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>Utilizamos as informações coletadas para:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Processar e sincronizar suas mídias do WhatsApp para o Google Drive.</li>
                <li>Manter logs de atividade para suporte técnico e resolução de problemas.</li>
                <li>Melhorar e otimizar nosso serviço.</li>
                <li>Comunicar atualizações importantes sobre o serviço.</li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>4. Compartilhamento de Dados</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Não vendemos, alugamos ou compartilhamos suas informações pessoais com
                terceiros, exceto:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Google:</strong> Para autenticação e upload de arquivos ao seu
                  Google Drive (usando OAuth 2.0).
                </li>
                <li>
                  <strong>Meta (WhatsApp Cloud API):</strong> Para receber e processar eventos de
                  mensagens e mídias enviados ao seu número WhatsApp Business, conforme a
                  configuração do seu app e permissões concedidas.
                </li>
                <li>
                  <strong>Stripe:</strong> Para assinatura, cobrança e portal de
                  cancelamento. Não armazenamos dados do seu cartão.
                </li>
                <li>
                  <strong>Provedores de IA (Google Gemini e Anthropic):</strong> Somente
                  se você ativar a classificação inteligente, o conteúdo do documento é
                  enviado ao provedor para identificar o tipo e extrair campos (ver seção 8).
                </li>
                <li>
                  <strong>Infraestrutura (Supabase e Vercel):</strong> Hospedagem do
                  aplicativo, banco de dados e funções de backend.
                </li>
                <li>
                  <strong>Obrigações legais:</strong> Quando exigido por lei ou ordem judicial.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>5. Segurança dos Dados</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Implementamos medidas de segurança técnicas e organizacionais para proteger
                suas informações, incluindo:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Acesso às credenciais das integrações restrito ao backend autorizado.</li>
                <li>Comunicação via HTTPS/TLS.</li>
                <li>Row Level Security (RLS) no banco de dados para isolamento de dados.</li>
                <li>
                  Verificação de assinatura em webhooks (por exemplo HMAC da Meta em{" "}
                  <code className="text-xs">x-hub-signature-256</code>, quando configurado).
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>6. Retenção de Dados</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Os arquivos são processados e enviados ao seu Google Drive, onde ficam sob o
                seu controle — não mantemos uma cópia permanente do documento além do
                necessário para processar e organizar. Mantemos, enquanto a conta estiver
                ativa, os metadados de sincronização, os campos extraídos pela
                classificação (se ativada), os checklists e os logs de auditoria. Ao
                cancelar a assinatura, os arquivos já salvos continuam no seu Drive. Você
                pode pedir a exportação e a exclusão dos dados da conta pelo e-mail de
                contato; registros que a lei obriga guardar podem ser retidos pelo prazo legal.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>7. Seus Direitos</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>Você tem o direito de:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Acessar os dados que mantemos sobre você.</li>
                <li>Solicitar correção de dados incorretos.</li>
                <li>Solicitar exclusão de sua conta e dados associados.</li>
                <li>Revogar acesso às suas contas conectadas a qualquer momento.</li>
                <li>
                  Exercer os direitos da LGPD (Lei nº 13.709/2018, art. 18): confirmação
                  do tratamento, acesso, correção, anonimização, portabilidade,
                  eliminação e informação sobre compartilhamentos.
                </li>
                <li>Desativar a classificação inteligente e os avisos push a qualquer momento nas Configurações.</li>
              </ul>
            </CardContent>
          </Card>


          <Card>
            <CardHeader>
              <CardTitle>{en ? "8. AI classification and third-party documents" : "8. Classificação inteligente e documentos de terceiros"}</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                {en
                  ? "If you turn on smart classification and automatic organization, documents your clients send you on WhatsApp — which may contain third-party personal data — are sent to an AI provider (Google Gemini or Anthropic) only to identify the document type and extract fields such as name, amount and date. Extracted fields are stored in your account so you can search and track what is missing. Classification is off by default and only runs with your explicit opt-in in Settings."
                  : "Se você ativar a classificação inteligente e a organização automática, os documentos que seus clientes enviam no WhatsApp — que podem conter dados pessoais de terceiros — são enviados a um provedor de IA (Google Gemini ou Anthropic) apenas para identificar o tipo do documento e extrair campos como nome, valor e data. Os campos extraídos ficam na sua conta para busca e controle do que falta. A classificação é desligada por padrão e só roda com o seu consentimento explícito nas Configurações."}
              </p>
              <p className="mt-4">
                {en
                  ? "For your clients' data, you are the controller and Swiftwapdrive acts as processor, following your instructions. You are responsible for having a legal basis to receive and process those documents and for informing your clients, as applicable."
                  : "Quanto aos dados dos seus clientes, você é o controlador e o Swiftwapdrive atua como operador, seguindo as suas instruções. Cabe a você ter base legal para receber e tratar esses documentos e informar seus clientes, quando aplicável."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{en ? "9. Push notifications" : "9. Notificações push"}</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                {en
                  ? "If you enable device alerts, we store the push subscription of each device you authorize (browser endpoint, keys, language and user agent) only to send alerts such as new document organized, file waiting for review, documentation complete and the daily pending summary. Alerts never include the document content. You can turn each alert type, or the whole device, off at any time in Settings."
                  : "Se você ativar os avisos no aparelho, guardamos a inscrição push de cada dispositivo autorizado (endpoint do navegador, chaves, idioma e user agent) apenas para enviar avisos como documento novo organizado, arquivo aguardando revisão, documentação completa e o resumo diário de pendências. Os avisos nunca incluem o conteúdo do documento. Você pode desligar cada tipo de aviso, ou o aparelho inteiro, a qualquer momento nas Configurações."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{en ? "10. Payments, trial and cancellation" : "10. Pagamentos, teste grátis e cancelamento"}</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                {en
                  ? "Subscriptions are processed by Stripe; we do not store card data. The free trial lasts 14 days with no card required — to continue afterwards, add a payment method in Settings. You can manage and cancel on your own in the Stripe customer portal (Settings → Manage subscription / cancel). When you cancel, syncing stops at the end of the paid period and files already saved remain in your Google Drive."
                  : "As assinaturas são processadas pelo Stripe; não guardamos dados de cartão. O teste grátis dura 14 dias sem cadastrar cartão — para continuar depois, adicione a forma de pagamento nas Configurações. Você gerencia e cancela sozinho no portal do cliente do Stripe (Configurações → Gerenciar assinatura / cancelar). Ao cancelar, a sincronização para no fim do período já pago e os arquivos salvos continuam no seu Google Drive."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>11. Alterações nesta Política</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Podemos atualizar esta Política de Privacidade periodicamente. Notificaremos
                sobre alterações significativas por e-mail ou através de um aviso em nosso
                serviço. Recomendamos revisar esta página regularmente.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>12. Contato</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Para dúvidas ou solicitações sobre seus dados, escreva para{' '}
                <a href="mailto:diogos.nascimento@outlook.com">diogos.nascimento@outlook.com</a>.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/terms">
            <Button variant="outline">{t("legal.viewTerms")}</Button>
          </Link>
          <Link to="/">
            <Button>{t("legal.backToApp")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
