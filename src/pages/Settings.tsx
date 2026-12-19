import { useTranslation } from 'react-i18next'
import { AppLayout } from "@/components/layout/AppLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { PushNotificationSettings } from "@/components/pwa/PushNotificationSettings";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WhatsAppConnectButton } from "@/components/whatsapp/WhatsAppConnectButton";
import { useAuth } from "@/contexts/AuthContext";
import { OVERAGE_PRICE_PER_FILE_BRL, PLAN_PRICE_IDS } from "@/lib/plans";
import type { ConnectionStatus } from "@/hooks/useConnections";
import { useConnections } from "@/hooks/useConnections";
import { supabase } from "@/integrations/supabase/client";
import {
  FaGoogleDrive,
  FaWhatsapp,
  FolderTree,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  ShieldX,
  Trash2,
} from "@/lib/icons";
import { AutomationSettingsTab } from "@/components/settings/AutomationSettingsTab";
import {
  defaultExtractionLimitForPlan,
  planAllowsAiExtraction,
} from "@/lib/planExtraction";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

const VALID_TABS = ["whatsapp", "google", "routing", "automation", "general"] as const;
type SettingsTab = (typeof VALID_TABS)[number];
type RuleFileType = "image" | "video" | "audio" | "document" | "all";

/** Linha da tabela `whatsapp_connections` na aba Configurações (Meta). */
interface WhatsAppConnection {
  id: string;
  label: string | null;
  phone_number_id: string | null;
  meta_phone_number_id: string | null;
  meta_waba_id: string | null;
  status: ConnectionStatus;
  connected_at: string | null;
  provider: string | null;
  customer_phone_number?: string | null;
  automation_paused: boolean;
  automation_paused_at: string | null;
  automation_pause_reason: string | null;
}

interface SubscriptionInfo {
  plan: string;
  plan_name: string | null;
  plan_price: number | null;
  monthly_file_limit: number | null;
  files_used_current_month: number | null;
  monthly_extraction_limit: number | null;
  extractions_used_current_month: number | null;
  overage_enabled: boolean;
  stripe_customer_id: string | null;
  status: string | null;
}

interface GeneralConfigState {
  autoSyncEnabled: boolean;
  syncImages: boolean;
  syncVideos: boolean;
  syncAudio: boolean;
  syncDocuments: boolean;
  folderStructure: string;
  notificationOnError: boolean;
  notificationOnSuccess: boolean;
  aiExtractionEnabled: boolean;
  organizerEnabled: boolean;
  organizerNamePattern: string;
  clientPagesEnabled: boolean;
  missingDocsEnabled: boolean;
  officePackageEnabled: boolean;
}

