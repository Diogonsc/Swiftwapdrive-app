import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChartBarOutline,
  FolderOpen,
  HelpCircle,
  HomeOutline,
  Link2,
  LogOut,
  UserCircleOutline,
} from "@/lib/icons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { OVERAGE_PRICE_PER_FILE_BRL } from "@/lib/plans";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface SubscriptionSummary {
  plan: string;
  plan_name: string | null;
  monthly_file_limit: number | null;
  files_used_current_month: number | null;
}

const navItems = [
  { id: "home", labelKey: "common.home", path: "/", icon: HomeOutline },
  { id: "connections", labelKey: "nav.connections", path: "/connections", icon: Link2 },
  { id: "files", labelKey: "nav.files", path: "/files", icon: FolderOpen },
  { id: "logs", labelKey: "nav.logs", path: "/logs", icon: ChartBarOutline },
] as const;

export function MobileBottomNav() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const [plan, setPlan] = useState<SubscriptionSummary | null>(null);

  useEffect(() => {
    if (!user) return;

    const loadPlan = async () => {
      const { data } = await supabase
        .from("subscriptions")
        .select("plan, plan_name, monthly_file_limit, files_used_current_month")
        .eq("user_id", user.id)
        .maybeSingle();

      if (data) {
        setPlan(data as SubscriptionSummary);
      }
    };

    loadPlan();
  }, [user]);

  const displayName = useMemo(() => {
    const metadataName = user?.user_metadata?.full_name as string | undefined;
    if (metadataName && metadataName.trim()) return metadataName.trim();
    return user?.email?.split("@")[0] || t("common.defaultUser");
  }, [user, t]);

  const handleLogout = async () => {
    await signOut();
    toast({
      title: t("common.logoutSuccess"),
      description: t("common.logoutDescription"),
    });
    navigate("/login");
  };

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 px-1 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden">
      <div className="grid min-w-0 grid-cols-5 gap-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <Link key={item.id} to={item.path} className="min-w-0">
              <Button
                variant="ghost"
                className={cn(
                  "h-14 w-full min-w-0 flex-col gap-1 whitespace-normal rounded-xl px-0.5",
                  active && "bg-primary/10 text-primary",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="max-w-full truncate text-[10px] leading-tight">{t(item.labelKey)}</span>
              </Button>
            </Link>
          );
        })}

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" className="h-14 w-full min-w-0 flex-col gap-1 whitespace-normal rounded-xl px-0.5">
              <UserCircleOutline className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate text-[10px] leading-tight">{t("layout.mobileNav.profile")}</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="inset-x-0 w-full max-w-none max-h-[88dvh] rounded-t-2xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>{t("layout.mobileNav.profile")}</SheetTitle>
              <SheetDescription>
                {t("layout.mobileNav.profileDescription")}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-6 space-y-4">
              <div className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">{t("layout.mobileNav.name")}</p>
                <p className="font-medium">{displayName}</p>
                <p className="mt-2 text-sm text-muted-foreground">{t("layout.mobileNav.email")}</p>
                <p className="font-medium break-all">{user?.email || "-"}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">{t("layout.mobileNav.plan")}</p>
                  <Badge>{plan?.plan_name ?? t("layout.mobileNav.defaultPlan")}</Badge>
                </div>
                <Separator className="my-3" />
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("layout.mobileNav.mediaInCycle")}</span>
                    <span>
                      {plan?.files_used_current_month ?? 0} / {plan?.monthly_file_limit ?? 200}
                    </span>
                  </div>
                  {(plan?.files_used_current_month ?? 0) > (plan?.monthly_file_limit ?? 200) && (
                    <div className="flex justify-between text-amber-600">
                      <span>{t("layout.mobileNav.overage")}</span>
                      <span>
                        R$ {(((plan?.files_used_current_month ?? 0) -
                          (plan?.monthly_file_limit ?? 200)) * OVERAGE_PRICE_PER_FILE_BRL)
                          .toFixed(2).replace(".", ",")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <Button className="flex-1" variant="outline" onClick={() => navigate("/settings")}>
                    {t("nav.settings")}
                  </Button>
                  <Button className="flex-1" variant="outline" onClick={() => navigate("/help")}>
                    <HelpCircle className="mr-2 h-4 w-4" />
                    {t("nav.help")}
                  </Button>
                </div>
                <Button className="w-full" variant="destructive" onClick={handleLogout}>
                  <LogOut className="mr-2 h-4 w-4" />
                  {t("header.logout")}
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}
