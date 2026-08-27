import { useState, useMemo, useEffect } from "react";
import { useTranslation } from 'react-i18next'
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Separator } from "@/components/ui/separator"
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { enUS } from "date-fns/locale/en-US";
import { cn } from "@/lib/utils";
import { MediaTypeIcon } from "@/components/media/MediaTypeIcon";
import {
  Search,
  Calendar as CalendarIcon,
  RefreshCw,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  ExternalLink,
  ShieldX,
} from "@/lib/icons";
import { LogEntry, MediaType } from "@/components/ui/ActivityLog";
import { ExtractionSummaryChip } from "@/components/files/ExtractionSummaryChip";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

const StatusBadge = ({ status }: { status: string }) => {
  const { t } = useTranslation()
  switch (status) {
    case "success":
      return (
        <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
          <CheckCircle2 className="h-3 w-3" />
          {t('logs.statusSuccess')}
        </Badge>
      );
    case "pending":
      return (
        <Badge variant="outline" className="gap-1 bg-amber-500/10 text-amber-600 border-amber-500/30">
          <Clock className="h-3 w-3" />
          {t('logs.statusPending')}
        </Badge>
      );
    case "error":
      return (
        <Badge variant="outline" className="gap-1 bg-destructive/10 text-destructive border-destructive/30">
          <XCircle className="h-3 w-3" />
          {t('logs.statusError')}
        </Badge>
      );
    case "skipped":
      return (
        <Badge variant="outline" className="gap-1 bg-slate-500/10 text-slate-500 border-slate-500/30">
          <ShieldX className="h-3 w-3" />
          {t('logs.statusSkipped')}
        </Badge>
      );
    default:
      return null;
  }
};

const mapMediaType = (fileType: string): MediaType => {
  if (fileType === "image" || fileType === "video" || fileType === "audio" || fileType === "document") {
    return fileType;
  }
  return "document";
};

interface MobileLogCardProps {
  log: LogEntry;
  formatTimestamp: (date: Date) => string;
  onViewDetail: (logId: string) => void;
}

interface LogDetail {
  id: string
  file_name: string
  file_type: string
  mime_type: string | null
  file_size_bytes: number | null
  sender_phone: string | null
  sender_name: string | null
  status: string
  error_message: string | null
  received_at: string
  processed_at: string | null
  google_drive_file_id: string | null
  google_drive_url: string | null
  google_drive_folder_id: string | null
  whatsapp_message_id: string | null
}

interface TableLogEntry extends LogEntry {
  senderName: string
}

function truncateFileNameForMobile(fileName: string, maxLength = 22): string {
  if (fileName.length <= maxLength) return fileName;
  return `${fileName.slice(0, maxLength)}...`;
}


const MobileLogCard = ({ log, formatTimestamp, onViewDetail }: MobileLogCardProps) => {
  const { i18n } = useTranslation();
  return (
    <div className="min-w-0 rounded-lg border p-3 space-y-2">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
            <MediaTypeIcon type={log.mediaType} />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{truncateFileNameForMobile(log.fileName)}</p>
            <p className="truncate text-xs text-muted-foreground">{log.sender}</p>
            {log.showExtraction && log.documentCategory && (
              <div className="mt-1 min-w-0">
                <ExtractionSummaryChip
                  category={log.documentCategory}
                  extractedFields={log.extractedFields}
                  locale={i18n.language}
                  className="max-w-full text-xs"
                />
              </div>
            )}
          </div>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onViewDetail(log.id)}>
          <Eye className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <StatusBadge status={log.status} />
        <span className="text-xs text-muted-foreground">{formatTimestamp(log.timestamp)}</span>
      </div>

      {log.errorMessage && (
        <p className="break-words text-xs text-destructive">{log.errorMessage}</p>
      )}
    </div>
  );
};

