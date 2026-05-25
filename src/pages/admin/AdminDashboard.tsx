import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/ui/MetricCard";
import { AdminSection } from "@/components/admin/AdminSection";
import { BlockedAccess } from "@/components/admin/BlockedAccess";
import { EmptyState } from "@/components/admin/EmptyState";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  fetchRoleCounts,
  fetchIntegrationOverview,
  fetchLogStats,
  fetchRecentLogs,
  type SyncLogRow,
} from "@/services/admin/adminQueries";
import {
  Activity,
  AlertCircle,
  FaGoogleDrive,
  FaWhatsapp,
  Link as LinkIcon,
  Loader2,
  ScrollText,
  Shield,
  Users,
} from "@/lib/icons";
import { format } from "date-fns";
import { getDateFnsLocale } from "@/i18n/dateLocale";
/**
 * Dashboard Admin — visão geral do sistema (somente leitura).
 * Usa AppLayout global. Dados via user_roles e sync_logs (RLS permitido para admin).
 */
export default function AdminDashboard() {
  const { t } = useTranslation();
  const { data: roleCounts, isLoading: loadingRoles } = useQuery({
    queryKey: ["admin-role-counts"],
    queryFn: fetchRoleCounts,
  });

  const { data: logStats, isLoading: loadingStats } = useQuery({
    queryKey: ["admin-log-stats-24h"],
    queryFn: () => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      return fetchLogStats(since);
    },
  });

  const { data: recentLogs, isLoading: loadingLogs } = useQuery({
    queryKey: ["admin-recent-logs"],
    queryFn: () => fetchRecentLogs(10),
  });

  const { data: integrationOverview, isLoading: loadingIntegration } = useQuery({
    queryKey: ["admin-integration-overview"],
    queryFn: fetchIntegrationOverview,
  });

  const loading = loadingRoles || loadingStats || loadingLogs || loadingIntegration;

  const adminCount = roleCounts?.find((r) => r.role === "admin")?.count ?? 0;
  const userCount = roleCounts?.find((r) => r.role === "user")?.count ?? 0;
  const totalUsers = roleCounts?.reduce((sum, r) => sum + r.count, 0) ?? 0;

  const statusBadge = (status: string) => {
    const variant =
      status === "failed"
        ? "destructive"
        : status === "completed"
        ? "default"
        : "secondary";
    return <Badge variant={variant}>{status}</Badge>;
  };

  return (
    <AppLayout>
      {/* Page Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
            <Shield className="h-4 w-4 text-primary-foreground" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("admin.dashboard.title")}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t("admin.dashboard.subtitle")}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-muted-foreground">{t("notifications.loading")}</span>
        </div>
      ) : (
        <div className="space-y-8 min-w-0 overflow-x-hidden">
          {/* Métricas de Usuários */}
          <AdminSection title={t("admin.dashboard.usersByRole")} description={t("admin.dashboard.usersByRoleDesc")}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <MetricCard
                title={t("admin.dashboard.totalUsers")}
                value={totalUsers}
                subtitle={t("admin.dashboard.totalUsersSub")}
                icon={Users}
              />
              <MetricCard
                title={t("admin.dashboard.admins")}
                value={adminCount}
                subtitle={t("admin.dashboard.adminsSub")}
                icon={Shield}
              />
              <MetricCard
                title={t("admin.dashboard.regularUsers")}
                value={userCount}
                subtitle={t("admin.dashboard.regularUsersSub")}
                icon={Users}
              />
            </div>
          </AdminSection>

          {/* Métricas de Sync Logs */}
          <AdminSection title={t("admin.dashboard.sync24h")} description={t("admin.dashboard.sync24hDesc")}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                title={t("admin.dashboard.totalExecutions")}
                value={logStats?.total ?? 0}
                subtitle={t("admin.dashboard.sync24hDesc")}
                icon={Activity}
              />
              <MetricCard
                title={t("admin.dashboard.success")}
                value={logStats?.completed ?? 0}
                subtitle="status = completed"
                icon={Activity}
              />
              <MetricCard
                title={t("admin.dashboard.errors")}
                value={logStats?.failed ?? 0}
                subtitle="status = failed"
                icon={AlertCircle}
                className={logStats?.failed ? "border-destructive/50" : ""}
              />
              <MetricCard
                title={t("admin.dashboard.pendingProcessing")}
                value={(logStats?.pending ?? 0) + (logStats?.processing ?? 0)}
                subtitle="pending + processing"
                icon={Activity}
              />
            </div>
          </AdminSection>

          <AdminSection title={t("admin.dashboard.integrations")} description={t("admin.dashboard.integrationsDesc")}>
            {integrationOverview ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  title={t("connections.whatsappConnected")}
                  value={integrationOverview.whatsapp.connected}
                  subtitle={`${integrationOverview.whatsapp.connected} / ${integrationOverview.whatsapp.total}`}
                  icon={FaWhatsapp}
                />
                <MetricCard
                  title={t("connections.drivesConnected")}
                  value={integrationOverview.google.connected}
                  subtitle={`${integrationOverview.google.connected} / ${integrationOverview.google.total}`}
                  icon={FaGoogleDrive}
                />
                <MetricCard
                  title={t("connections.activeRouting")}
                  value={integrationOverview.routingRules.total}
                  subtitle={`${integrationOverview.routingRules.active} / ${integrationOverview.routingRules.total}`}
                  icon={LinkIcon}
                />
                <MetricCard
                  title={t("admin.dashboard.errors")}
                  value={integrationOverview.whatsapp.error + integrationOverview.google.error}
                  subtitle="whatsapp + google"
                  icon={AlertCircle}
                  className={
                    integrationOverview.whatsapp.error + integrationOverview.google.error > 0
                      ? "border-destructive/50"
                      : ""
                  }
                />
              </div>
            ) : (
              <BlockedAccess
                title={t("admin.dashboard.noIntegrationData")}
                description={t("settings.toast.loadError")}
                variant="info"
              />
            )}
          </AdminSection>

          {/* Logs Recentes */}
          <AdminSection title={t("admin.dashboard.recentLogs")} description={t("admin.dashboard.recentLogsDesc")}>
            <Card>
              <CardContent className="p-0">
                {recentLogs && recentLogs.length > 0 ? (
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <Table className="w-full min-w-[760px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("admin.dashboard.colDate")}</TableHead>
                          <TableHead>user_id</TableHead>
                          <TableHead>action</TableHead>
                          <TableHead>{t("admin.dashboard.colStatus")}</TableHead>
                          <TableHead className="max-w-[200px]">{t("admin.logs.message")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recentLogs.map((log: SyncLogRow) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-muted-foreground whitespace-nowrap">
                              {format(new Date(log.created_at), "dd/MM/yy HH:mm", {
                                locale: getDateFnsLocale(),
                              })}
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {log.user_id.slice(0, 8)}…
                            </TableCell>
                            <TableCell>{log.action}</TableCell>
                            <TableCell>{statusBadge(log.status)}</TableCell>
                            <TableCell className="max-w-[200px] truncate text-muted-foreground">
                              {log.message ?? "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <EmptyState
                    icon={ScrollText}
                    title={t("admin.dashboard.noRecentLogs")}
                    description={t("admin.logs.empty")}
                  />
                )}
              </CardContent>
            </Card>
          </AdminSection>
        </div>
      )}
    </AppLayout>
  );
}
