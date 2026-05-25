import { BlockedContactBadge } from "@/components/settings/BlockedContactBadge";
import { ContactBlockDialog } from "@/components/settings/ContactBlockDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContactSyncBlock } from "@/hooks/useContactBlocks";
import { useContactBlocks } from "@/hooks/useContactBlocks";
import type { WhatsAppConnection } from "@/hooks/useConnections";
import { Loader2, Plus, Trash2 } from "@/lib/icons";
import { format } from "date-fns";
import { getDateFnsLocale } from "@/i18n/dateLocale";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export interface ContactBlockListProps {
  userId: string;
  whatsappConnections: Array<{
    id: string;
    label: string | null;
    meta_phone_number_id: string | null;
  }>;
}

function formatDisplayPhone(normalized: string): string {
  const digits = normalized.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("55")) {
    const ddd = digits.slice(2, 4);
    const rest = digits.slice(4);
    if (rest.length === 9) {
      return `+55 (${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`;
    }
    if (rest.length === 8) {
      return `+55 (${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`;
    }
  }
  if (digits.length > 0) {
    return `+${digits}`;
  }
  return normalized;
}

function resolveScopeLabel(
  block: ContactSyncBlock,
  connections: ContactBlockListProps["whatsappConnections"],
  t: (key: string) => string,
): string {
  if (!block.whatsapp_connection_id) {
    return t("settings.automation.allConnections");
  }

  const fromProps = connections.find((c) => c.id === block.whatsapp_connection_id);
  if (fromProps?.label?.trim()) {
    return fromProps.label.trim();
  }

  const metaId =
    fromProps?.meta_phone_number_id ?? block.whatsapp_connections?.meta_phone_number_id ?? null;
  if (metaId && metaId.length >= 4) {
    return metaId.slice(-4);
  }

  return t("settings.automation.connectionWhatsapp");
}

function formatCreatedAt(iso: string, dateTimeFormat: string): string {
  return format(new Date(iso), dateTimeFormat, { locale: getDateFnsLocale() });
}

function formatBlockedUntil(iso: string, dateFormat: string): string {
  return format(new Date(iso), dateFormat, { locale: getDateFnsLocale() });
}

export function ContactBlockList({ userId, whatsappConnections }: ContactBlockListProps) {
  const { t } = useTranslation();
  const dateTimeFormat = t("settings.automation.dateTimeFormat");
  const dateFormat = t("settings.automation.dateFormat");
  const { blocks, isLoading, fetchBlocks, removeBlock } = useContactBlocks(userId);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const dialogConnections = useMemo<WhatsAppConnection[]>(
    () =>
      whatsappConnections.map((c) => ({
        id: c.id,
        label: c.label,
        phone_number_id: c.meta_phone_number_id ?? "",
        customer_phone_number: null,
        status: "connected",
        connected_at: null,
        automation_paused: false,
        automation_paused_at: null,
        automation_pause_reason: null,
      })),
    [whatsappConnections],
  );

  const handleRemove = async (blockId: string) => {
    setRemovingId(blockId);
    try {
      await removeBlock(blockId);
      toast.success(t("settings.automation.removeSuccess"));
    } catch (err) {
      console.error(err);
      toast.error(t("settings.automation.removeError"));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <CardTitle className="text-base font-semibold">{t("settings.automation.blockedContacts")}</CardTitle>
          <Button type="button" size="sm" className="gap-2" onClick={() => setIsDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("settings.automation.addContact")}
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : blocks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("settings.automation.noBlockedContacts")}
            </p>
          ) : (
            <div className="space-y-3">
              {blocks.map((block) => {
                const displayName = block.sender_display_name?.trim();
                const untilLabel = block.blocked_until
                  ? formatBlockedUntil(block.blocked_until, dateFormat)
                  : null;

                return (
                  <div
                    key={block.id}
                    className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-foreground min-w-0">
                          {formatDisplayPhone(block.sender_phone_normalized)}
                          {displayName ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {displayName}
                            </span>
                          ) : null}
                        </p>
                        <BlockedContactBadge
                          reason={block.reason ?? undefined}
                          layer="contact"
                          size="sm"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("settings.automation.scopeLabel")} {resolveScopeLabel(block, whatsappConnections, t)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatCreatedAt(block.created_at, dateTimeFormat)}
                      </p>
                      {untilLabel ? (
                        <p className="text-xs text-muted-foreground">{t("settings.automation.until")} {untilLabel}</p>
                      ) : null}
                      {block.reason?.trim() ? (
                        <p className="text-xs text-muted-foreground/80">{block.reason.trim()}</p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-destructive hover:text-destructive"
                      onClick={() => handleRemove(block.id)}
                      disabled={removingId === block.id}
                    >
                      {removingId === block.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Trash2 className="mr-1 h-4 w-4" />
                          {t("settings.automation.removeBlock")}
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ContactBlockDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        userId={userId}
        whatsappConnections={dialogConnections}
        onSuccess={() => {
          void fetchBlocks();
        }}
      />
    </>
  );
}
