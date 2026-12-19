import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { enUS } from "date-fns/locale/en-US";
import { toast } from "sonner";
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
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { ClientGroup } from "@/lib/clientPages";
import { normalizePhoneKey } from "@/lib/clientPages";
import {
  daysUntilDue,
  effectiveChargeStatus,
  formatCentsBRL,
  isSafePaymentLink,
  parseAmountToCents,
  sortCharges,
  summarizeCharges,
  type ClientCharge,
} from "@/lib/billing";
import { formatDisplayPhone, normalizeWaId } from "@/lib/phone";
import { AlertTriangle, Check, Link2, Loader2, Plus, Wallet, XCircle } from "@/lib/icons";

/**
 * Etapa 5 — pacote escritório: cobranças de honorário por cliente.
 * Só aparece com pacote_escritorio_enabled ligada. Decisão
 * 2026-12-19: Stripe fica só na assinatura do Swiftwapdrive;
 * honorário segue Pix manual com a chave do próprio escritório
 * (custo zero, cai na hora, nome certo no app do pagador) e baixa
 * manual. O botão "Gerar link Stripe" fica atrás da flag
 * VITE_STRIPE_HONORARIOS_ENABLED (desligada por padrão, código
 * preservado) até existir demanda provada de baixa automática.
 * Nada é enviado ao cliente final; o aviso de vencimento vai ao
 * profissional por push.
 */

const STRIPE_HONORARIOS_ENABLED =
  import.meta.env.VITE_STRIPE_HONORARIOS_ENABLED === "true";

interface BillingPanelProps {
  groups: ClientGroup[];
  /** Na página do cliente: mostra/cria só para este telefone. */
  filterPhone?: string | null;
}

function samePhone(a: string | null | undefined, b: string): boolean {
  const left = normalizePhoneKey(a);
  const right = normalizePhoneKey(b);
  if (!left || !right) return false;
  return left === right || left.endsWith(right) || right.endsWith(left);
}

const STATUS_BADGE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  overdue: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  cancelled: "bg-muted text-muted-foreground",
};

