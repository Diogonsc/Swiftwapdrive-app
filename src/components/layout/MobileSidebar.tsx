import { cn } from "@/lib/utils";
import {
  Activity,
  FolderOpen,
  HelpCircle,
  LayoutDashboard,
  Link2,
  Settings,
} from "@/lib/icons";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { SheetClose } from "@/components/ui/sheet";
import logo from "@/assets/logo.png"

interface NavItem {
  icon: typeof LayoutDashboard;
  labelKey: string;
  href: string;
  badge?: string;
}

export function MobileSidebar() {
  const { t } = useTranslation();
  const location = useLocation();

  const navItems: NavItem[] = useMemo(
    () => [
      { icon: LayoutDashboard, labelKey: "nav.dashboard", href: "/" },
      { icon: Link2, labelKey: "nav.connections", href: "/connections" },
      { icon: FolderOpen, labelKey: "nav.files", href: "/files" },
      { icon: Activity, labelKey: "nav.logs", href: "/logs", badge: "12" },
      { icon: Settings, labelKey: "nav.settings", href: "/settings" },
    ],
    [],
  );

  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-4">
        <div className="flex items-center justify-center rounded-lg">
          <img src={logo} alt={t("common.appName")} className="h-10 w-10 rounded-lg text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            {t("common.appName")}
          </h1>
          <p className="text-xs text-muted-foreground -mt-0.5">
            {t("header.tagline")}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const isActive = location.pathname === item.href;
          return (
            <SheetClose asChild key={item.href}>
              <Link
                to={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-soft"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                )}
              >
                <item.icon className={cn("h-5 w-5 shrink-0", isActive && "text-sidebar-primary")} />
                <span className="flex-1">{t(item.labelKey)}</span>
                {item.badge && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                    {item.badge}
                  </span>
                )}
              </Link>
            </SheetClose>
          );
        })}
      </nav>

      <div className="p-3">
        <div className="rounded-lg bg-sidebar-accent/50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-primary/10">
              <HelpCircle className="h-4 w-4 text-sidebar-primary" />
            </div>
            <div>
              <p className="text-sm font-medium text-sidebar-foreground">{t("layout.sidebar.helpTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("layout.sidebar.helpLink")}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
