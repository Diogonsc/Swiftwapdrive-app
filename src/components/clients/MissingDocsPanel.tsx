import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { enUS } from "date-fns/locale/en-US";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { ClientDocument, ClientGroup } from "@/lib/clientPages";
import { normalizePhoneKey } from "@/lib/clientPages";
import {
  BUILTIN_CHECKLIST_TEMPLATES,
  evaluateChecklist,
  itemsFromCategories,
  parseChecklistItems,
  pendingDays,
  requiredCategoriesFromItems,
  whatsappWindow,
  type ChecklistItem,
} from "@/lib/missingDocs";
import { formatDisplayPhone, normalizeWaId } from "@/lib/phone";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "@/lib/icons";
import { ChecklistItemEditor } from "./ChecklistItemEditor";
import { ReminderConfirmDialog } from "./ReminderConfirmDialog";

/**
 * Etapa 3 — painel de pendências integrado à página Clientes.
 * Só aparece com missing_docs_enabled ligada. Item fecha sozinho
 * quando documento classificado corresponde (categoria/palavra-chave)
 * ou por marcação manual. Cobrança ao cliente só pelo diálogo de
 * aprovação; lembrete automático é opt-in por checklist.
 */

interface ChecklistRow {
  id: string;
  sender_phone_normalized: string;
  sender_display_name: string | null;
  case_label: string;
  required_categories: string[];
  whatsapp_reminder_enabled: boolean;
  last_reminder_at: string | null;
  template_key: string | null;
  items: unknown;
  completed_at: string | null;
  created_at: string;
}

interface TemplateRow {
  id: string;
  name: string;
  items: unknown;
}

interface MissingDocsPanelProps {
  documents: ClientDocument[];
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

export function MissingDocsPanel({ documents, groups, filterPhone }: MissingDocsPanelProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const dateLocale = i18n.language?.startsWith("en") ? enUS : ptBR;

  const [checklists, setChecklists] = useState<ChecklistRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [activity, setActivity] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [reminderTarget, setReminderTarget] = useState<ChecklistRow | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingItems, setEditingItems] = useState<ChecklistItem[]>([]);
  const [editingCaseLabel, setEditingCaseLabel] = useState("");
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const [editingTemplateItems, setEditingTemplateItems] = useState<ChecklistItem[]>([]);
  const syncedCompletedRef = useRef<Set<string>>(new Set());

  // Formulário de novo checklist
  const [formClientKey, setFormClientKey] = useState<string>(
    filterPhone ? normalizePhoneKey(filterPhone) : "manual",
  );
  const [formPhone, setFormPhone] = useState(filterPhone ? normalizeWaId(filterPhone) : "");
  const [formName, setFormName] = useState("");
  const [formCaseLabel, setFormCaseLabel] = useState("");
  const [formTemplateKey, setFormTemplateKey] = useState<string>("case_opening");
  const [formItems, setFormItems] = useState<ChecklistItem[]>([]);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  const builtinItems = useCallback((templateKey: string): ChecklistItem[] => {
    const template = BUILTIN_CHECKLIST_TEMPLATES.find((entry) => entry.key === templateKey);
    if (!template) return [];
    return template.items.map((item) => ({
      key: item.key,
      label: t(`clients.missingDocs.items.${item.labelKey}`),
      categories: [...item.categories],
      matchMode: item.matchMode,
      keywords: [...item.keywords],
    }));
  }, [t]);

