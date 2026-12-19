import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, FileText } from "@/lib/icons";

export default function TermsOfService() {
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
              <FileText className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {t("legal.terms.title")}
              </h1>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>1. Aceitação dos Termos</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Ao acessar ou usar o SwiftwapdriveSync ("Serviço"), você concorda em estar
                vinculado a estes Termos de Serviço. Se você não concordar com qualquer
                parte destes termos, não poderá acessar ou usar o Serviço.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Descrição do Serviço</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                O SwiftwapdriveSync é um serviço que automatiza a sincronização de arquivos
                de mídia (imagens, vídeos, áudios e documentos) recebidos via WhatsApp
                Business para o Google Drive do usuário. O serviço:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  Recebe eventos da <strong>API oficial Meta (WhatsApp Cloud API)</strong> para
                  mídias enviadas ao seu número WhatsApp Business (webhook assinado).
                </li>
                <li>Processa e faz upload dos arquivos para o Google Drive conectado.</li>
                <li>
                  Com a sua ativação, classifica documentos por IA, organiza nas pastas
                  dos seus clientes, mostra o que falta por checklist e avisa você por
                  notificação push neste app.
                </li>
                <li>Mantém logs de sincronização para auditoria.</li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Requisitos de Conta</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>Para usar o Serviço, você deve:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Ter pelo menos 18 anos de idade.</li>
                <li>Possuir uma conta Google válida para conexão do Google Drive.</li>
                <li>
                  Ter acesso a uma conta <strong>WhatsApp Business</strong> configurada para a{" "}
                  <strong>API oficial da Meta (WhatsApp Cloud API)</strong>.
                </li>
                <li>Fornecer informações precisas e completas durante o cadastro.</li>
                <li>Manter a segurança de suas credenciais de acesso.</li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>4. Uso Aceitável</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>Você concorda em não usar o Serviço para:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Violar qualquer lei ou regulamento aplicável.</li>
                <li>Transmitir conteúdo ilegal, difamatório ou prejudicial.</li>
                <li>Tentar acessar dados de outros usuários.</li>
                <li>Interferir ou interromper o funcionamento do Serviço.</li>
                <li>Fazer engenharia reversa ou descompilar o software.</li>
                <li>Usar o Serviço para spam ou distribuição de malware.</li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>5. Integrações de Terceiros</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                O Serviço integra-se com plataformas de terceiros (principalmente{" "}
                <strong>Meta (Facebook / WhatsApp Cloud API)</strong> e <strong>Google</strong>). O uso
                está sujeito aos termos e políticas dessas plataformas:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Meta:</strong> Termos para Desenvolvedores, Políticas da Plataforma e
                  requisitos da <strong>WhatsApp Business Platform / Cloud API</strong>.
                </li>
                <li>
                  <strong>WhatsApp:</strong> Política de Negócios do WhatsApp e condições de uso da API.
                </li>
                <li>
                  <strong>Google:</strong> Termos de Serviço do Google e Política de APIs (Google Drive).
                </li>
              </ul>
              <p className="mt-4">
                Não somos responsáveis por alterações, interrupções ou políticas dessas
                plataformas de terceiros.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>6. Propriedade Intelectual</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                O Serviço e seu conteúdo original, recursos e funcionalidades são de
                propriedade do SwiftwapdriveSync e estão protegidos por direitos autorais,
                marcas registradas e outras leis de propriedade intelectual.
              </p>
              <p className="mt-4">
                Você mantém todos os direitos sobre os arquivos que sincroniza através
                do Serviço. Concedemos a você uma licença limitada, não exclusiva e
                revogável para usar o Serviço conforme estes Termos.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>7. Limitação de Responsabilidade</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                O Serviço é fornecido "como está" e "conforme disponível". Não garantimos
                que o Serviço será ininterrupto, seguro ou livre de erros. Na extensão
                máxima permitida por lei:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  Não seremos responsáveis por danos indiretos, incidentais, especiais
                  ou consequenciais.
                </li>
                <li>
                  Não seremos responsáveis por perda de dados, lucros ou oportunidades
                  de negócio.
                </li>
                <li>
                  Nossa responsabilidade total não excederá o valor pago pelo Serviço
                  nos últimos 12 meses.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>8. Indenização</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Você concorda em indenizar e isentar o SwiftwapdriveSync de quaisquer
                reivindicações, danos, perdas ou despesas decorrentes de:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Seu uso do Serviço.</li>
                <li>Violação destes Termos.</li>
                <li>Violação de direitos de terceiros.</li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>9. Encerramento</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Podemos suspender ou encerrar seu acesso ao Serviço imediatamente,
                sem aviso prévio, por qualquer motivo, incluindo violação destes Termos.
                Você pode cancelar a assinatura sozinho, a qualquer momento, em
                Configurações → Gerenciar assinatura / cancelar (portal do Stripe), sem
                precisar falar com o suporte.
              </p>
              <p className="mt-4">
                {en
                  ? "The free trial lasts 14 days with no card required. If no payment method is added by the end of the trial, nothing is charged and the plan returns to free. When a paid subscription is cancelled, syncing stops at the end of the paid period. Files already saved always remain in your Google Drive — cancelling never deletes them."
                  : "O teste grátis dura 14 dias sem cadastrar cartão. Se nenhuma forma de pagamento for adicionada até o fim do teste, nada é cobrado e o plano volta ao gratuito. No cancelamento de assinatura paga, a sincronização para no fim do período já pago. Os arquivos já salvos continuam sempre no seu Google Drive — cancelar nunca apaga seus arquivos."}
              </p>
              <p className="mt-4">
                {en
                  ? "Push notifications are the official alert channel to you; delivery depends on your device, browser and operating system, so alerts are best-effort. Reminders to your clients on WhatsApp are only sent with your approval, and the WhatsApp connection depends on Meta's platform and approvals, which may change or limit availability."
                  : "As notificações push são o canal oficial de aviso a você; a entrega depende do aparelho, do navegador e do sistema operacional, por isso os avisos são de melhor esforço. Lembretes aos seus clientes no WhatsApp só são enviados com a sua aprovação, e a conexão com o WhatsApp depende da plataforma e das aprovações da Meta, que podem mudar ou limitar a disponibilidade."}
              </p>
              <p className="mt-4">
                Após o encerramento, seu direito de usar o Serviço cessará imediatamente.
                As seções que por sua natureza devem sobreviver ao encerramento
                permanecerão em vigor.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>10. Alterações nos Termos</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Reservamo-nos o direito de modificar estes Termos a qualquer momento.
                Notificaremos sobre alterações significativas por e-mail ou através
                de um aviso no Serviço. O uso continuado do Serviço após alterações
                constitui aceitação dos novos Termos.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>11. Lei Aplicável</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Estes Termos serão regidos e interpretados de acordo com as leis do
                Brasil, sem considerar conflitos de disposições legais. Qualquer
                disputa será resolvida nos tribunais competentes do Brasil.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>12. Contato</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-muted-foreground">
              <p>
                Se você tiver dúvidas sobre estes Termos de Serviço, entre em contato pelo e-mail{' '}
                <a href="mailto:diogos.nascimento@outlook.com">diogos.nascimento@outlook.com</a>.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/privacy">
            <Button variant="outline">{t("legal.viewPrivacy")}</Button>
          </Link>
          <Link to="/">
            <Button>{t("legal.backToApp")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
