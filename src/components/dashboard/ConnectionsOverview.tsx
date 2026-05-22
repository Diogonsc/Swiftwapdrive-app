
import { useTranslation } from 'react-i18next'
import { FaWhatsapp, FaGoogleDrive } from "@/lib/icons";
import { ConnectionCard } from "@/components/ui/ConnectionCard";

interface ConnectionsOverviewProps {
  whatsappStatus: "connected" | "disconnected" | "pending" | "error";
  googleDriveStatus: "connected" | "disconnected" | "pending" | "error";
  whatsappNumber?: string;
  googleDriveEmail?: string;
  onConnectWhatsApp: () => void;
  onConnectGoogleDrive: () => void;
}

export function ConnectionsOverview({
  whatsappStatus,
  googleDriveStatus,
  whatsappNumber,
  googleDriveEmail,
  onConnectWhatsApp,
  onConnectGoogleDrive,
}: ConnectionsOverviewProps) {
  const { t } = useTranslation()

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <ConnectionCard
        title={t('dashboard.whatsappBusiness')}
        description={t('dashboard.whatsappSubtitle')}
        icon={FaWhatsapp}
        iconColor="text-emerald-500"
        status={whatsappStatus}
        actionLabel={
          whatsappStatus === "connected"
            ? t('dashboard.manage')
            : whatsappStatus === "pending"
              ? "Verificar Status" // TODO: i18n
              : t('common.connect') + " WhatsApp"
        }
        onAction={onConnectWhatsApp}
        details={
          whatsappStatus === "connected" && whatsappNumber
            ? [
                { label: t('dashboard.number'), value: whatsappNumber },
                { label: t('dashboard.webhook'), value: t('dashboard.active') },
              ]
            : undefined
        }
      />

      <ConnectionCard
        title={t('dashboard.googleDrive')}
        description={t('dashboard.googleDriveSubtitle')}
        icon={FaGoogleDrive}
        iconColor="text-blue-500"
        status={googleDriveStatus}
        actionLabel={googleDriveStatus === "connected" ? t('dashboard.manage') : t('settings.google.connect')}
        onAction={onConnectGoogleDrive}
        details={
          googleDriveStatus === "connected" && googleDriveEmail
            ? [
                { label: t('dashboard.account'), value: googleDriveEmail },
                { label: t('dashboard.rootFolder'), value: "/SwiftWapDrive" },
              ]
            : undefined
        }
      />
    </div>
  );
}
