import * as React from "react"
import { useTranslation } from 'react-i18next'
import {
  Activity,
  Cloud,
  FolderOpen,
  HelpCircle,
  LayoutDashboard,
  Link2,
  Settings2,
  Shield,
  Users,
} from "@/lib/icons"

import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { useIsAdmin } from "@/hooks/useIsAdmin"
import { useAuth } from "@/contexts/AuthContext"
import { supabase } from "@/integrations/supabase/client"
import logo from "@/assets/logo.png"

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation()
  const { isAdmin } = useIsAdmin()
  const { user } = useAuth()
  // Etapa 2: item Clientes só com a flag client_pages_enabled ligada.
  const [clientPagesEnabled, setClientPagesEnabled] = React.useState(false)
  React.useEffect(() => {
    if (!user) { setClientPagesEnabled(false); return }
    let cancelled = false
    supabase.from("user_settings").select("client_pages_enabled")
      .eq("user_id", user.id).maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setClientPagesEnabled(Boolean(
            (data as { client_pages_enabled?: boolean } | null)?.client_pages_enabled,
          ))
        }
      })
    return () => { cancelled = true }
  }, [user])

  const data = React.useMemo(
    () => ({
      user: {
        name: t('common.defaultUser'),
        email: "usuario@example.com",
        avatar: "",
      },
      teams: [
        {
          name: "Swiftwapdrive",
          logo: logo,
          plan: ` ${t('header.tagline')}`,
        },
      ],
    }),
    [t],
  )

  const baseNavItems = React.useMemo(
    () => [
      { title: t('nav.dashboard'), url: "/", icon: LayoutDashboard },
      { title: t('nav.connections'), url: "/connections", icon: Link2 },
      { title: t('nav.files'), url: "/files", icon: FolderOpen },
      ...(clientPagesEnabled
        ? [{ title: t('nav.clients'), url: "/clients", icon: Users }]
        : []),
      { title: t('nav.logs'), url: "/logs", icon: Activity },
      { title: t('nav.settings'), url: "/settings", icon: Settings2 },
      { title: t('nav.help'), url: "/help", icon: HelpCircle },
    ],
    [t, clientPagesEnabled],
  )

  const adminNavItem = React.useMemo(
    () => ({
      title: t('nav.admin'),
      url: "/admin",
      icon: Shield,
      items: [
        { title: t('admin.nav.dashboard'), url: "/admin" },
        { title: t('admin.nav.financial'), url: "/admin/financial" },
        { title: t('admin.nav.users'), url: "/admin/users" },
        { title: t('admin.nav.media'), url: "/admin/media" },
        { title: t('admin.nav.logs'), url: "/admin/logs" },
        { title: t('admin.nav.settings'), url: "/admin/settings" },
      ],
    }),
    [t],
  )

  const navItems = React.useMemo(
    () => (isAdmin ? [...baseNavItems, adminNavItem] : baseNavItems),
    [isAdmin, baseNavItems, adminNavItem],
  )

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher teams={data.teams} />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navItems} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={data.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
