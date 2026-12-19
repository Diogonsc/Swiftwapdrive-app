import { useTranslation } from 'react-i18next'
import { AppLayout } from "@/components/layout/AppLayout";
import { CategoryFilterBar } from "@/components/files/CategoryFilterBar";
import {
  buildReceivedByPhone,
  DocumentChecklistPanel,
} from "@/components/files/DocumentChecklistPanel";
import { FileExtractionRow, type FileExtractionRowData } from "@/components/files/FileExtractionRow";
import { OrganizerReviewQueue } from "@/components/files/OrganizerReviewQueue";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { matchesFileSearch } from "@/lib/documentExtraction";
import {
  buildFinancialReceiptsCsv,
  buildGenericDocumentsCsv,
  downloadCsv,
  downloadXlsx,
  financialReceiptHeaders,
  financialRowsToSheetData,
  genericDocumentHeaders,
  rowsToSheetData,
  type ExportableDocumentRow,
} from "@/lib/exportDocumentSpreadsheet";
import type { DocumentCategory } from "@/lib/documentExtraction";
import {
  Calendar as CalendarIcon,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FolderOpen,
  Image,
  Loader2,
  Search,
  Video,
} from "@/lib/icons";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { enUS } from "date-fns/locale/en-US";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "react-router-dom";

interface FolderStats {
  icon: typeof Image;
  nameKey: 'images' | 'videos' | 'audio' | 'documents';
  count: number;
  color: string;
  bgColor: string;
}

type MediaExtractionJoin = {
  extracted_fields: unknown;
  confidence_score: number | null;
} | {
  extracted_fields: unknown;
  confidence_score: number | null;
}[] | null;

function normalizeExtractionJoin(join: MediaExtractionJoin) {
  if (!join) return { extracted_fields: null, confidence_score: null };
  if (Array.isArray(join)) return join[0] ?? { extracted_fields: null, confidence_score: null };
  return join;
}

