import { WhatsAppConnectionGuide } from '@/components/whatsapp/WhatsAppConnectionGuide'
import { useTranslation } from 'react-i18next'
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DevicePhoneMobile, FaWhatsapp, HelpCircle, Mail } from "@/lib/icons";

const SUPPORT_EMAIL = "diogos.nascimento@outlook.com";
const SUPPORT_PHONE_E164 = "+552197381937";
/** Mesmo número em formato legível (DDD 21 + local). */
const SUPPORT_PHONE_DISPLAY = "+55 (21) 97381-937";
const WHATSAPP_LINK = `https://wa.me/${SUPPORT_PHONE_E164.replace(/\D/g, "")}`;

export default function Help() {
  const { t } = useTranslation()

  return (
    <AppLayout>
      <div className="mx-auto min-w-0 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {t('help.title')}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {t('help.subtitle')}
          </p>
        </div>

        <WhatsAppConnectionGuide />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg">{t('help.email')}</CardTitle>
                <CardDescription>{t('help.emailSubtitle')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-sm break-all">{SUPPORT_EMAIL}</p>
            <Button asChild className="shrink-0">
              <a href={`mailto:${SUPPORT_EMAIL}`}>{t('help.sendEmail')}</a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <DevicePhoneMobile className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg">{t('help.phone')}</CardTitle>
                <CardDescription>{t('help.phoneSubtitle')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-medium tabular-nums">{SUPPORT_PHONE_DISPLAY}</p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">{SUPPORT_PHONE_E164}</p>
            </div>
            <Button asChild variant="outline" className="shrink-0">
              <a href={`tel:${SUPPORT_PHONE_E164}`}>{t('help.callNow')}</a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600">
                <FaWhatsapp className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg">{t('help.whatsapp')}</CardTitle>
                <CardDescription>{t('help.whatsappSubtitle')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-medium tabular-nums">{SUPPORT_PHONE_DISPLAY}</p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">{SUPPORT_PHONE_E164}</p>
            </div>
            <Button asChild className="shrink-0 bg-[#25D366] text-white hover:bg-[#20BD5A]">
              <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">
                {t('help.openWhatsapp')}
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <HelpCircle className="h-4 w-4 shrink-0" />
              <CardTitle className="text-base font-medium text-foreground">{t('help.tip')}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {t('help.tipText')}
          </CardContent>
        </Card>
        </div>
      </div>
    </AppLayout>
  );
}
