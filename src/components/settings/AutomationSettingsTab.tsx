import { AutomationOverview } from "@/components/settings/AutomationOverview";
import {
  ConnectionAutomationCard,
  type ConnectionAutomationConnection,
} from "@/components/settings/ConnectionAutomationCard";
import { ContactBlockList } from "@/components/settings/ContactBlockList";
import { Skeleton } from "@/components/ui/skeleton";
import { useContactBlocks } from "@/hooks/useContactBlocks";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

export type AutomationSettingsWhatsAppConnection = ConnectionAutomationConnection;

export interface AutomationSettingsTabProps {
  userId: string | undefined;
  whatsappConnections: AutomationSettingsWhatsAppConnection[];
  onRefresh: () => void;
}

function AutomationOverviewSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          className="flex items-center gap-3 rounded-lg border bg-card p-4"
        >
          <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface AutomationSettingsTabContentProps {
  userId: string;
  whatsappConnections: AutomationSettingsWhatsAppConnection[];
  onRefresh: () => void;
}

function AutomationSettingsTabContent({
  userId,
  whatsappConnections,
  onRefresh,
}: AutomationSettingsTabContentProps) {
  const { t } = useTranslation();
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);

  const { blocks } = useContactBlocks(userId);

  useEffect(() => {
    let cancelled = false;

    const loadAutoSync = async () => {
      setIsLoadingSettings(true);
      try {
        const { data, error } = await supabase
          .from("user_settings")
          .select("auto_sync_enabled")
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;
        if (!cancelled) {
          setAutoSyncEnabled(data?.auto_sync_enabled ?? true);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setAutoSyncEnabled(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingSettings(false);
        }
      }
    };

    void loadAutoSync();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const pausedConnectionsCount = useMemo(
    () => whatsappConnections.filter((c) => c.automation_paused).length,
    [whatsappConnections],
  );

  const contactBlockConnections = useMemo(
    () =>
      whatsappConnections.map((c) => ({
        id: c.id,
        label: c.label,
        meta_phone_number_id: c.meta_phone_number_id,
      })),
    [whatsappConnections],
  );

  return (
    <div className="space-y-8">
      {isLoadingSettings ? (
        <AutomationOverviewSkeleton />
      ) : (
        <AutomationOverview
          autoSyncEnabled={autoSyncEnabled}
          pausedConnectionsCount={pausedConnectionsCount}
          blockedContactsCount={blocks.length}
        />
      )}

      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold tracking-tight">{t("settings.automation.title")}</h3>
          <p className="text-sm text-muted-foreground">
            {t("settings.automation.subtitle")}
          </p>
        </div>

        {whatsappConnections.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("settings.noWhatsappNumbers")}</p>
        ) : (
          <div className="space-y-4">
            {whatsappConnections.map((connection) => (
              <ConnectionAutomationCard
                key={connection.id}
                connection={connection}
                onUpdate={onRefresh}
              />
            ))}
          </div>
        )}
      </section>

      <ContactBlockList userId={userId} whatsappConnections={contactBlockConnections} />
    </div>
  );
}

export function AutomationSettingsTab({
  userId,
  whatsappConnections,
  onRefresh,
}: AutomationSettingsTabProps) {
  if (!userId) {
    return null;
  }

  return (
    <AutomationSettingsTabContent
      userId={userId}
      whatsappConnections={whatsappConnections}
      onRefresh={onRefresh}
    />
  );
}
