import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { enUS } from "date-fns/locale/en-US";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DocumentCategoryChip } from "@/components/files/DocumentCategoryChip";
import { FileExtractionRow } from "@/components/files/FileExtractionRow";
import { MissingDocsPanel } from "@/components/clients/MissingDocsPanel";
import { BillingPanel } from "@/components/clients/BillingPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  buildWeeklySummary,
  groupDocumentsByCategory,
  groupDocumentsByClient,
  matchesDocumentSearch,
  type ClientDocument,
  type NamedContact,
} from "@/lib/clientPages";
import { formatDisplayPhone } from "@/lib/phone";
import { ArrowLeft, ChevronRight, Loader2, Search, Users } from "@/lib/icons";

/**
 * Etapa 2 — página do cliente + resumo semanal, atrás da flag
 * `client_pages_enabled` (default OFF, migration 045). Sem a flag, a
 * página só explica como ligar; o resto do app fica idêntico.
 *
 * Resumo no WhatsApp ficou de fora de propósito: mensagem iniciada pela
 * empresa exige template aprovado da Meta e conversa paga; o painel
 * resolve sem custo. Revisitar se a usuária piloto pedir.
 */

type ExtractionJoin = {
  extracted_fields: unknown;
  confidence_score: number | null;
} | {
  extracted_fields: unknown;
  confidence_score: number | null;
}[] | null;

function normalizeExtractionJoin(join: ExtractionJoin) {
  if (!join) return { extracted_fields: null, confidence_score: null };
  if (Array.isArray(join)) return join[0] ?? { extracted_fields: null, confidence_score: null };
  return join;
}

const BASE_COLUMNS =
  "id, file_name, file_type, sender_name, sender_phone, received_at, processed_at, " +
  "google_drive_url, document_category, extraction_status, " +
  "media_extractions ( extracted_fields, confidence_score )";

