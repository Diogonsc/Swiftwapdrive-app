import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MediaTypeIcon } from "@/components/media/MediaTypeIcon";
import { Bell } from "@/lib/icons";
import { formatDistanceToNow } from "date-fns";
import { useTranslation } from "react-i18next";
import { getDateFnsLocale } from "@/i18n/dateLocale";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

const STORAGE_KEY = "swiftwapdrive_bell_last_read_v1";

type SavedFileRow = {
  id: string;
  file_name: string;
  file_type: string;
  sender_name: string | null;
  sender_phone: string | null;
  processed_at: string | null;
  uploaded_at: string | null;
  received_at: string;
  google_drive_url: string | null;
};

export function NotificationBell() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const senderLabel = useCallback(
    (row: SavedFileRow): string => {
      const n = row.sender_name?.trim();
      const p = row.sender_phone?.trim();
      if (n) return n;
      if (p) return p;
      return t("common.contact");
    },
    [t],
  );
  const [items, setItems] = useState<SavedFileRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastReadAt, setLastReadAt] = useState<string | null>(() =>
    typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null,
  );

  const loadSaved = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("media_files")
        .select(
          "id, file_name, file_type, sender_name, sender_phone, processed_at, uploaded_at, received_at, google_drive_url",
        )
        .eq("user_id", user.id)
        .eq("status", "completed")
        .order("received_at", { ascending: false })
        .limit(20);

      if (error) throw error;
      setItems((data as SavedFileRow[]) || []);

      if (typeof window !== "undefined" && !localStorage.getItem(STORAGE_KEY)) {
        const now = new Date().toISOString();
        localStorage.setItem(STORAGE_KEY, now);
        setLastReadAt(now);
      }
    } catch (e) {
      console.error("[NotificationBell]", e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    const fromLs = localStorage.getItem(STORAGE_KEY);
    if (fromLs) setLastReadAt(fromLs);
    void loadSaved();
  }, [user, loadSaved]);

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`notification_bell_${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "media_files",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadSaved();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadSaved]);

  const unreadCount = useMemo(() => {
    if (!lastReadAt) return 0;
    const t = new Date(lastReadAt).getTime();
    return items.filter((i) => {
      const ts = new Date(i.processed_at || i.uploaded_at || i.received_at).getTime();
      return ts > t;
    }).length;
  }, [items, lastReadAt]);

  const markRead = () => {
    const now = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, now);
    setLastReadAt(now);
  };

  if (!user) return null;

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) markRead();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={t("notifications.ariaLabel")}>
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-0.5 text-[10px] font-semibold text-primary-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(calc(100vw-2rem),22rem)] p-0" sideOffset={8}>
        <Card className="border-0 shadow-none">
          <CardHeader className="space-y-1 border-b bg-muted/30 px-4 py-3">
            <CardTitle className="text-base">{t("notifications.title")}</CardTitle>
            <CardDescription className="text-xs">
              {t("notifications.description")}
            </CardDescription>
          </CardHeader>
          <CardContent className="max-h-[min(60vh,20rem)] overflow-y-auto p-2">
            {loading && items.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("notifications.loading")}</p>
            ) : items.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                {t("notifications.empty")}
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {items.map((row) => {
                  const when = row.processed_at || row.uploaded_at || row.received_at;
                  const rel = formatDistanceToNow(new Date(when), { addSuffix: true, locale: getDateFnsLocale() });
                  return (
                    <li key={row.id}>
                      {row.google_drive_url ? (
                        <a
                          href={row.google_drive_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                        >
                          <MediaTypeIcon type={row.file_type} className="mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 font-medium leading-snug">{row.file_name}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {senderLabel(row)} · {rel}
                            </span>
                          </span>
                        </a>
                      ) : (
                        <div className="flex gap-3 rounded-md px-2 py-2 text-sm">
                          <MediaTypeIcon type={row.file_type} className="mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 font-medium leading-snug">{row.file_name}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {senderLabel(row)} · {rel}
                            </span>
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem asChild className="cursor-pointer rounded-none py-2.5">
          <Link to="/logs">{t("notifications.viewHistory")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
