import { useTranslation } from 'react-i18next'
import { Image, Video, FileAudio, FileText, CheckCircle2, HardDrive } from "@/lib/icons";
import { MetricCard } from "@/components/ui/MetricCard";

interface Metrics {
  totalFiles: number;
  images: number;
  videos: number;
  audios: number;
  documents: number;
  successRate: number;
  pendingFiles: number;
  storageUsed: string;
}

interface MetricsGridProps {
  metrics: Metrics;
}

export function MetricsGrid({ metrics }: MetricsGridProps) {
  const { t } = useTranslation()

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6">
      <MetricCard
        title={t('dashboard.totalFiles')}
        value={metrics.totalFiles}
        subtitle={t('dashboard.savedInDrive')}
        icon={CheckCircle2}
        trend={{ value: 12, isPositive: true }}
      />
      <MetricCard
        title={t('dashboard.images')}
        value={metrics.images}
        icon={Image}
      />
      <MetricCard
        title={t('dashboard.videos')}
        value={metrics.videos}
        icon={Video}
      />
      <MetricCard
        title={t('dashboard.audio')}
        value={metrics.audios}
        icon={FileAudio}
      />
      <MetricCard
        title={t('dashboard.documents')}
        value={metrics.documents}
        icon={FileText}
      />
      <MetricCard
        title={t('dashboard.storage')}
        value={metrics.storageUsed}
        subtitle={t('dashboard.usedInDrive')}
        icon={HardDrive}
      />
    </div>
  );
}