export default function Clients() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { clientKey } = useParams<{ clientKey?: string }>();
  const locale = i18n.language?.startsWith("en") ? "en-US" : "pt-BR";
  const dateLocale = i18n.language?.startsWith("en") ? enUS : ptBR;

  const [isLoading, setIsLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [missingDocsEnabled, setMissingDocsEnabled] = useState(false);
  const [officePackageEnabled, setOfficePackageEnabled] = useState(false);
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [contacts, setContacts] = useState<NamedContact[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      // missing_docs_enabled vem da migration 047; sem ela, degrada p/ desligado.
      let settings: Record<string, unknown> | null = null;
      const withMissingDocs = await supabase
        .from("user_settings")
        .select("client_pages_enabled, missing_docs_enabled, pacote_escritorio_enabled")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!withMissingDocs.error) {
        settings = withMissingDocs.data as Record<string, unknown> | null;
      } else {
        const midFallback = await supabase
          .from("user_settings")
          .select("client_pages_enabled, missing_docs_enabled")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!midFallback.error) {
          settings = midFallback.data as Record<string, unknown> | null;
        } else {
          const fallback = await supabase
            .from("user_settings")
            .select("client_pages_enabled")
            .eq("user_id", user.id)
            .maybeSingle();
          settings = fallback.data as Record<string, unknown> | null;
        }
      }
      const flagOn = Boolean(settings?.client_pages_enabled);
      setEnabled(flagOn);
      setMissingDocsEnabled(Boolean(settings?.missing_docs_enabled));
      setOfficePackageEnabled(Boolean(settings?.pacote_escritorio_enabled));
      if (!flagOn) return;

      // Contatos nomeados (migration 044); sem ela, degrada p/ telefone/remetente.
      const { data: contactRows } = await supabase
        .from("contacts")
        .select("sender_phone_normalized, display_name")
        .eq("user_id", user.id);
      setContacts((contactRows as NamedContact[]) ?? []);

      // organizer_status vem da 044; se ainda não aplicada, busca sem a coluna.
      let rows: Record<string, unknown>[] | null = null;
      const withOrganizer = await supabase
        .from("media_files")
        .select(`${BASE_COLUMNS}, organizer_status`)
        .eq("user_id", user.id)
        .eq("status", "completed")
        .order("received_at", { ascending: false })
        .limit(500);
      if (!withOrganizer.error) {
        rows = withOrganizer.data as unknown as Record<string, unknown>[];
      } else {
        const fallback = await supabase
          .from("media_files")
          .select(BASE_COLUMNS)
          .eq("user_id", user.id)
          .eq("status", "completed")
          .order("received_at", { ascending: false })
          .limit(500);
        rows = (fallback.data as unknown as Record<string, unknown>[]) ?? [];
      }

      setDocuments((rows ?? []).map((row) => {
        const extraction = normalizeExtractionJoin(row.media_extractions as ExtractionJoin);
        return {
          id: row.id as string,
          file_name: row.file_name as string | null,
          file_type: row.file_type as string,
          sender_name: row.sender_name as string | null,
          sender_phone: row.sender_phone as string | null,
          received_at: row.received_at as string | null,
          processed_at: row.processed_at as string | null,
          google_drive_url: row.google_drive_url as string | null,
          document_category: row.document_category as string | null,
          extraction_status: row.extraction_status as string | null,
          organizer_status: (row.organizer_status as string | null) ?? null,
          confidence_score: extraction.confidence_score,
          extracted_fields: extraction.extracted_fields,
        };
      }));
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const groups = useMemo(
    () => groupDocumentsByClient(documents, contacts),
    [documents, contacts],
  );
  const summary = useMemo(
    () => buildWeeklySummary(documents, contacts),
    [documents, contacts],
  );
  const selected = clientKey
    ? groups.find((g) => g.key === decodeURIComponent(clientKey))
    : undefined;

  const formatDate = (value: string | null) =>
    value ? format(new Date(value), "dd/MM/yyyy HH:mm", { locale: dateLocale }) : "—";
  const displayNameOf = (name: string, phone: string | null) =>
    name || (phone ? formatDisplayPhone(phone) : t("clients.unknownSender"));

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center gap-2 p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-muted-foreground">{t("common.loading")}</span>
        </div>
      </AppLayout>
    );
  }

  if (!enabled) {
    return (
      <AppLayout>
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <CardTitle>{t("clients.title")}</CardTitle>
            <CardDescription>{t("clients.disabledHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link to="/settings">{t("nav.settings")}</Link>
            </Button>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  // ---- Página do cliente (detalhe) ----
  if (clientKey) {
    if (!selected) {
      return (
        <AppLayout>
          <Button asChild variant="ghost" size="sm" className="mb-4">
            <Link to="/clients"><ArrowLeft className="mr-2 h-4 w-4" />{t("clients.back")}</Link>
          </Button>
          <p className="text-sm text-muted-foreground">{t("clients.notFound")}</p>
        </AppLayout>
      );
    }
    const name = displayNameOf(selected.displayName, selected.phone);
    const visibleDocs = searchQuery.trim()
      ? selected.documents.filter((doc) =>
          matchesDocumentSearch(doc, searchQuery.trim(), name))
      : selected.documents;
    const byCategory = groupDocumentsByCategory(visibleDocs);

    return (
      <AppLayout>
        <div className="min-w-0 overflow-x-clip">
          <Button asChild variant="ghost" size="sm" className="mb-4">
            <Link to="/clients"><ArrowLeft className="mr-2 h-4 w-4" />{t("clients.back")}</Link>
          </Button>
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{name}</h1>
            <p className="text-sm text-muted-foreground">
              {selected.phone ? `${formatDisplayPhone(selected.phone)} · ` : ""}
              {t("clients.documentCount", { count: selected.totalDocuments })}
              {selected.pendingReviewCount > 0
                ? ` · ${t("clients.pendingReview", { count: selected.pendingReviewCount })}`
                : ""}
            </p>
          </div>

          {missingDocsEnabled && (
            <MissingDocsPanel
              documents={documents}
              groups={groups}
              filterPhone={selected.phone}
            />
          )}

          {officePackageEnabled && (
            <BillingPanel groups={groups} filterPhone={selected.phone} />
          )}

          <div className="relative mb-6 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("clients.searchPlaceholder")}
              className="pl-9"
            />
          </div>

          {byCategory.length === 0 ? (
            <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              {t("clients.emptySearch")}
            </p>
          ) : (
            <div className="space-y-6">
              {byCategory.map(({ category, documents: docs }) => (
                <section key={category ?? "uncategorized"}>
                  <div className="mb-2 flex items-center gap-2">
                    {category
                      ? <DocumentCategoryChip category={category} />
                      : <span className="text-sm font-medium">{t("clients.uncategorized")}</span>}
                    <span className="text-xs text-muted-foreground">
                      {t("clients.documentCount", { count: docs.length })}
                    </span>
                  </div>
                  <div className="divide-y overflow-hidden rounded-lg border">
                    {docs.map((doc) => (
                      <FileExtractionRow
                        key={doc.id}
                        file={doc}
                        formattedDate={formatDate(doc.received_at ?? doc.processed_at)}
                        locale={locale}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </AppLayout>
    );
  }

  // ---- Lista de clientes + resumo semanal ----
  const visibleGroups = searchQuery.trim()
    ? groups.filter((group) =>
        matchesDocumentSearch(
          { sender_name: group.displayName, sender_phone: group.phone },
          searchQuery.trim(),
        ) || group.documents.some((doc) =>
          matchesDocumentSearch(doc, searchQuery.trim(), group.displayName)))
    : groups;

  return (
    <AppLayout>
      <div className="min-w-0 overflow-x-clip">
        <div className="mb-6">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl">
            <Users className="h-6 w-6 text-primary" />
            {t("clients.title")}
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">{t("clients.subtitle")}</p>
        </div>

        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{t("clients.weeklySummary.title")}</CardTitle>
            <CardDescription>
              {t("clients.weeklySummary.period", {
                from: format(new Date(summary.windowStart), "dd/MM", { locale: dateLocale }),
                to: format(new Date(summary.windowEnd), "dd/MM", { locale: dateLocale }),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">
              {t("clients.weeklySummary.total", { count: summary.totalDocuments })}
              {summary.pendingReviewCount > 0
                ? ` · ${t("clients.pendingReview", { count: summary.pendingReviewCount })}`
                : ` · ${t("clients.weeklySummary.noPending")}`}
            </p>
            {summary.byClient.length > 0 && (
              <ul className="space-y-1 text-sm text-muted-foreground">
                {summary.byClient.slice(0, 5).map((client) => (
                  <li key={client.key}>
                    <Link
                      to={`/clients/${encodeURIComponent(client.key)}`}
                      className="text-primary hover:underline"
                    >
                      {displayNameOf(client.displayName, null)}
                    </Link>
                    {`: ${t("clients.documentCount", { count: client.count })}`}
                  </li>
                ))}
              </ul>
            )}
            {Object.keys(summary.categoryCounts).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {Object.entries(summary.categoryCounts).map(([category, count]) => (
                  <span key={category} className="inline-flex items-center gap-1 text-xs">
                    <DocumentCategoryChip category={category} />
                    <span className="text-muted-foreground">{count}</span>
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {missingDocsEnabled && (
          <MissingDocsPanel documents={documents} groups={groups} />
        )}

        {officePackageEnabled && <BillingPanel groups={groups} />}

        <div className="relative mb-4 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("clients.searchPlaceholder")}
            className="pl-9"
          />
        </div>

        {visibleGroups.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            {documents.length === 0 ? t("clients.empty") : t("clients.emptySearch")}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleGroups.map((group) => (
              <Link key={group.key} to={`/clients/${encodeURIComponent(group.key)}`}>
                <Card className="h-full transition-all hover:border-primary/50 hover:shadow-md">
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-medium">
                        {displayNameOf(group.displayName, group.phone)}
                      </p>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {t("clients.documentCount", { count: group.totalDocuments })}
                      {group.lastDocumentAt
                        ? ` · ${t("clients.lastDocument", { date: formatDate(group.lastDocumentAt) })}`
                        : ""}
                    </p>
                    {group.pendingReviewCount > 0 && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t("clients.pendingReview", { count: group.pendingReviewCount })}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {Object.keys(group.categoryCounts).map((category) => (
                        <DocumentCategoryChip key={category} category={category} />
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