export default function Settings() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (VALID_TABS.includes(searchParams.get("tab") as SettingsTab)
    ? searchParams.get("tab")
    : "whatsapp") as SettingsTab;

  const setActiveTab = (tab: string) => {
    setSearchParams({ tab }, { replace: true });
  };

  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshingGoogle, setIsRefreshingGoogle] = useState<string | null>(null);
  const [isSubscribing, setIsSubscribing] = useState(false);

  const [newGoogleLabel, setNewGoogleLabel] = useState("");
  const [folderDrafts, setFolderDrafts] = useState<Record<string, string>>({});
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const {
    isLoading: isLoadingConnections,
    whatsappConnections,
    googleAccounts,
    routingRules,
    refetch: refetchConnections,
  } = useConnections(user?.id);
  const [whatsappRows, setWhatsappRows] = useState<WhatsAppConnection[]>([]);

  const loadWhatsAppRows = useCallback(async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from("whatsapp_connections")
      .select(
        "id, label, phone_number_id, meta_phone_number_id, meta_waba_id, status, connected_at, provider, customer_phone_number, automation_paused, automation_paused_at, automation_pause_reason",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) {
      console.error(error);
      return;
    }
    setWhatsappRows((data || []) as WhatsAppConnection[]);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || isLoadingConnections) return;
    loadWhatsAppRows();
  }, [user?.id, isLoadingConnections, loadWhatsAppRows]);
  const [generalConfig, setGeneralConfig] = useState<GeneralConfigState>({
    autoSyncEnabled: true,
    syncImages: true,
    syncVideos: true,
    syncAudio: true,
    syncDocuments: true,
    folderStructure: "date_type",
    notificationOnError: true,
    notificationOnSuccess: false,
    aiExtractionEnabled: false,
    organizerEnabled: false,
    organizerNamePattern: "date_type_client",
    clientPagesEnabled: false,
    missingDocsEnabled: false,
    officePackageEnabled: false,
  });
  const [newRule, setNewRule] = useState<{
    whatsappConnectionId: string;
    googleDriveAccountId: string;
    fileType: RuleFileType;
    isDefault: boolean;
  }>({
    whatsappConnectionId: "",
    googleDriveAccountId: "",
    fileType: "all",
    isDefault: false,
  });

  const connectedWhatsAppCount = useMemo(
    () => whatsappConnections.filter((item) => item.status === "connected" || item.status === "pending").length,
    [whatsappConnections],
  );
  const connectedGoogleCount = useMemo(
    () => googleAccounts.filter((item) => item.status === "connected" || item.status === "pending").length,
    [googleAccounts],
  );

  const loadConfig = useCallback(async () => {
    if (!user) return;

    try {
      const [
        { data: subscriptionData },
        { data: settingsData },
      ] = await Promise.all([
        supabase
          .from("subscriptions")
          .select("plan, plan_name, plan_price, monthly_file_limit, files_used_current_month, monthly_extraction_limit, extractions_used_current_month, overage_enabled, stripe_customer_id, status")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("user_settings")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      if (subscriptionData) {
        setSubscription({
          plan: subscriptionData.plan ?? "professional",
          plan_name: subscriptionData.plan_name ?? t("settings.general.defaultPlanName"),
          plan_price: subscriptionData.plan_price ?? 9700,
          monthly_file_limit: subscriptionData.monthly_file_limit ?? 200,
          files_used_current_month: subscriptionData.files_used_current_month ?? 0,
          monthly_extraction_limit: subscriptionData.monthly_extraction_limit
            ?? defaultExtractionLimitForPlan(subscriptionData.plan),
          extractions_used_current_month: subscriptionData.extractions_used_current_month ?? 0,
          overage_enabled: subscriptionData.overage_enabled ?? false,
          stripe_customer_id: subscriptionData.stripe_customer_id ?? null,
          status: subscriptionData.status ?? null,
        });
      }

      if (settingsData) {
        setGeneralConfig({
          autoSyncEnabled: settingsData.auto_sync_enabled,
          syncImages: settingsData.sync_images,
          syncVideos: settingsData.sync_videos,
          syncAudio: settingsData.sync_audio,
          syncDocuments: settingsData.sync_documents,
          folderStructure: settingsData.folder_structure,
          notificationOnError: settingsData.notification_on_error,
          notificationOnSuccess: settingsData.notification_on_success,
          aiExtractionEnabled: settingsData.ai_extraction_enabled ?? false,
          organizerEnabled: settingsData.organizer_enabled ?? false,
          organizerNamePattern: settingsData.organizer_name_pattern ?? "date_type_client",
          clientPagesEnabled: settingsData.client_pages_enabled ?? false,
          missingDocsEnabled: settingsData.missing_docs_enabled ?? false,
          officePackageEnabled: settingsData.pacote_escritorio_enabled ?? false,
        });
      }

    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.loadError"));
    }
  }, [user, t]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Assinar novamente após o fim do teste grátis (plano revertido para
  // free). Abre o checkout do Stripe com o plano Profissional — sem
  // novo teste, porque o trial já foi usado (a function valida isso).
  const handleSubscribeProfessional = async () => {
    if (!user?.id || !user.email) return;
    setIsSubscribing(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-checkout-session", {
        body: {
          priceId: PLAN_PRICE_IDS.professional,
          userId: user.id,
          email: user.email,
        },
      });
      if (error) throw error;
      const url = data && typeof data === "object" && "url" in data
        ? (data as { url?: string }).url
        : undefined;
      if (!url || typeof url !== "string") throw new Error("invalid checkout response");
      window.location.href = url;
    } catch (e) {
      console.error(e);
      toast.error(t("settings.general.subscribeError"));
      setIsSubscribing(false);
    }
  };

  // Etapa 4: cancelamento/gerenciamento self-service via Stripe
  // Customer Portal. Os arquivos já salvos ficam no Drive do cliente.
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const handleOpenBillingPortal = async () => {
    setIsOpeningPortal(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "create-billing-portal-session",
        { body: {} },
      );
      const payload = data as { url?: string; code?: string } | null;
      if (payload?.code === "portal_not_configured") {
        toast.error(t("settings.general.billingPortalNotConfigured"));
        setIsOpeningPortal(false);
        return;
      }
      if (error) throw error;
      if (!payload?.url) throw new Error("invalid portal response");
      window.location.href = payload.url;
    } catch (e) {
      // functions.invoke lança em status != 2xx; o corpo com o code
      // vem em e.context quando disponível.
      const context = (e as { context?: Response })?.context;
      if (context) {
        try {
          const body = (await context.clone().json()) as { code?: string };
          if (body?.code === "portal_not_configured") {
            toast.error(t("settings.general.billingPortalNotConfigured"));
            setIsOpeningPortal(false);
            return;
          }
        } catch {
          // segue para o erro genérico abaixo
        }
      }
      console.error(e);
      toast.error(t("settings.general.billingPortalError"));
      setIsOpeningPortal(false);
    }
  };

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`subscriptions:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "subscriptions",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          loadConfig();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadConfig]);

  useEffect(() => {
    setFolderDrafts(
      Object.fromEntries(
        googleAccounts.map((account) => [account.id, account.root_folder_path || "/SwiftWapDrive"]),
      ),
    );
  }, [googleAccounts]);

  const handleSaveGeneral = async () => {
    if (!user) return;
    setIsSaving(true);
    try {
      const { error } = await supabase
        .from("user_settings")
        .upsert({
          user_id: user.id,
          auto_sync_enabled: generalConfig.autoSyncEnabled,
          sync_images: generalConfig.syncImages,
          sync_videos: generalConfig.syncVideos,
          sync_audio: generalConfig.syncAudio,
          sync_documents: generalConfig.syncDocuments,
          folder_structure: generalConfig.folderStructure,
          notification_on_error: generalConfig.notificationOnError,
          notification_on_success: generalConfig.notificationOnSuccess,
          ai_extraction_enabled: generalConfig.aiExtractionEnabled,
          organizer_enabled: generalConfig.organizerEnabled,
          organizer_name_pattern: generalConfig.organizerNamePattern,
        }, { onConflict: "user_id" });
      if (error) throw error;
      toast.success(t('settings.general.saveSettings'));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAuthorizeGoogle = async () => {
    toast.info(t("settings.toast.oauthStarting"));
    try {
      localStorage.setItem("google_oauth_account_label", newGoogleLabel.trim() || t("settings.google.defaultDriveLabel"));
      const { data, error } = await supabase.functions.invoke("google-oauth", {
        body: {
          action: "authorize",
          redirectUri: `${window.location.origin}/oauth/callback`,
          accountLabel: newGoogleLabel.trim() || undefined,
        },
      });
      if (error) throw error;
      if (data?.authUrl) {
        window.location.href = data.authUrl;
      }
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.oauthStartError"));
    }
  };

  const handleWhatsAppConnected = async () => {
    await refetchConnections();
    await loadWhatsAppRows();
    await loadConfig();
    toast.success(t("settings.toast.whatsappUpdated"));
  };

  const handleDisconnectWhatsApp = async (connectionId: string) => {
    try {
      const { error } = await supabase
        .from("whatsapp_connections")
        .update({
          status: "disconnected",
        })
        .eq("id", connectionId);
      if (error) throw error;
      await refetchConnections();
      await loadWhatsAppRows();
      await loadConfig();
      toast.success(t("settings.toast.whatsappDisconnected"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.whatsappDisconnectError"));
    }
  };

  const handleDisconnectGoogle = async (accountId: string) => {
    try {
      const { error } = await supabase
        .from("google_drive_accounts")
        .update({
          status: "disconnected",
          token_expires_at: null,
          connected_at: null,
        })
        .eq("id", accountId);
      if (error) throw error;
      await loadConfig();
      toast.success(t("settings.toast.googleDisconnected"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.googleDisconnectError"));
    }
  };

  const handleRefreshGoogleAccount = async (accountId: string) => {
    setIsRefreshingGoogle(accountId);
    try {
      const { data, error } = await supabase.functions.invoke("google-oauth", {
        body: { action: "refresh", accountId },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("settings.toast.tokenRenewFailed"));
      await loadConfig();
      toast.success(t("settings.toast.googleTokenRenewed"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.googleTokenRenewError"));
    } finally {
      setIsRefreshingGoogle(null);
    }
  };

  const handleSaveGoogleFolder = async (accountId: string) => {
    const folderPath = (folderDrafts[accountId] || "").trim() || "/SwiftWapDrive";
    try {
      const { error } = await supabase
        .from("google_drive_accounts")
        .update({ root_folder_path: folderPath })
        .eq("id", accountId);
      if (error) throw error;
      await loadConfig();
      toast.success(t("settings.toast.rootFolderUpdated"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.rootFolderError"));
    }
  };

  const handleCreateRoutingRule = async () => {
    if (!user) return;
    if (!newRule.whatsappConnectionId || !newRule.googleDriveAccountId) {
      toast.error(t("settings.toast.selectConnection"));
      return;
    }

    try {
      if (newRule.isDefault) {
        await supabase
          .from("media_routing_rules")
          .update({ is_default: false })
          .eq("user_id", user.id)
          .eq("whatsapp_connection_id", newRule.whatsappConnectionId);
      }

      const payload = {
        user_id: user.id,
        whatsapp_connection_id: newRule.whatsappConnectionId,
        google_drive_account_id: newRule.googleDriveAccountId,
        file_type: newRule.fileType === "all" ? null : newRule.fileType,
        is_default: newRule.isDefault || newRule.fileType === "all",
        is_active: true,
      };

      const { error } = await supabase.from("media_routing_rules").insert(payload);
      if (error) throw error;

      setNewRule({
        whatsappConnectionId: "",
        googleDriveAccountId: "",
        fileType: "all",
        isDefault: false,
      });
      await loadConfig();
      toast.success(t("settings.toast.routingCreated"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.routingCreateError"));
    }
  };

  const handleToggleRoutingRule = async (ruleId: string, active: boolean) => {
    try {
      const { error } = await supabase
        .from("media_routing_rules")
        .update({ is_active: active })
        .eq("id", ruleId);
      if (error) throw error;
      await loadConfig();
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.routingUpdateError"));
    }
  };

  const handleDeleteRoutingRule = async (ruleId: string) => {
    try {
      const { error } = await supabase.from("media_routing_rules").delete().eq("id", ruleId);
      if (error) throw error;
      await loadConfig();
      toast.success(t("settings.toast.routingRemoved"));
    } catch (error) {
      console.error(error);
      toast.error(t("settings.toast.routingRemoveError"));
    }
  };

  const statusBadge = (status: string) => {
    if (status === "connected") return <Badge className="bg-primary/10 text-primary border-primary/20">{t('settings.google.connected')}</Badge>;
    if (status === "pending") return <Badge variant="secondary">{t('connections.pending')}</Badge>;
    if (status === "error") return <Badge variant="destructive">{t('connections.error')}</Badge>;
    return <Badge variant="outline">{t('connections.disconnected')}</Badge>;
  };

  const ruleTypeLabel = (fileType: (typeof routingRules)[number]["file_type"]) => {
    if (!fileType) return t('logs.allTypes');
    if (fileType === "image") return t('files.images');
    if (fileType === "video") return t('files.videos');
    if (fileType === "audio") return t('files.audio');
    return t('files.documents');
  };

  const whatsappCardRows: WhatsAppConnection[] =
    whatsappRows.length > 0
      ? whatsappRows
      : whatsappConnections.map((c) => ({
          id: c.id,
          label: c.label,
          phone_number_id: c.phone_number_id,
          meta_phone_number_id: null,
          meta_waba_id: null,
          status: c.status,
          connected_at: c.connected_at,
          provider: null,
          customer_phone_number: c.customer_phone_number,
          automation_paused: c.automation_paused,
          automation_paused_at: c.automation_paused_at,
          automation_pause_reason: c.automation_pause_reason,
        }));

  const whatsappLabelById = (id: string) =>
    whatsappCardRows.find((item) => item.id === id)?.label ||
    whatsappCardRows.find((item) => item.id === id)?.phone_number_id ||
    id;

  const displayWhatsAppNumber = (item: WhatsAppConnection) => {
    if (item.label?.startsWith("WhatsApp ")) {
      const rest = item.label.slice("WhatsApp ".length);
      if (rest.trim()) return rest.trim();
    }
    if (item.label?.trim()) return item.label.trim();
    return item.meta_phone_number_id || item.phone_number_id || "—";
  };

  const metaOrDisplayId = (item: WhatsAppConnection) =>
    item.meta_phone_number_id || item.phone_number_id || "—";

  const primaryWhatsapp = whatsappConnections.find(
    (c) => c.status === "connected" || c.status === "pending",
  );
  const primaryDisplayNumber =
    (primaryWhatsapp?.label?.startsWith("WhatsApp ")
      ? primaryWhatsapp.label.slice("WhatsApp ".length)
      : primaryWhatsapp?.label) ||
    primaryWhatsapp?.phone_number_id;

  const googleLabelById = (id: string) =>
    googleAccounts.find((item) => item.id === id)?.label ||
    googleAccounts.find((item) => item.id === id)?.account_email ||
    id;

  if (isLoadingConnections) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('settings.title')}
        </h1>
        <p className="text-muted-foreground">
          {t('settings.subtitle')}
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full max-w-2xl grid-cols-5 overflow-x-auto">
          <TabsTrigger value="whatsapp" className="gap-2">
            <FaWhatsapp className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.tabs.whatsapp')}</span>
          </TabsTrigger>
          <TabsTrigger value="google" className="gap-2">
            <FaGoogleDrive className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.tabs.google')}</span>
          </TabsTrigger>
          <TabsTrigger value="routing" className="gap-2">
            <LinkIcon className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.tabs.routing')}</span>
          </TabsTrigger>
          <TabsTrigger value="automation" className="gap-2">
            <ShieldX className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.tabs.automation')}</span>
          </TabsTrigger>
          <TabsTrigger value="general" className="gap-2">
            <FolderTree className="h-4 w-4" />
            <span className="hidden sm:inline">{t('settings.tabs.general')}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="whatsapp" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.whatsapp.title')}</CardTitle>
              {/* Remover completamente o alerta de limite de conexões WhatsApp */}
              {/* O Plano Essencial inclui 1 número WhatsApp — sem alerta de limite */}
            </CardHeader>
            <CardContent className="space-y-4">
              <WhatsAppConnectButton
                onSuccess={handleWhatsAppConnected}
                currentStatus={primaryWhatsapp ? "connected" : "disconnected"}
                connectedNumber={primaryDisplayNumber || undefined}
              />
              <div className="space-y-3">
                {whatsappCardRows.length === 0 && (
                  <p className="text-sm text-muted-foreground">{t('settings.toast.noWhatsappConnected')}</p>
                )}
                {whatsappCardRows.map((item) => {
                  return (
                    <div key={item.id} className="rounded-lg border p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">
                            {item.label ||
                              t("settings.whatsapp.fallbackLabel", {
                                suffix: (item.phone_number_id || "").slice(-4),
                              })}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {t("settings.whatsapp.number")}: {displayWhatsAppNumber(item)}
                          </p>
                          {(item.meta_phone_number_id || item.phone_number_id) ? (
                            <p className="text-xs text-muted-foreground font-mono">
                              {t("settings.whatsapp.phoneNumberId")}: {metaOrDisplayId(item)}
                            </p>
                          ) : null}
                          {item.customer_phone_number ? (
                            <p className="text-xs text-muted-foreground">
                              {t("settings.automation.yourNumber")} {item.customer_phone_number}
                            </p>
                          ) : null}
                        </div>
                        {statusBadge(item.status)}
                      </div>
                      <Button variant="destructive" size="sm" onClick={() => handleDisconnectWhatsApp(item.id)}>
                        <Trash2 className="h-4 w-4 mr-2" />
                        {t('settings.whatsapp.disconnect')}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="google" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.google.title')}</CardTitle>
              {/* Remover completamente o alerta de limite de conexões Google Drive */}
              {/* O Plano Essencial inclui 1 Google Drive — sem alerta de limite */}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <Input
                  placeholder={t("settings.toast.accountLabelPlaceholder")}
                  value={newGoogleLabel}
                  onChange={(event) => setNewGoogleLabel(event.target.value)}
                />
                <Button onClick={handleAuthorizeGoogle}>
                  <Shield className="mr-2 h-4 w-4" />
                  {t('settings.google.connect')}
                </Button>
              </div>

              <div className="space-y-3">
                {googleAccounts.length === 0 && (
                  <p className="text-sm text-muted-foreground">{t('settings.toast.noGoogleConnected')}</p>
                )}
                {googleAccounts.map((account) => (
                  <div key={account.id} className="rounded-lg border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">{account.label || t("settings.google.defaultAccount")}</p>
                        <p className="text-xs text-muted-foreground">{account.account_email || t("settings.google.emailUnknown")}</p>
                      </div>
                      {statusBadge(account.status)}
                    </div>
                    <div className="flex flex-col gap-3 md:flex-row md:items-center">
                      <Input
                        value={folderDrafts[account.id] || "/SwiftWapDrive"}
                        onChange={(event) =>
                          setFolderDrafts((prev) => ({ ...prev, [account.id]: event.target.value }))
                        }
                        placeholder={t("settings.google.folderPlaceholder")}
                      />
                      <Button variant="outline" onClick={() => handleSaveGoogleFolder(account.id)}>
                        {t("settings.google.saveFolder")}
                      </Button>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => handleRefreshGoogleAccount(account.id)}
                        disabled={isRefreshingGoogle === account.id}
                      >
                        <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshingGoogle === account.id ? "animate-spin" : ""}`} />
                        {t('settings.google.renewToken')}
                      </Button>
                      <Button variant="destructive" onClick={() => handleDisconnectGoogle(account.id)}>
                        <Trash2 className="h-4 w-4 mr-2" />
                        {t('settings.google.disconnect')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="routing" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.routing.title')}</CardTitle>
              <CardDescription>
                {t('settings.routing.subtitle')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t("settings.routing.whatsappNumber")}</Label>
                  <Select
                    value={newRule.whatsappConnectionId}
                    onValueChange={(value) =>
                      setNewRule((prev) => ({ ...prev, whatsappConnectionId: value }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("settings.toast.selectPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {whatsappConnections.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.label || item.phone_number_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{t("settings.routing.googleAccount")}</Label>
                  <Select
                    value={newRule.googleDriveAccountId}
                    onValueChange={(value) =>
                      setNewRule((prev) => ({ ...prev, googleDriveAccountId: value }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("settings.toast.selectPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {googleAccounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.label || account.account_email || account.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{t("settings.routing.fileType")}</Label>
                  <Select
                    value={newRule.fileType}
                    onValueChange={(value) =>
                      setNewRule((prev) => ({ ...prev, fileType: value as RuleFileType }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("settings.toast.typePlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('connections.allDefault').split('•')[0].trim()}</SelectItem>
                      <SelectItem value="image">{t('files.images')}</SelectItem>
                      <SelectItem value="video">{t('files.videos')}</SelectItem>
                      <SelectItem value="audio">{t('files.audio')}</SelectItem>
                      <SelectItem value="document">{t('files.documents')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <Label>{t("settings.routing.markAsDefault")}</Label>
                  <Switch
                    checked={newRule.isDefault}
                    onCheckedChange={(checked) => setNewRule((prev) => ({ ...prev, isDefault: checked }))}
                  />
                </div>
              </div>
              <Button onClick={handleCreateRoutingRule}>
                <LinkIcon className="mr-2 h-4 w-4" />
                {t('settings.routing.addRule')}
              </Button>

              <div className="space-y-3 pt-2">
                {routingRules.length === 0 && (
                  <p className="text-sm text-muted-foreground">{t('settings.toast.noRules')}</p>
                )}
                {routingRules.map((rule) => (
                  <div key={rule.id} className="rounded-lg border p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{whatsappLabelById(rule.whatsapp_connection_id)} {"->"} {googleLabelById(rule.google_drive_account_id)}</p>
                        <p className="text-xs text-muted-foreground">{ruleTypeLabel(rule.file_type)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {rule.is_default && <Badge>{t('settings.routing.default')}</Badge>}
                        <Switch
                          checked={rule.is_active}
                          onCheckedChange={(checked) => handleToggleRoutingRule(rule.id, checked)}
                        />
                        <Button variant="ghost" size="icon" onClick={() => handleDeleteRoutingRule(rule.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="automation" className="space-y-6">
          <AutomationSettingsTab
            userId={user?.id}
            whatsappConnections={whatsappRows.map((item) => ({
              id: item.id,
              label: item.label,
              phone_number_id: item.phone_number_id ?? null,
              meta_phone_number_id: item.meta_phone_number_id ?? null,
              customer_phone_number: item.customer_phone_number ?? null,
              status: item.status,
              connected_at: item.connected_at,
              automation_paused: item.automation_paused,
              automation_paused_at: item.automation_paused_at,
              automation_pause_reason: item.automation_pause_reason,
            }))}
            onRefresh={loadWhatsAppRows}
          />
        </TabsContent>

        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.general.title')}</CardTitle>
              <CardDescription>{t('settings.general.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.autoSync')}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.general.autoSyncHint")}</p>
                </div>
                <Switch
                  checked={generalConfig.autoSyncEnabled}
                  onCheckedChange={(checked) => setGeneralConfig((prev) => ({ ...prev, autoSyncEnabled: checked }))}
                />
              </div>

              <div className="flex items-center justify-between">
                <Label>{t('settings.general.syncImages')}</Label>
                <Switch
                  checked={generalConfig.syncImages}
                  onCheckedChange={(checked) => setGeneralConfig((prev) => ({ ...prev, syncImages: checked }))}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label>{t('settings.general.syncVideos')}</Label>
                <Switch
                  checked={generalConfig.syncVideos}
                  onCheckedChange={(checked) => setGeneralConfig((prev) => ({ ...prev, syncVideos: checked }))}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label>{t('settings.general.syncAudio')}</Label>
                <Switch
                  checked={generalConfig.syncAudio}
                  onCheckedChange={(checked) => setGeneralConfig((prev) => ({ ...prev, syncAudio: checked }))}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label>{t('settings.general.syncDocuments')}</Label>
                <Switch
                  checked={generalConfig.syncDocuments}
                  onCheckedChange={(checked) => setGeneralConfig((prev) => ({ ...prev, syncDocuments: checked }))}
                />
              </div>

              <div className="pt-4">
                <Button onClick={handleSaveGeneral} disabled={isSaving}>
                  {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  {t('settings.general.saveSettings')}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('settings.general.notifications')}</CardTitle>
              <CardDescription>{t('settings.general.notificationsSubtitle')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <Label>{t('settings.general.notifyOnError')}</Label>
                <Switch
                  checked={generalConfig.notificationOnError}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, notificationOnError: checked }))
                    await supabase
                      .from('user_settings')
                      .update({ notification_on_error: checked })
                      .eq('user_id', user?.id)
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label>{t('settings.general.notifyOnSuccess')}</Label>
                <Switch
                  checked={generalConfig.notificationOnSuccess}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, notificationOnSuccess: checked }))
                    await supabase
                      .from('user_settings')
                      .update({ notification_on_success: checked })
                      .eq('user_id', user?.id)
                  }}
                />
              </div>
              <Separator />
              <PushNotificationSettings />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                {t('settings.general.aiExtraction.title')}
              </CardTitle>
              <CardDescription>{t('settings.general.aiExtraction.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(() => {
                const extractionsUsed = subscription?.extractions_used_current_month ?? 0;
                const extractionLimit =
                  subscription?.monthly_extraction_limit
                  ?? defaultExtractionLimitForPlan(subscription?.plan);

                if (!extractionLimit) {
                  return (
                    <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm space-y-3">
                      <p className="font-medium text-foreground">
                        {t("settings.general.aiExtraction.notIncludedMessage")}
                      </p>
                      <p className="text-muted-foreground">
                        {t("settings.general.aiExtraction.planRequiredDescription")}
                      </p>
                      <Button asChild size="sm" variant="default">
                        <a
                          href="https://site.swiftwapdrive.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t("settings.general.aiExtraction.upgradeCta")}
                        </a>
                      </Button>
                    </div>
                  );
                }

                const extractionLimitReached = extractionsUsed >= extractionLimit;

                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">
                        {t("settings.general.aiExtraction.usageTitle")}
                      </span>
                      <span className="font-semibold">
                        {extractionsUsed}
                        {" / "}
                        {extractionLimit}{" "}
                        {t("settings.general.aiExtraction.usageThisMonth")}
                      </span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div
                        className="bg-primary h-2 rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, (extractionsUsed / extractionLimit) * 100)}%`,
                          backgroundColor: extractionLimitReached
                            ? "hsl(var(--destructive))"
                            : undefined,
                        }}
                      />
                    </div>
                    {extractionLimitReached && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
                        <strong>{t("settings.general.aiExtraction.limitReachedTitle")}</strong>{" "}
                        {t("settings.general.aiExtraction.limitReachedDescription")}
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.aiExtraction.enable')}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">
                    {t('settings.general.aiExtraction.enableHint')}
                  </p>
                </div>
                <Switch
                  checked={generalConfig.aiExtractionEnabled}
                  disabled={!planAllowsAiExtraction(subscription?.plan)}
                  onCheckedChange={async (checked) => {
                    if (!planAllowsAiExtraction(subscription?.plan)) {
                      toast.error(t('settings.general.aiExtraction.planRequiredDescription'));
                      return;
                    }
                    setGeneralConfig((prev) => ({ ...prev, aiExtractionEnabled: checked }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ ai_extraction_enabled: checked })
                      .eq('user_id', user?.id);
                    if (error) {
                      toast.error(t('settings.toast.saveError'));
                      setGeneralConfig((prev) => ({ ...prev, aiExtractionEnabled: !checked }));
                      return;
                    }
                    toast.success(
                      checked
                        ? t('settings.general.aiExtraction.enabledToast')
                        : t('settings.general.aiExtraction.disabledToast'),
                    );
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {t('settings.general.aiExtraction.privacyNote')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('settings.general.aiExtraction.lgpdNote')}
              </p>
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.organizer.enable')}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">
                    {t('settings.general.organizer.enableHint')}
                  </p>
                </div>
                <Switch
                  checked={generalConfig.organizerEnabled}
                  disabled={!generalConfig.aiExtractionEnabled}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, organizerEnabled: checked }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ organizer_enabled: checked })
                      .eq('user_id', user?.id);
                    if (error) {
                      toast.error(t('settings.toast.saveError'));
                      setGeneralConfig((prev) => ({ ...prev, organizerEnabled: !checked }));
                      return;
                    }
                    toast.success(t(checked
                      ? 'settings.general.organizer.enabledToast'
                      : 'settings.general.organizer.disabledToast'));
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <Label>{t('settings.general.organizer.pattern')}</Label>
                <Select
                  value={generalConfig.organizerNamePattern}
                  onValueChange={async (value) => {
                    setGeneralConfig((prev) => ({ ...prev, organizerNamePattern: value }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ organizer_name_pattern: value })
                      .eq('user_id', user?.id);
                    if (error) toast.error(t('settings.toast.saveError'));
                  }}
                >
                  <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="date_type_client">{t('settings.general.organizer.patternDateTypeClient')}</SelectItem>
                    <SelectItem value="client_type_date">{t('settings.general.organizer.patternClientTypeDate')}</SelectItem>
                    <SelectItem value="type_client_date">{t('settings.general.organizer.patternTypeClientDate')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* Etapa 2: flag própria (só leitura); update imediato fora do
                  upsert geral para não quebrar o salvar antes da migration 045. */}
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.clientPages.enable')}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">
                    {t('settings.general.clientPages.enableHint')}
                  </p>
                </div>
                <Switch
                  checked={generalConfig.clientPagesEnabled}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, clientPagesEnabled: checked }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ client_pages_enabled: checked })
                      .eq('user_id', user?.id);
                    if (error) {
                      toast.error(t('settings.toast.saveError'));
                      setGeneralConfig((prev) => ({ ...prev, clientPagesEnabled: !checked }));
                      return;
                    }
                    toast.success(t(checked
                      ? 'settings.general.clientPages.enabledToast'
                      : 'settings.general.clientPages.disabledToast'));
                  }}
                />
              </div>
              {/* Etapa 3: flag própria; update imediato fora do upsert
                  geral para não quebrar o salvar antes da migration 047. */}
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.missingDocs.enable')}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">
                    {t('settings.general.missingDocs.enableHint')}
                  </p>
                </div>
                <Switch
                  checked={generalConfig.missingDocsEnabled}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, missingDocsEnabled: checked }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ missing_docs_enabled: checked })
                      .eq('user_id', user?.id);
                    if (error) {
                      toast.error(t('settings.toast.saveError'));
                      setGeneralConfig((prev) => ({ ...prev, missingDocsEnabled: !checked }));
                      return;
                    }
                    toast.success(t(checked
                      ? 'settings.general.missingDocs.enabledToast'
                      : 'settings.general.missingDocs.disabledToast'));
                  }}
                />
              </div>
              {/* Etapa 5: pacote escritório; update imediato fora do
                  upsert geral para não quebrar antes da migration 049. */}
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <div className="space-y-0.5">
                  <Label>{t('settings.general.officePackage.enable')}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">
                    {t('settings.general.officePackage.enableHint')}
                  </p>
                </div>
                <Switch
                  checked={generalConfig.officePackageEnabled}
                  onCheckedChange={async (checked) => {
                    setGeneralConfig((prev) => ({ ...prev, officePackageEnabled: checked }));
                    const { error } = await supabase
                      .from('user_settings')
                      .update({ pacote_escritorio_enabled: checked })
                      .eq('user_id', user?.id);
                    if (error) {
                      toast.error(t('settings.toast.saveError'));
                      setGeneralConfig((prev) => ({ ...prev, officePackageEnabled: !checked }));
                      return;
                    }
                    toast.success(t(checked
                      ? 'settings.general.officePackage.enabledToast'
                      : 'settings.general.officePackage.disabledToast'));
                  }}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('settings.general.monthlyUsage')}</CardTitle>
              <CardDescription>
                {t("settings.general.usageDescription", {
                  planName: subscription?.plan_name ?? t("settings.general.defaultPlanName"),
                  limit: subscription?.monthly_file_limit ?? 200,
                  overagePrice: OVERAGE_PRICE_PER_FILE_BRL.toFixed(2).replace(".", i18n.language?.startsWith("en") ? "." : ","),
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{t('settings.general.currentPlan')}</span>
                <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {subscription?.plan_name ?? t("settings.general.defaultPlanName")}
                </span>
              </div>

              {subscription?.plan === "free" && (
                <div className="rounded-lg border border-primary/20 bg-primary/[0.04] p-3 space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {t("settings.general.subscribeFreePlanDescription")}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSubscribeProfessional}
                    disabled={isSubscribing}
                  >
                    {isSubscribing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t("settings.general.subscribeFreePlan")}
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{t('settings.general.filesProcessed')}</span>
                <span className="font-semibold">
                  {subscription?.files_used_current_month ?? 0}
                  {" "}/{" "}
                  {subscription?.monthly_file_limit ?? 200} {t('settings.general.included')}
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      ((subscription?.files_used_current_month ?? 0) /
                        (subscription?.monthly_file_limit ?? 200)) *
                        100,
                    )}%`,
                    backgroundColor:
                      (subscription?.files_used_current_month ?? 0) >
                      (subscription?.monthly_file_limit ?? 200)
                        ? "hsl(var(--destructive))"
                        : undefined,
                  }}
                />
              </div>

              {(subscription?.files_used_current_month ?? 0) >
                (subscription?.monthly_file_limit ?? 200) && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
                  <strong>{t("settings.general.overageActive")}</strong>{" "}
                  {t("settings.general.overageExtra", {
                    count:
                      (subscription?.files_used_current_month ?? 0) -
                      (subscription?.monthly_file_limit ?? 200),
                    amount: (() => {
                      const value =
                        ((subscription?.files_used_current_month ?? 0) -
                          (subscription?.monthly_file_limit ?? 200)) *
                        OVERAGE_PRICE_PER_FILE_BRL;
                      const formatted = value.toFixed(2);
                      return i18n.language?.startsWith("en") ? formatted : formatted.replace(".", ",");
                    })(),
                  })}
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                {t('settings.general.counterReset')}
              </p>

              {/* Etapa 4: gerenciar/cancelar sozinho no portal Stripe */}
              <div className="border-t pt-4 space-y-2">
                {subscription?.stripe_customer_id ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleOpenBillingPortal}
                    disabled={isOpeningPortal}
                  >
                    {isOpeningPortal && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t("settings.general.billingPortalButton")}
                  </Button>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {t("settings.general.billingPortalHint")}
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}