export default function Logs() {
  const { t, i18n } = useTranslation()
  const dateLocale = i18n.language === 'en' ? enUS : ptBR
  const { user } = useAuth();

  const mediaTypeOptions = useMemo(
    () => [
      { value: "all", label: t('logs.allTypes') },
      { value: "image", label: t('files.images') },
      { value: "video", label: t('files.videos') },
      { value: "audio", label: t('files.audio') },
      { value: "document", label: t('files.documents') },
    ],
    [t],
  );

  const statusOptions = useMemo(
    () => [
      { value: "all", label: t('logs.allStatus') },
      { value: "success", label: t('logs.statusSuccess') },
      { value: "pending", label: t('logs.statusPending') },
      { value: "error", label: t('logs.statusError') },
      { value: "skipped", label: t('logs.statusSkipped') },
    ],
    [t],
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaTypeFilter, setMediaTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [currentPage, setCurrentPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [logs, setLogs] = useState<TableLogEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedLog, setSelectedLog] = useState<LogDetail | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const [aiExtractionEnabled, setAiExtractionEnabled] = useState(false)
  const itemsPerPage = 10;

  // Função para mapear status do banco para o tipo LogStatus
  const mapStatus = (status: string): "success" | "error" | "pending" | "skipped" => {
    if (status === 'completed') return 'success';
    if (status === 'failed') return 'error';
    if (status === 'skipped') return 'skipped';
    return 'pending';
  };

  useEffect(() => {
    if (!user) return;
    supabase
      .from('user_settings')
      .select('ai_extraction_enabled')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => setAiExtractionEnabled(Boolean(data?.ai_extraction_enabled)));
  }, [user]);

  // Carregar logs do banco
  const loadLogs = async () => {
    if (!user) return;

    setIsLoading(true);
    try {
      let query = supabase
        .from('media_files')
        .select(`
          id, file_name, file_type, sender_phone, sender_name, status, error_message, received_at,
          document_category,
          media_extractions ( extracted_fields )
        `, { count: 'exact' })
        .eq('user_id', user.id)
        .order('received_at', { ascending: false })
        .range((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage - 1);

      // Aplicar filtros no backend
      if (mediaTypeFilter !== "all") {
        query = query.eq('file_type', mediaTypeFilter);
      }

      if (statusFilter !== "all") {
        const statusMap: Record<string, string> = {
          success: 'completed',
          error: 'failed',
          pending: 'pending',
          skipped: 'skipped',
        };
        if (statusFilter === 'pending') {
          query = query.in('status', ['pending', 'processing']);
        } else if (statusFilter === 'skipped') {
          query = query.eq('status', 'skipped');
        } else {
          query = query.eq('status', statusMap[statusFilter]);
        }
      }

      if (dateFrom) {
        query = query.gte('received_at', dateFrom.toISOString());
      }

      if (dateTo) {
        const endOfDay = new Date(dateTo);
        endOfDay.setHours(23, 59, 59, 999);
        query = query.lte('received_at', endOfDay.toISOString());
      }

      const { data, error, count } = await query;

      if (error) throw error;

      const logEntries: TableLogEntry[] = (data || []).map(file => {
        const extractionJoin = file.media_extractions as
          | { extracted_fields: unknown }
          | { extracted_fields: unknown }[]
          | null;
        const extractedFields = Array.isArray(extractionJoin)
          ? extractionJoin[0]?.extracted_fields
          : extractionJoin?.extracted_fields;

        return {
          id: file.id,
          mediaType: mapMediaType(file.file_type),
          fileName: file.file_name,
          senderName: file.sender_name || '—',
          sender: file.sender_phone || file.sender_name || 'Desconhecido',
          timestamp: new Date(file.received_at),
          status: mapStatus(file.status),
          errorMessage: file.error_message || undefined,
          documentCategory: file.document_category,
          extractedFields,
          showExtraction: aiExtractionEnabled,
        };
      });

      setLogs(logEntries);
      setTotalCount(count ?? 0);
    } catch (error) {
      console.error('Error loading logs:', error);
      toast.error(t("logs.toast.loadError"));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [user, mediaTypeFilter, statusFilter, dateFrom, dateTo, aiExtractionEnabled]);

  const filteredLogs = useMemo(() => {
    if (!searchQuery) return logs;
    const query = searchQuery.toLowerCase();
    return logs.filter(
      (log) =>
        log.fileName.toLowerCase().includes(query) ||
        log.sender.toLowerCase().includes(query)
    );
  }, [logs, searchQuery]);

  const totalPages = Math.ceil(totalCount / itemsPerPage);
  const paginatedLogs = filteredLogs;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadLogs();
    setIsRefreshing(false);
    toast.success(t('logs.update'));
  };

  const handleExport = () => {
    // Criar CSV dos logs filtrados
    const headers = [t('logs.file'), t('logs.type'), t('logs.sender'), t('logs.status'), t('logs.dateTime'), t('logs.errors')];
    const rows = filteredLogs.map(log => [
      log.fileName,
      log.mediaType,
      log.sender,
      log.status,
      format(log.timestamp, "dd/MM/yyyy HH:mm", { locale: dateLocale }),
      log.errorMessage || '',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `logs_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(t('logs.export'));
  };

  const handleClearFilters = () => {
    setSearchQuery("");
    setMediaTypeFilter("all");
    setStatusFilter("all");
    setDateFrom(undefined);
    setDateTo(undefined);
    setCurrentPage(1);
    // loadLogs será chamado automaticamente pelo useEffect
  };

  const handleViewDetail = async (logId: string) => {
    setIsLoadingDetail(true)
    setIsDetailOpen(true)
    try {
      const { data, error } = await supabase
        .from('media_files')
        .select(`
          id, file_name, file_type, mime_type, file_size_bytes,
          sender_phone, sender_name, status, error_message,
          received_at, processed_at, google_drive_file_id,
          google_drive_url, google_drive_folder_id, whatsapp_message_id
        `)
        .eq('id', logId)
        .single()

      if (error) throw error
      setSelectedLog(data as LogDetail)
    } catch (err) {
      toast.error(t('logs.toast.detailError'))
      setIsDetailOpen(false)
    } finally {
      setIsLoadingDetail(false)
    }
  }

  const formatBytes = (bytes: number | null): string => {
    if (!bytes) return '—'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatTimestamp = (date: Date) => {
    return format(date, "dd/MM/yyyy HH:mm", { locale: dateLocale });
  };

  const stats = useMemo(() => {
    const total = totalCount;
    const success = logs.filter((l) => l.status === "success").length;
    const pending = logs.filter((l) => l.status === "pending").length;
    const error = logs.filter((l) => l.status === "error").length;
    return { total, success, pending, error };
  }, [logs, totalCount]);

  return (
    <AppLayout>
      <div className="min-w-0 overflow-x-clip">
        {/* Page Header */}
        <div className="mb-6 flex min-w-0 flex-col gap-3 sm:mb-8 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {t('logs.title')}
            </h1>
            <p className="text-sm text-muted-foreground sm:text-base">
              {t('logs.subtitle')}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button variant="outline" className="min-w-0 flex-1 sm:flex-none" onClick={handleRefresh} disabled={isRefreshing}>
              <RefreshCw className={cn("mr-2 h-4 w-4", isRefreshing && "animate-spin")} />
              {t('logs.update')}
            </Button>
            <Button variant="outline" className="min-w-0 flex-1 sm:flex-none" onClick={handleExport}>
              <Download className="mr-2 h-4 w-4" />
              {t('logs.export')}
            </Button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="min-w-0 animate-fade-in" style={{ animationDelay: "100ms" }}>
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-foreground">{stats.total}</div>
              <p className="text-xs text-muted-foreground">{t('logs.total')}</p>
            </CardContent>
          </Card>
          <Card className="min-w-0 animate-fade-in" style={{ animationDelay: "200ms" }}>
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-emerald-600">{stats.success}</div>
              <p className="text-xs text-muted-foreground">{t('logs.success')}</p>
            </CardContent>
          </Card>
          <Card className="min-w-0 animate-fade-in" style={{ animationDelay: "300ms" }}>
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-amber-600">{stats.pending}</div>
              <p className="text-xs text-muted-foreground">{t('logs.pending')}</p>
            </CardContent>
          </Card>
          <Card className="min-w-0 animate-fade-in" style={{ animationDelay: "400ms" }}>
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-destructive">{stats.error}</div>
              <p className="text-xs text-muted-foreground">{t('logs.errors')}</p>
            </CardContent>
          </Card>
        </div>

      {/* Filters */}
      <Card className="mb-6 min-w-0 animate-fade-in" style={{ animationDelay: "500ms" }}>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Filter className="h-4 w-4" />
                {t('logs.filters')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:gap-4">
                {/* Search */}
                <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder={t('logs.searchPlaceholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>

                {/* Media Type */}
                <Select value={mediaTypeFilter} onValueChange={setMediaTypeFilter}>
                  <SelectTrigger className="min-w-0">
                    <SelectValue placeholder="Tipo de mídia" />
                  </SelectTrigger>
                  <SelectContent>
                    {mediaTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Status */}
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="min-w-0">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Date From */}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="w-full min-w-0 justify-start text-left font-normal">
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      <span className="truncate">{dateFrom ? format(dateFrom, "dd/MM/yyyy", { locale: dateLocale }) : t('logs.startDate')}</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[min(20.5rem,calc(100vw-2rem))] p-0" align="start" collisionPadding={12}>
                    <Calendar
                      mode="single"
                      selected={dateFrom}
                      onSelect={setDateFrom}
                      locale={dateLocale}
                    />
                  </PopoverContent>
                </Popover>

                {/* Date To */}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="w-full min-w-0 justify-start text-left font-normal">
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      <span className="truncate">{dateTo ? format(dateTo, "dd/MM/yyyy", { locale: dateLocale }) : t('logs.endDate')}</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[min(20.5rem,calc(100vw-2rem))] p-0" align="start" collisionPadding={12}>
                    <Calendar
                      mode="single"
                      selected={dateTo}
                      onSelect={setDateTo}
                      locale={dateLocale}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Clear filters */}
              {(searchQuery || mediaTypeFilter !== "all" || statusFilter !== "all" || dateFrom || dateTo) && (
                <div className="mt-4">
                  <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                    {t('common.filter')}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

      {/* Table */}
      <Card className="min-w-0 animate-fade-in" style={{ animationDelay: "600ms" }}>
            <CardContent className="p-0">
              <div className="space-y-3 p-4 sm:hidden">
                {isLoading ? (
                  <div className="flex h-24 items-center justify-center gap-2 rounded-lg border">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-muted-foreground">{t('common.loading')}</span>
                  </div>
                ) : paginatedLogs.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded-lg border text-sm text-muted-foreground">
                    {t('logs.noLogs')}
                  </div>
                ) : (
                  paginatedLogs.map((log) => (
                    <MobileLogCard key={log.id} log={log} formatTimestamp={formatTimestamp} onViewDetail={handleViewDetail} />
                  ))
                )}
              </div>

              <div className="hidden overflow-x-auto sm:block">
                <Table className="w-full min-w-[680px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">{t('logs.type')}</TableHead>
                      <TableHead>{t('logs.file')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('logs.name')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('logs.sender')}</TableHead>
                      <TableHead className="hidden md:table-cell">{t('logs.dateTime')}</TableHead>
                      <TableHead>{t('logs.status')}</TableHead>
                      <TableHead className="w-12"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span className="text-muted-foreground">{t('common.loading')}</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : paginatedLogs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center">
                          {t('logs.noLogs')}
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell>
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
                              <MediaTypeIcon type={log.mediaType} />
                            </div>
                          </TableCell>
                          <TableCell>
                            <div>
                              <p className="font-medium text-foreground truncate max-w-[200px]">
                                {log.fileName}
                              </p>
                              <p className="text-xs text-muted-foreground sm:hidden">
                                {log.sender}
                              </p>
                              {log.showExtraction && log.documentCategory && (
                                <div className="mt-1">
                                  <ExtractionSummaryChip
                                    category={log.documentCategory}
                                    extractedFields={log.extractedFields}
                                    locale={i18n.language}
                                    className="text-xs"
                                  />
                                </div>
                              )}
                              {log.errorMessage && (
                                <p className="text-xs text-destructive mt-0.5">
                                  {log.errorMessage}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <span className="text-muted-foreground">{log.senderName}</span>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <span className="text-muted-foreground">{log.sender}</span>
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            <span className="text-muted-foreground">
                              {formatTimestamp(log.timestamp)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={log.status} />
                          </TableCell>
                          <TableCell>
                            <Button variant="ghost" size="icon" onClick={() => handleViewDetail(log.id)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground break-words">
                    {t('logs.showing')} {(currentPage - 1) * itemsPerPage + 1} {t('logs.of')}{" "}
                    {Math.min(currentPage * itemsPerPage, filteredLogs.length)} {t('logs.of')}{" "}
                    {filteredLogs.length} {t('logs.results')}
                  </p>
                  <div className="flex gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage(currentPage - 1)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage(currentPage + 1)}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          {/* Sheet de Detalhes do Arquivo */}
          <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
            <SheetContent side="right" className="w-full max-w-full overflow-y-auto sm:max-w-lg">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  {selectedLog && <MediaTypeIcon type={selectedLog.file_type} />}
                  {t('logs.fileDetails')}
                </SheetTitle>
                <SheetDescription>
                  {t('logs.completeInfo')}
                </SheetDescription>
              </SheetHeader>

              {isLoadingDetail ? (
                <div className="flex h-40 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : selectedLog ? (
                <div className="mt-6 space-y-6">

                  {/* Status */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('logs.status')}</span>
                    <StatusBadge status={
                      selectedLog.status === 'completed' ? 'success' :
                      selectedLog.status === 'failed' ? 'error' :
                      selectedLog.status === 'skipped' ? 'skipped' : 'pending'
                    } />
                  </div>

                  <Separator />

                  {/* Arquivo */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('logs.archive')}
                    </p>
                    <div className="space-y-2">
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.fileName')}</span>
                        <span className="text-sm font-medium text-right break-all">
                          {selectedLog.file_name}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.fileType')}</span>
                        <span className="text-sm font-medium capitalize">{selectedLog.file_type}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.mime')}</span>
                        <span className="text-sm font-mono text-right">{selectedLog.mime_type || '—'}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.size')}</span>
                        <span className="text-sm font-medium">{formatBytes(selectedLog.file_size_bytes)}</span>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Remetente */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('logs.sender_section')}
                    </p>
                    <div className="space-y-2">
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.senderName')}</span>
                        <span className="text-sm font-medium">{selectedLog.sender_name || '—'}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.senderPhone')}</span>
                        <span className="text-sm font-medium">{selectedLog.sender_phone || '—'}</span>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Datas */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('logs.dates')}
                    </p>
                    <div className="space-y-2">
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.receivedAt')}</span>
                        <span className="text-sm font-medium">
                          {format(new Date(selectedLog.received_at), "dd/MM/yyyy HH:mm:ss", { locale: dateLocale })}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.processedAt')}</span>
                        <span className="text-sm font-medium">
                          {selectedLog.processed_at
                            ? format(new Date(selectedLog.processed_at), "dd/MM/yyyy HH:mm:ss", { locale: dateLocale })
                            : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Google Drive */}
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('logs.googleDrive')}
                    </p>
                    <div className="space-y-2">
                      <div className="flex justify-between gap-4">
                        <span className="text-sm text-muted-foreground shrink-0">{t('logs.fileId')}</span>
                        <span className="text-sm font-mono text-right break-all">
                          {selectedLog.google_drive_file_id || '—'}
                        </span>
                      </div>
                      {selectedLog.google_drive_url && (
                        <div className="pt-1">
                          <a
                            href={selectedLog.google_drive_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('logs.openFile')}
                          </a>
                        </div>
                      )}
                      {selectedLog.google_drive_folder_id && (
                        <div>
                          <a
                            href={`https://drive.google.com/drive/folders/${selectedLog.google_drive_folder_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('logs.openFolder')}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Erro (se houver) */}
                  {selectedLog.error_message && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-destructive">
                          {t('logs.errors')}
                        </p>
                        <p className="text-sm text-destructive bg-destructive/5 rounded-lg p-3">
                          {selectedLog.error_message}
                        </p>
                      </div>
                    </>
                  )}

                  {/* WhatsApp Message ID */}
                  {selectedLog.whatsapp_message_id && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {t('logs.whatsapp')}
                        </p>
                        <div className="flex justify-between gap-4">
                          <span className="text-sm text-muted-foreground shrink-0">{t('logs.messageId')}</span>
                          <span className="text-xs font-mono text-right break-all text-muted-foreground">
                            {selectedLog.whatsapp_message_id}
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                </div>
              ) : null}
            </SheetContent>
          </Sheet>
      </div>
    </AppLayout>
  );
}
