import { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppSidebar } from "@/components/app-sidebar";
import { InstallBanner } from "@/components/pwa/InstallBanner";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { LanguageToggle } from '@/components/LanguageToggle'
import { ModeToggle } from "@/components/mode-toogle";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { Settings, ShieldCheck } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import logo from "@/assets/logo.png";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { t } = useTranslation();
  const { isAdmin } = useIsAdmin();

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-40 flex h-14 min-w-0 shrink-0 items-center gap-2 overflow-x-clip border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:h-16 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
            <Separator orientation="vertical" className="mr-2 hidden h-4 md:block" />
            <Link to="/" className="flex min-w-0 items-center gap-2">
              <div className="flex shrink-0 items-center justify-center rounded-lg">
                <img
                  src={logo}
                  alt={t("common.appName")}
                  className="h-6 w-6 rounded-lg text-primary-foreground"
                />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold tracking-tight text-foreground sm:text-lg">
                  {t("common.appName")}
                </h1>
                <p className="hidden text-xs text-muted-foreground -mt-0.5 sm:block">
                  {t("header.tagline")}
                </p>
              </div>
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            {isAdmin && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link to="/admin">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("layout.adminPanel")}
                      >
                        <ShieldCheck className="h-5 w-5" />
                      </Button>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t("layout.adminPanel")}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            <NotificationBell />
            <LanguageToggle />
            <ModeToggle />
            <Link to="/settings" className="hidden md:inline-flex">
              <Button variant="ghost" size="icon">
                <Settings className="h-5 w-5" />
              </Button>
            </Link>
          </div>
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-x-clip p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-4 md:pb-6">
          <InstallBanner />
          {children}
        </div>
        <MobileBottomNav />
      </SidebarInset>
    </SidebarProvider>
  );
}