  useEffect(() => {
    if (formItems.length === 0) setFormItems(builtinItems("case_opening"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const [checklistResult, templateResult, activityResult] = await Promise.all([
        supabase
          .from("contact_document_checklists")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("checklist_templates")
          .select("id, name, items")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("whatsapp_contact_activity")
          .select("sender_phone_normalized, last_inbound_at")
          .eq("user_id", user.id),
      ]);
      if (checklistResult.error) throw checklistResult.error;
      setChecklists((checklistResult.data as ChecklistRow[]) ?? []);
      setTemplates((templateResult.data as TemplateRow[]) ?? []);
      const activityMap: Record<string, string> = {};
      for (const row of activityResult.data ?? []) {
        activityMap[row.sender_phone_normalized as string] = row.last_inbound_at as string;
      }
      setActivity(activityMap);
    } catch (err) {
      console.error(err);
      toast.error(t("clients.missingDocs.loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [user, t]);

  useEffect(() => { void load(); }, [load]);

  const itemsOf = useCallback((row: ChecklistRow): ChecklistItem[] => {
    const items = parseChecklistItems(row.items);
    if (items.length === 0) {
      return itemsFromCategories(row.required_categories ?? []).map((item) => ({
        ...item,
        label: t(`files.documentCategories.${item.key}`),
      }));
    }
    return items;
  }, [t]);

  const evaluated = useMemo(() => {
    const visible = filterPhone
      ? checklists.filter((row) => samePhone(row.sender_phone_normalized, filterPhone))
      : checklists;
    return visible.map((row) => {
      const clientDocs = documents.filter((doc) =>
        samePhone(doc.sender_phone, row.sender_phone_normalized));
      const evaluation = evaluateChecklist(itemsOf(row), clientDocs);
      const lastDocAt = clientDocs
        .map((doc) => doc.received_at ?? doc.processed_at)
        .filter(Boolean)
        .sort()
        .at(-1) as string | undefined;
      const lastInbound = [activity[row.sender_phone_normalized], lastDocAt]
        .filter(Boolean)
        .sort()
        .at(-1) as string | undefined;
      return {
        row,
        evaluation,
        days: evaluation.complete ? 0 : pendingDays(row.created_at),
        window: whatsappWindow(lastInbound ?? null),
      };
    }).sort((a, b) => {
      if (a.evaluation.complete !== b.evaluation.complete) {
        return a.evaluation.complete ? 1 : -1;
      }
      return b.days - a.days;
    });
  }, [activity, checklists, documents, filterPhone, itemsOf]);

  // Mantém completed_at em dia quando o documento que faltava chega.
  useEffect(() => {
    for (const { row, evaluation } of evaluated) {
      const shouldBeComplete = evaluation.complete;
      const isComplete = Boolean(row.completed_at);
      if (shouldBeComplete === isComplete) continue;
      const syncKey = `${row.id}:${shouldBeComplete}`;
      if (syncedCompletedRef.current.has(syncKey)) continue;
      syncedCompletedRef.current.add(syncKey);
      void supabase
        .from("contact_document_checklists")
        .update({ completed_at: shouldBeComplete ? new Date().toISOString() : null })
        .eq("id", row.id)
        .then(() => load());
    }
  }, [evaluated, load]);

  const pending = evaluated.filter((entry) => !entry.evaluation.complete);
  const pendingClients = new Set(pending.map((entry) => entry.row.sender_phone_normalized)).size;
  const pendingItems = pending.reduce(
    (sum, entry) => sum + entry.evaluation.missingItems.length, 0,
  );
  const completed = evaluated.filter((entry) => entry.evaluation.complete);

  const handleTemplateChange = (value: string) => {
    setFormTemplateKey(value);
    if (value === "blank") {
      setFormItems([]);
      return;
    }
    const userTemplate = templates.find((template) => template.id === value);
    if (userTemplate) {
      setFormItems(parseChecklistItems(userTemplate.items));
      if (!formCaseLabel.trim()) setFormCaseLabel(userTemplate.name);
      return;
    }
    setFormItems(builtinItems(value));
    const builtin = BUILTIN_CHECKLIST_TEMPLATES.find((entry) => entry.key === value);
    if (builtin) {
      setFormCaseLabel(t(`clients.missingDocs.templates.${builtin.nameKey}`));
    }
  };

  const handleClientChange = (value: string) => {
    setFormClientKey(value);
    if (value === "manual") return;
    const group = groups.find((entry) => entry.key === value);
    if (group?.phone) {
      setFormPhone(normalizeWaId(group.phone));
      setFormName(group.displayName || "");
    }
  };

  const handleCreate = async () => {
    if (!user) return;
    const phone = normalizeWaId(formPhone);
    const items = parseChecklistItems(formItems);
    if (phone.length < 8) {
      toast.error(t("clients.missingDocs.invalidPhone"));
      return;
    }
    if (items.length === 0) {
      toast.error(t("clients.missingDocs.noItems"));
      return;
    }
    setIsSaving(true);
    try {
      const { error } = await supabase.from("contact_document_checklists").insert({
        user_id: user.id,
        sender_phone_normalized: phone,
        sender_display_name: formName.trim() || null,
        case_label: formCaseLabel.trim() || t("clients.missingDocs.defaultCaseLabel"),
        required_categories: requiredCategoriesFromItems(items),
        template_key: formTemplateKey === "blank" ? null : formTemplateKey,
        items,
        whatsapp_reminder_enabled: false,
      });
      if (error) throw error;
      if (saveAsTemplate && templateName.trim()) {
        const { error: templateError } = await supabase
          .from("checklist_templates")
          .insert({ user_id: user.id, name: templateName.trim(), items });
        if (templateError) throw templateError;
        toast.success(t("clients.missingDocs.templateSaved"));
      }
      toast.success(t("clients.missingDocs.created"));
      setShowForm(false);
      setSaveAsTemplate(false);
      setTemplateName("");
      await load();
    } catch (err) {
      console.error(err);
      toast.error(t("clients.missingDocs.saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  const updateChecklistItems = async (row: ChecklistRow, items: ChecklistItem[]) => {
    const parsed = parseChecklistItems(items);
    const { error } = await supabase
      .from("contact_document_checklists")
      .update({
        items: parsed,
        required_categories: requiredCategoriesFromItems(parsed),
      })
      .eq("id", row.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return false;
    }
    await load();
    return true;
  };

  const toggleManual = async (row: ChecklistRow, item: ChecklistItem, manual: boolean) => {
    const items = itemsOf(row).map((entry) => entry.key === item.key
      ? { ...entry, manualReceivedAt: manual ? null : new Date().toISOString() }
      : entry);
    await updateChecklistItems(row, items);
  };

  const handleDelete = async (row: ChecklistRow) => {
    if (!window.confirm(t("clients.missingDocs.confirmDelete"))) return;
    const { error } = await supabase
      .from("contact_document_checklists")
      .delete()
      .eq("id", row.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return;
    }
    toast.success(t("clients.missingDocs.deleted"));
    await load();
  };

  const handleAutoReminder = async (row: ChecklistRow, enabled: boolean) => {
    const { error } = await supabase
      .from("contact_document_checklists")
      .update({ whatsapp_reminder_enabled: enabled })
      .eq("id", row.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return;
    }
    toast.success(t(enabled
      ? "clients.missingDocs.autoReminderEnabled"
      : "clients.missingDocs.autoReminderDisabled"));
    await load();
  };

  const saveEditing = async (row: ChecklistRow) => {
    const items = parseChecklistItems(editingItems);
    if (items.length === 0) {
      toast.error(t("clients.missingDocs.noItems"));
      return;
    }
    const { error } = await supabase
      .from("contact_document_checklists")
      .update({
        items,
        required_categories: requiredCategoriesFromItems(items),
        case_label: editingCaseLabel.trim() || row.case_label,
      })
      .eq("id", row.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return;
    }
    setEditingId(null);
    toast.success(t("clients.missingDocs.updated"));
    await load();
  };

  const saveTemplate = async (template: TemplateRow) => {
    const items = parseChecklistItems(editingTemplateItems);
    if (!editingTemplateName.trim() || items.length === 0) {
      toast.error(t("clients.missingDocs.noItems"));
      return;
    }
    const { error } = await supabase
      .from("checklist_templates")
      .update({ name: editingTemplateName.trim(), items })
      .eq("id", template.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return;
    }
    setEditingTemplateId(null);
    toast.success(t("clients.missingDocs.templateSaved"));
    await load();
  };

  const deleteTemplate = async (template: TemplateRow) => {
    if (!window.confirm(t("clients.missingDocs.confirmDeleteTemplate"))) return;
    const { error } = await supabase
      .from("checklist_templates")
      .delete()
      .eq("id", template.id);
    if (error) {
      toast.error(t("clients.missingDocs.saveError"));
      return;
    }
    await load();
  };

  const clientOptions = groups.filter((group) => group.phone);

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ListChecks className="h-5 w-5 text-primary" />
              {t("clients.missingDocs.title")}
            </CardTitle>
            <CardDescription>{t("clients.missingDocs.subtitle")}</CardDescription>
          </div>
          <Button size="sm" variant={showForm ? "outline" : "default"} onClick={() => setShowForm(!showForm)}>
            <Plus className="mr-2 h-4 w-4" />
            {t("clients.missingDocs.newChecklist")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {pending.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {t("clients.missingDocs.pendingSummary", {
              clients: pendingClients,
              items: pendingItems,
            })}
          </p>
        )}
        {completed.map(({ row }) => (
          <p
            key={`complete-${row.id}`}
            className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            {t("clients.missingDocs.completeBanner", {
              name: row.sender_display_name || formatDisplayPhone(row.sender_phone_normalized),
              caseLabel: row.case_label,
            })}
          </p>
        ))}

        {showForm && (
          <div className="space-y-4 rounded-lg border p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>{t("clients.missingDocs.client")}</Label>
                <Select value={formClientKey} onValueChange={handleClientChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {clientOptions.map((group) => (
                      <SelectItem key={group.key} value={group.key}>
                        {group.displayName || formatDisplayPhone(group.phone!)}
                      </SelectItem>
                    ))}
                    <SelectItem value="manual">{t("clients.missingDocs.manualClient")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t("clients.missingDocs.template")}</Label>
                <Select value={formTemplateKey} onValueChange={handleTemplateChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>{t("clients.missingDocs.builtinTemplates")}</SelectLabel>
                      {BUILTIN_CHECKLIST_TEMPLATES.map((template) => (
                        <SelectItem key={template.key} value={template.key}>
                          {t(`clients.missingDocs.templates.${template.nameKey}`)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                    {templates.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>{t("clients.missingDocs.myTemplates")}</SelectLabel>
                        {templates.map((template) => (
                          <SelectItem key={template.id} value={template.id}>
                            {template.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    <SelectItem value="blank">{t("clients.missingDocs.blankTemplate")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t("clients.missingDocs.phone")}</Label>
                <Input
                  value={formPhone}
                  onChange={(e) => setFormPhone(normalizeWaId(e.target.value))}
                  placeholder="5511999999999"
                />
              </div>
              <div className="space-y-2">
                <Label>{t("clients.missingDocs.displayName")}</Label>
                <Input value={formName} onChange={(e) => setFormName(e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>{t("clients.missingDocs.caseLabel")}</Label>
                <Input value={formCaseLabel} onChange={(e) => setFormCaseLabel(e.target.value)} />
              </div>
            </div>

            <ChecklistItemEditor items={formItems} onChange={setFormItems} />

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={saveAsTemplate}
                  onCheckedChange={(checked) => setSaveAsTemplate(checked === true)}
                />
                {t("clients.missingDocs.saveAsTemplate")}
              </label>
              {saveAsTemplate && (
                <Input
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder={t("clients.missingDocs.templateName")}
                  className="max-w-xs"
                />
              )}
            </div>

            <Button onClick={handleCreate} disabled={isSaving}>
              {isSaving
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                : <Save className="mr-2 h-4 w-4" />}
              {t("clients.missingDocs.saveChecklist")}
            </Button>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : evaluated.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("clients.missingDocs.empty")}</p>
        ) : (
          <div className="space-y-3">
            {evaluated.map(({ row, evaluation, days, window }) => {
              const name = row.sender_display_name
                || formatDisplayPhone(row.sender_phone_normalized);
              return (
                <div key={row.id} className="space-y-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDisplayPhone(row.sender_phone_normalized)} · {row.case_label}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {t("clients.missingDocs.receivedCount", {
                          received: evaluation.receivedItems.length,
                          total: evaluation.items.length,
                        })}
                      </Badge>
                      {!evaluation.complete && (
                        <Badge
                          variant="outline"
                          className="bg-amber-500/10 text-amber-700 border-amber-500/20"
                        >
                          <Clock className="mr-1 h-3 w-3" />
                          {days === 0
                            ? t("clients.missingDocs.pendingToday")
                            : t("clients.missingDocs.pendingDays", { count: days })}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={window.open
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20"
                          : "bg-muted text-muted-foreground"}
                      >
                        {window.open
                          ? t("clients.missingDocs.windowOpen")
                          : t("clients.missingDocs.windowClosed")}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.items.map((entry) => (
                      <button
                        key={entry.item.key}
                        type="button"
                        title={entry.received
                          ? (entry.manual
                            ? t("clients.missingDocs.manualUnmark")
                            : t("clients.missingDocs.receivedAuto"))
                          : t("clients.missingDocs.manualMark")}
                        onClick={() => {
                          if (entry.received && !entry.manual) return;
                          void toggleManual(row, entry.item, entry.manual);
                        }}
                        className="cursor-pointer"
                      >
                        <Badge
                          variant="outline"
                          className={entry.received
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-700 border-amber-500/20"}
                        >
                          {entry.received && <Check className="mr-1 h-3 w-3" />}
                          {entry.item.label}
                          {entry.manual ? ` (${t("clients.missingDocs.manual")})` : ""}
                        </Badge>
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("clients.missingDocs.manualHint")}
                    {row.last_reminder_at
                      ? ` · ${t("clients.missingDocs.lastReminder", {
                        date: format(new Date(row.last_reminder_at), "dd/MM/yyyy HH:mm", { locale: dateLocale }),
                      })}`
                      : ""}
                  </p>

                  {editingId === row.id ? (
                    <div className="space-y-3 rounded-lg border p-3">
                      <div className="space-y-2">
                        <Label>{t("clients.missingDocs.caseLabel")}</Label>
                        <Input
                          value={editingCaseLabel}
                          onChange={(e) => setEditingCaseLabel(e.target.value)}
                        />
                      </div>
                      <ChecklistItemEditor items={editingItems} onChange={setEditingItems} />
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => saveEditing(row)}>
                          <Save className="mr-2 h-4 w-4" />
                          {t("clients.missingDocs.saveChecklist")}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                          {t("clients.missingDocs.reminderDialog.cancel")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={evaluation.complete}
                        onClick={() => setReminderTarget(row)}
                      >
                        <MessageCircle className="mr-2 h-4 w-4" />
                        {t("clients.missingDocs.sendReminder")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingId(row.id);
                          setEditingItems(itemsOf(row));
                          setEditingCaseLabel(row.case_label);
                        }}
                      >
                        <Pencil className="mr-2 h-4 w-4" />
                        {t("clients.missingDocs.editItems")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => handleDelete(row)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                      <div className="ml-auto flex items-center gap-2">
                        <div className="text-right">
                          <Label className="text-xs">{t("clients.missingDocs.autoReminder")}</Label>
                          <p className="max-w-56 text-[11px] text-muted-foreground">
                            {t("clients.missingDocs.autoReminderHint")}
                          </p>
                        </div>
                        <Switch
                          checked={row.whatsapp_reminder_enabled}
                          onCheckedChange={(checked) => handleAutoReminder(row, checked)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {templates.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-medium">{t("clients.missingDocs.templatesTitle")}</p>
            <p className="text-xs text-muted-foreground">
              {t("clients.missingDocs.templatesSubtitle")}
            </p>
            {templates.map((template) => (
              <div key={template.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{template.name}</p>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingTemplateId(template.id);
                        setEditingTemplateName(template.name);
                        setEditingTemplateItems(parseChecklistItems(template.items));
                      }}
                    >
                      <Pencil className="mr-2 h-4 w-4" />
                      {t("clients.missingDocs.editTemplate")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => deleteTemplate(template)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {editingTemplateId === template.id && (
                  <div className="mt-3 space-y-3">
                    <Input
                      value={editingTemplateName}
                      onChange={(e) => setEditingTemplateName(e.target.value)}
                      placeholder={t("clients.missingDocs.templateName")}
                    />
                    <ChecklistItemEditor
                      items={editingTemplateItems}
                      onChange={setEditingTemplateItems}
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => saveTemplate(template)}>
                        <Save className="mr-2 h-4 w-4" />
                        {t("clients.missingDocs.saveTemplate")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingTemplateId(null)}
                      >
                        {t("clients.missingDocs.reminderDialog.cancel")}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ReminderConfirmDialog
        checklistId={reminderTarget?.id ?? null}
        clientName={reminderTarget?.sender_display_name
          || (reminderTarget ? formatDisplayPhone(reminderTarget.sender_phone_normalized) : "")}
        caseLabel={reminderTarget?.case_label ?? ""}
        onClose={() => setReminderTarget(null)}
        onSent={() => { void load(); }}
      />
    </Card>
  );
}