export function BillingPanel({ groups, filterPhone }: BillingPanelProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const locale = i18n.language?.startsWith("en") ? "en-US" : "pt-BR";
  const dateLocale = i18n.language?.startsWith("en") ? enUS : ptBR;

  const [charges, setCharges] = useState<ClientCharge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [formClientKey, setFormClientKey] = useState<string>(
    filterPhone ? normalizePhoneKey(filterPhone) : "manual",
  );
  const [formPhone, setFormPhone] = useState(filterPhone ? normalizeWaId(filterPhone) : "");
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formDueDate, setFormDueDate] = useState("");
  const [formPix, setFormPix] = useState("");
  const [formLink, setFormLink] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("client_charges")
        .select(
          "id, contact_phone_normalized, client_name, description, amount_cents, due_date, status, pix_copy_paste, payment_link, paid_source, paid_at, created_at, stripe_checkout_session_id",
        )
        .eq("user_id", user.id)
        .order("due_date", { ascending: true })
        .limit(500);
      if (error) throw error;
      setCharges((data as ClientCharge[]) ?? []);
    } catch {
      toast.error(t("clients.billing.loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [user, t]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(
    () => sortCharges(
      filterPhone
        ? charges.filter((c) => samePhone(c.contact_phone_normalized, filterPhone))
        : charges,
    ),
    [charges, filterPhone],
  );
  const summary = useMemo(() => summarizeCharges(visible), [visible]);

  const selectableGroups = groups.filter((g) => g.phone);

  const handleCreate = async () => {
    if (!user) return;
    const group = selectableGroups.find((g) => g.key === formClientKey);
    const phone = group?.phone ? normalizeWaId(group.phone) : normalizeWaId(formPhone);
    const name = (group?.displayName || formName).trim();
    const amountCents = parseAmountToCents(formAmount);
    if (phone.length < 8 || phone.length > 15) {
      toast.error(t("clients.billing.invalidPhone"));
      return;
    }
    if (!name || !formDescription.trim()) {
      toast.error(t("clients.billing.missingFields"));
      return;
    }
    if (amountCents === null) {
      toast.error(t("clients.billing.invalidAmount"));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formDueDate)) {
      toast.error(t("clients.billing.invalidDueDate"));
      return;
    }
    const link = formLink.trim();
    if (link && !isSafePaymentLink(link)) {
      toast.error(t("clients.billing.invalidLink"));
      return;
    }
    setIsSaving(true);
    try {
      const { error } = await supabase.from("client_charges").insert({
        user_id: user.id,
        contact_phone_normalized: phone,
        client_name: name,
        description: formDescription.trim(),
        amount_cents: amountCents,
        due_date: formDueDate,
        pix_copy_paste: formPix.trim() || null,
        payment_link: link || null,
      });
      if (error) throw error;
      toast.success(t("clients.billing.created"));
      setShowForm(false);
      setFormDescription("");
      setFormAmount("");
      setFormDueDate("");
      setFormPix("");
      setFormLink("");
      await load();
    } catch {
      toast.error(t("clients.billing.saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  const updateCharge = async (
    charge: ClientCharge,
    patch: Record<string, unknown>,
    successKey: string,
  ) => {
    const { error } = await supabase
      .from("client_charges")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", charge.id)
      .eq("user_id", user?.id);
    if (error) {
      toast.error(t("clients.billing.saveError"));
      return;
    }
    toast.success(t(successKey));
    await load();
  };

  const copyText = async (text: string, successKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t(successKey));
    } catch {
      toast.error(t("clients.billing.copyError"));
    }
  };

  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const generateStripeLink = async (charge: ClientCharge) => {
    setGeneratingId(charge.id);
    try {
      const { data, error } = await supabase.functions.invoke("create-client-charge-link", {
        body: { chargeId: charge.id },
      });
      const payload = (data ?? {}) as { url?: string; error?: string; code?: string };
      if (error || !payload.url) {
        if (payload.code === "stripe_connect_not_configured") {
          toast.error(t("clients.billing.stripeNotConfigured"));
        } else {
          toast.error(t("clients.billing.stripeLinkError"));
        }
        return;
      }
      toast.success(t("clients.billing.stripeLinkCreated"));
      await load();
    } catch {
      toast.error(t("clients.billing.stripeLinkError"));
    } finally {
      setGeneratingId(null);
    }
  };

  const dueLabel = (charge: ClientCharge): string => {
    const days = daysUntilDue(charge.due_date);
    const date = format(new Date(`${charge.due_date}T12:00:00`), "dd/MM/yyyy", { locale: dateLocale });
    if (effectiveChargeStatus(charge) === "overdue") {
      return t("clients.billing.overdueSince", { date, count: Math.abs(days) });
    }
    if (charge.status === "pending") {
      if (days === 0) return t("clients.billing.dueToday", { date });
      return t("clients.billing.dueIn", { date, count: days });
    }
    return date;
  };

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wallet className="h-5 w-5 text-primary" />
              {t("clients.billing.title")}
            </CardTitle>
            <CardDescription>{t("clients.billing.subtitle")}</CardDescription>
          </div>
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            <Plus className="mr-1 h-4 w-4" />
            {t("clients.billing.newCharge")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          {t("clients.billing.manualHint")}
        </p>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{t("clients.billing.summaryOpen")}</p>
            <p className="font-semibold">{formatCentsBRL(summary.openCents, locale)}</p>
            <p className="text-xs text-muted-foreground">
              {t("clients.billing.chargeCount", { count: summary.openCount })}
            </p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{t("clients.billing.summaryOverdue")}</p>
            <p className={`font-semibold ${summary.overdueCount > 0 ? "text-red-600 dark:text-red-400" : ""}`}>
              {formatCentsBRL(summary.overdueCents, locale)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("clients.billing.chargeCount", { count: summary.overdueCount })}
            </p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{t("clients.billing.summaryDueSoon")}</p>
            <p className="font-semibold">{formatCentsBRL(summary.dueSoonCents, locale)}</p>
            <p className="text-xs text-muted-foreground">
              {t("clients.billing.chargeCount", { count: summary.dueSoonCount })}
            </p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{t("clients.billing.summaryPaidMonth")}</p>
            <p className="font-semibold text-emerald-600 dark:text-emerald-400">
              {formatCentsBRL(summary.paidThisMonthCents, locale)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("clients.billing.chargeCount", { count: summary.paidThisMonthCount })}
            </p>
          </div>
        </div>

        {showForm && (
          <div className="space-y-3 rounded-lg border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{t("clients.billing.client")}</Label>
                <Select value={formClientKey} onValueChange={setFormClientKey}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectableGroups.map((group) => (
                      <SelectItem key={group.key} value={group.key}>
                        {group.displayName || formatDisplayPhone(group.phone ?? "")}
                      </SelectItem>
                    ))}
                    <SelectItem value="manual">{t("clients.billing.manualClient")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {formClientKey === "manual" && (
                <>
                  <div className="space-y-1">
                    <Label>{t("clients.billing.phone")}</Label>
                    <Input value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="5521999990001" />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("clients.billing.clientName")}</Label>
                    <Input value={formName} onChange={(e) => setFormName(e.target.value)} />
                  </div>
                </>
              )}
              <div className="space-y-1">
                <Label>{t("clients.billing.description")}</Label>
                <Input
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder={t("clients.billing.descriptionPlaceholder")}
                />
              </div>
              <div className="space-y-1">
                <Label>{t("clients.billing.amount")}</Label>
                <Input value={formAmount} onChange={(e) => setFormAmount(e.target.value)} placeholder="1.500,00" inputMode="decimal" />
              </div>
              <div className="space-y-1">
                <Label>{t("clients.billing.dueDate")}</Label>
                <Input type="date" value={formDueDate} onChange={(e) => setFormDueDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>{t("clients.billing.pixCopyPaste")}</Label>
                <Input value={formPix} onChange={(e) => setFormPix(e.target.value)} placeholder={t("clients.billing.optional")} />
              </div>
              <div className="space-y-1">
                <Label>{t("clients.billing.paymentLink")}</Label>
                <Input value={formLink} onChange={(e) => setFormLink(e.target.value)} placeholder="https://…" />
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void handleCreate()} disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("clients.billing.saveCharge")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
                {t("clients.billing.cancel")}
              </Button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("common.loading")}
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
            {t("clients.billing.empty")}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {visible.map((charge) => {
              const status = effectiveChargeStatus(charge);
              return (
                <li key={charge.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {charge.client_name}
                        <span className="ml-2 font-normal text-muted-foreground">{charge.description}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDisplayPhone(charge.contact_phone_normalized)} · {dueLabel(charge)}
                        {charge.status === "paid" && charge.paid_at
                          ? ` · ${t("clients.billing.paidAt", { date: format(new Date(charge.paid_at), "dd/MM/yyyy", { locale: dateLocale }) })}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{formatCentsBRL(charge.amount_cents, locale)}</span>
                      <Badge className={STATUS_BADGE[status]} variant="secondary">
                        {status === "overdue" && <AlertTriangle className="mr-1 h-3 w-3" />}
                        {t(`clients.billing.status.${status}`)}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {charge.pix_copy_paste && (
                      <Button size="sm" variant="outline" onClick={() => void copyText(charge.pix_copy_paste!, "clients.billing.pixCopied")}>
                        <Wallet className="mr-1 h-3 w-3" />
                        {t("clients.billing.copyPix")}
                      </Button>
                    )}
                    {charge.payment_link && isSafePaymentLink(charge.payment_link) && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => void copyText(charge.payment_link!, "clients.billing.linkCopied")}>
                          <Link2 className="mr-1 h-3 w-3" />
                          {t("clients.billing.copyLink")}
                        </Button>
                        <Button size="sm" variant="ghost" asChild>
                          <a href={charge.payment_link} target="_blank" rel="noreferrer">
                            {t("clients.billing.openLink")}
                          </a>
                        </Button>
                      </>
                    )}
                    {charge.status === "pending" && (
                      <>
                        {STRIPE_HONORARIOS_ENABLED && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={generatingId === charge.id}
                            onClick={() => void generateStripeLink(charge)}
                          >
                            {generatingId === charge.id && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                            {t(charge.stripe_checkout_session_id
                              ? "clients.billing.regenerateStripeLink"
                              : "clients.billing.generateStripeLink")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() => void updateCharge(charge, {
                            status: "paid",
                            paid_at: new Date().toISOString(),
                            paid_source: "manual",
                          }, "clients.billing.markedPaid")}
                        >
                          <Check className="mr-1 h-3 w-3" />
                          {t("clients.billing.markPaid")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void updateCharge(charge, { status: "cancelled" }, "clients.billing.markedCancelled")}
                        >
                          <XCircle className="mr-1 h-3 w-3" />
                          {t("clients.billing.cancelCharge")}
                        </Button>
                      </>
                    )}
                    {charge.status !== "pending" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void updateCharge(charge, {
                          status: "pending",
                          paid_at: null,
                          paid_source: null,
                        }, "clients.billing.reopened")}
                      >
                        {t("clients.billing.reopen")}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