export default function Files() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth();
  const locale = i18n.language?.startsWith('en') ? 'en-US' : 'pt-BR';
  const dateLocale = i18n.language?.startsWith('en') ? enUS : ptBR;
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [aiExtractionEnabled, setAiExtractionEnabled] = useState(false);
  const [classifiedFiles, setClassifiedFiles] = useState<FileExtractionRowData[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [folderStats, setFolderStats] = useState<FolderStats[]>([
    { icon: Image, nameKey: "images", count: 0, color: "text-blue-500", bgColor: "bg-blue-500/10" },
    { icon: Video, nameKey: "videos", count: 0, color: "text-purple-500", bgColor: "bg-purple-500/10" },
    { icon: FileAudio, nameKey: "audio", count: 0, color: "text-orange-500", bgColor: "bg-orange-500/10" },
    { icon: FileText, nameKey: "documents", count: 0, color: "text-emerald-500", bgColor: "bg-emerald-500/10" },
  ]);
  const [rootFolder, setRootFolder] = useState("/SwiftWapDrive");
  const [googleDriveUrl, setGoogleDriveUrl] = useState<string | null>(null);

  const loadClassifiedFiles = useCallback(async () => {
    if (!user) return;

    const { data: settings } = await supabase
      .from('user_settings')
      .select('ai_extraction_enabled')
      .eq('user_id', user.id)
      .maybeSingle();

    const enabled = settings?.ai_extraction_enabled ?? false;
    setAiExtractionEnabled(enabled);

    if (!enabled) {
      setClassifiedFiles([]);
      return;
    }

    const { data, error } = await supabase
      .from('media_files')
      .select(`
        id, file_name, file_type, sender_name, sender_phone,
        processed_at, google_drive_url, document_category, extraction_status,
        media_extractions ( extracted_fields, confidence_score )
      `)
      .eq('user_id', user.id)
      .eq('status', 'completed')
      .not('extraction_status', 'is', null)
      .order('processed_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    const rows: FileExtractionRowData[] = (data ?? []).map((row) => {
      const extraction = normalizeExtractionJoin(
        row.media_extractions as MediaExtractionJoin,
      );
      return {
        id: row.id,
        file_name: row.file_name,
        file_type: row.file_type,
        sender_name: row.sender_name,
        sender_phone: row.sender_phone,
        processed_at: row.processed_at,
        google_drive_url: row.google_drive_url,
        document_category: row.document_category,
        extraction_status: row.extraction_status,
        confidence_score: extraction.confidence_score,
        extracted_fields: extraction.extracted_fields,
      };
    });

    setClassifiedFiles(rows);
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const loadFiles = async () => {
      setIsLoading(true);
      try {
        const { data: filesData, error: filesError } = await supabase
          .from('media_files')
          .select('file_type')
          .eq('user_id', user.id)
          .eq('status', 'completed');

        if (filesError) throw filesError;

        const counts = {
          image: filesData?.filter(f => f.file_type === 'image').length || 0,
          video: filesData?.filter(f => f.file_type === 'video').length || 0,
          audio: filesData?.filter(f => f.file_type === 'audio').length || 0,
          document: filesData?.filter(f => f.file_type === 'document').length || 0,
        };

        setFolderStats([
          { icon: Image, nameKey: "images", count: counts.image, color: "text-blue-500", bgColor: "bg-blue-500/10" },
          { icon: Video, nameKey: "videos", count: counts.video, color: "text-purple-500", bgColor: "bg-purple-500/10" },
          { icon: FileAudio, nameKey: "audio", count: counts.audio, color: "text-orange-500", bgColor: "bg-orange-500/10" },
          { icon: FileText, nameKey: "documents", count: counts.document, color: "text-emerald-500", bgColor: "bg-emerald-500/10" },
        ]);

        const { data: connection } = await supabase
          .from('connections')
          .select('google_root_folder')
          .eq('user_id', user.id)
          .maybeSingle();

        if (connection?.google_root_folder) {
          setRootFolder(connection.google_root_folder);
        }

        const { data: googleAccount } = await supabase
          .from('google_drive_accounts')
          .select('root_folder_id, root_folder_path')
          .eq('user_id', user.id)
          .eq('status', 'connected')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (googleAccount?.root_folder_id) {
          setGoogleDriveUrl(`https://drive.google.com/drive/folders/${googleAccount.root_folder_id}`);
        } else {
          const { data: firstFile } = await supabase
            .from('media_files')
            .select('google_drive_folder_id, google_drive_url')
            .eq('user_id', user.id)
            .eq('status', 'completed')
            .not('google_drive_folder_id', 'is', null)
            .order('processed_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (firstFile?.google_drive_folder_id) {
            setGoogleDriveUrl(`https://drive.google.com/drive/folders/${firstFile.google_drive_folder_id}`);
          } else if (firstFile?.google_drive_url) {
            setGoogleDriveUrl(firstFile.google_drive_url);
          }
        }

        await loadClassifiedFiles();
      } catch (error) {
        console.error('Error loading files:', error);
        toast.error(t("files.toast.loadError"));
      } finally {
        setIsLoading(false);
      }
    };

    loadFiles();
  }, [user, loadClassifiedFiles, t]);

  useEffect(() => {
    if (!user || !aiExtractionEnabled) return;

    const channel = supabase
      .channel(`media_files_classification_${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'media_files', filter: `user_id=eq.${user.id}` },
        () => { loadClassifiedFiles(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'media_extractions', filter: `user_id=eq.${user.id}` },
        () => { loadClassifiedFiles(); },
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, aiExtractionEnabled, loadClassifiedFiles]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const file of classifiedFiles) {
      if (file.document_category) {
        counts[file.document_category] = (counts[file.document_category] ?? 0) + 1;
      }
    }
    return counts;
  }, [classifiedFiles]);

  const receivedByPhone = useMemo(
    () => buildReceivedByPhone(classifiedFiles),
    [classifiedFiles],
  );

  const filteredClassifiedFiles = useMemo(() => {
    let rows = classifiedFiles;

    if (categoryFilter !== "all") {
      rows = rows.filter((file) => file.document_category === categoryFilter);
    }

    if (dateFrom) {
      rows = rows.filter((file) =>
        file.processed_at && new Date(file.processed_at) >= dateFrom,
      );
    }

    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      rows = rows.filter((file) =>
        file.processed_at && new Date(file.processed_at) <= end,
      );
    }

    if (searchQuery.trim()) {
      rows = rows.filter((file) => matchesFileSearch(file, searchQuery.trim()));
    }

    return rows;
  }, [classifiedFiles, categoryFilter, searchQuery, dateFrom, dateTo]);

  const handleReprocessExtraction = async (mediaFileId: string) => {
    setReprocessingId(mediaFileId);
    try {
      const { data, error } = await supabase.functions.invoke("reprocess-extraction", {
        body: { mediaFileId },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || "Erro");
      toast.success(t("files.classification.reprocessSuccess"));
      await loadClassifiedFiles();
    } catch (err) {
      console.error(err);
      toast.error(t("files.classification.reprocessError"));
    } finally {
      setReprocessingId(null);
    }
  };

  const canExportDocuments = aiExtractionEnabled;

  const categoryLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const cat of ["identification", "financial_receipt", "proof_of_residence", "contract", "invoice", "other"]) {
      labels[cat] = t(`files.documentCategories.${cat}`);
    }
    return labels;
  }, [t]);

  const handleExportDocuments = async (exportFormat: "csv" | "xlsx") => {
    if (!user) return;
    setIsExporting(true);
    try {
      const exportCategory = categoryFilter === "all"
        ? null
        : (categoryFilter as DocumentCategory);

      let query = supabase
        .from('media_files')
        .select(`
          file_name, sender_name, sender_phone, processed_at, google_drive_url,
          document_category, extraction_status,
          media_extractions ( extracted_fields )
        `)
        .eq('user_id', user.id)
        .eq('status', 'completed')
        .in('extraction_status', ['completed', 'low_confidence'])
        .not('document_category', 'is', null)
        .order('processed_at', { ascending: false });

      if (exportCategory) {
        query = query.eq('document_category', exportCategory);
      }

      if (dateFrom) query = query.gte('processed_at', dateFrom.toISOString());
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        query = query.lte('processed_at', end.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;

      const exportRows: ExportableDocumentRow[] = (data ?? []).map((row) => {
        const extraction = normalizeExtractionJoin(row.media_extractions as MediaExtractionJoin);
        return {
          file_name: row.file_name,
          sender_name: row.sender_name,
          sender_phone: row.sender_phone,
          processed_at: row.processed_at,
          google_drive_url: row.google_drive_url,
          document_category: row.document_category,
          extraction_status: row.extraction_status,
          extracted_fields: extraction.extracted_fields,
        };
      });

      if (exportRows.length === 0) {
        toast.info(t('files.export.empty'));
        return;
      }

      const suffix = format(new Date(), 'yyyy-MM-dd');
      const isFinancialOnly = exportCategory === "financial_receipt"
        || (exportCategory === null && categoryFilter === "all" && exportRows.every(
          (r) => r.document_category === "financial_receipt",
        ));

      if (isFinancialOnly) {
        const headers = financialReceiptHeaders(t);
        if (exportFormat === "csv") {
          const csv = buildFinancialReceiptsCsv(exportRows, headers, locale);
          downloadCsv(`comprovantes_${suffix}.csv`, csv);
        } else {
          downloadXlsx(
            `comprovantes_${suffix}.xlsx`,
            headers,
            financialRowsToSheetData(exportRows, locale),
          );
        }
      } else {
        const headers = genericDocumentHeaders(t, exportCategory ?? "all");
        if (exportFormat === "csv") {
          const csv = buildGenericDocumentsCsv(exportRows, headers, categoryLabels, locale);
          downloadCsv(`documentos_${suffix}.csv`, csv);
        } else {
          downloadXlsx(
            `documentos_${suffix}.xlsx`,
            headers,
            rowsToSheetData(exportRows, headers, categoryLabels, locale),
          );
        }
      }

      toast.success(t('files.export.success', { count: exportRows.length }));
    } catch (error) {
      console.error(error);
      toast.error(t('files.export.error'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenDrive = () => {
    if (googleDriveUrl) window.open(googleDriveUrl, '_blank');
    else toast.info(t("files.toast.empty"));
  };

  const totalFiles = folderStats.reduce((sum, folder) => sum + folder.count, 0);

  const syncedLabel = useMemo(() => {
    if (totalFiles === 0) return t('dashboard.rootFolder');
    const word = totalFiles === 1 ? t('files.file') : t('files.files');
    return `${totalFiles} ${word} ${t('files.filesSynced')}`;
  }, [totalFiles, t]);

  const formatProcessedAt = (value: string | null) => {
    if (!value) return "—";
    return format(new Date(value), "dd/MM/yyyy HH:mm", { locale: dateLocale });
  };

  return (
    <AppLayout>
      <div className="min-w-0 overflow-x-clip">
      <div className="mb-6 flex min-w-0 flex-col gap-3 sm:mb-8 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{t('files.title')}</h1>
          <p className="text-sm text-muted-foreground sm:text-base">{t('files.subtitle')}</p>
        </div>
        <Button variant="outline" className="w-full sm:w-auto" onClick={handleOpenDrive} disabled={!googleDriveUrl}>
          <ExternalLink className="mr-2 h-4 w-4" />
          {t('files.openInDrive')}
        </Button>
      </div>

      <Card className="mb-6 min-w-0 animate-fade-in" style={{ animationDelay: '100ms' }}>
        <CardHeader className="pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <FolderOpen className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0">
              <CardTitle className="truncate text-lg">{rootFolder}</CardTitle>
              <CardDescription className="truncate">{syncedLabel}</CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>

      {isLoading ? (
        <Card className="animate-fade-in" style={{ animationDelay: '200ms' }}>
          <CardContent className="p-12">
            <div className="flex items-center justify-center gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-muted-foreground">{t('common.loading')}</span>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 animate-fade-in" style={{ animationDelay: '200ms' }}>
          {folderStats.map((folder) => (
            <Card key={folder.nameKey} className="min-w-0 transition-all hover:shadow-md hover:border-primary/50">
              <CardContent className="p-3 sm:p-6">
                <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                  <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg sm:h-12 sm:w-12", folder.bgColor)}>
                    <folder.icon className={cn("h-5 w-5 sm:h-6 sm:w-6", folder.color)} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{t(`files.${folder.nameKey}`)}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {folder.count} {folder.count === 1 ? t('files.file') : t('files.files')}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {aiExtractionEnabled && !isLoading && (
        <Card className="mt-6 min-w-0 animate-fade-in" style={{ animationDelay: '250ms' }}>
          <CardHeader className="space-y-4">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <CardTitle>{t('files.classification.title')}</CardTitle>
                <CardDescription>{t('files.classification.subtitle')}</CardDescription>
              </div>
              {canExportDocuments && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isExporting}
                      className="w-full shrink-0 sm:w-auto"
                    >
                      {isExporting
                        ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        : <Download className="mr-2 h-4 w-4" />}
                      {t('files.export.button')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => handleExportDocuments("csv")}>
                      {t('files.export.csv')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleExportDocuments("xlsx")}>
                      {t('files.export.xlsx')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <CategoryFilterBar
              counts={categoryCounts}
              activeCategory={categoryFilter}
              onSelect={setCategoryFilter}
            />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('files.classification.searchPlaceholder')}
                  className="pl-9"
                />
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full min-w-0 justify-start font-normal lg:w-[160px]">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateFrom ? format(dateFrom, "dd/MM/yy", { locale: dateLocale }) : t('files.classification.dateFrom')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[min(20.5rem,calc(100vw-2rem))] p-0" align="start" collisionPadding={12}>
                  <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} locale={dateLocale} />
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full min-w-0 justify-start font-normal lg:w-[160px]">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateTo ? format(dateTo, "dd/MM/yy", { locale: dateLocale }) : t('files.classification.dateTo')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[min(20.5rem,calc(100vw-2rem))] p-0" align="start" collisionPadding={12}>
                  <Calendar mode="single" selected={dateTo} onSelect={setDateTo} locale={dateLocale} />
                </PopoverContent>
              </Popover>
            </div>

            {filteredClassifiedFiles.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center rounded-lg border border-dashed">
                {t('files.classification.empty')}
              </p>
            ) : (
              <div className="divide-y rounded-lg border overflow-hidden">
                {filteredClassifiedFiles.map((file) => (
                  <FileExtractionRow
                    key={file.id}
                    file={file}
                    formattedDate={formatProcessedAt(file.processed_at)}
                    locale={locale}
                    onReprocess={handleReprocessExtraction}
                    reprocessingId={reprocessingId}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {user && <OrganizerReviewQueue userId={user.id} />}

      {aiExtractionEnabled && !isLoading && (
        <DocumentChecklistPanel receivedByPhone={receivedByPhone} />
      )}

      <Card className="mt-6 animate-fade-in" style={{ animationDelay: '300ms' }}>
        <CardContent className="p-6">
          <p className="text-sm text-muted-foreground">
            {t('files.folderInfo')}{' '}
            <Link to="/settings" className="text-primary hover:underline">{t('nav.settings')}</Link>.
          </p>
        </CardContent>
      </Card>
      </div>
    </AppLayout>
  );
}
