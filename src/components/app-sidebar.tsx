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
import logo from "@/assets/logo.png"

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation()
  const { isAdmin } = useIsAdmin()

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
      { title: t('nav.logs'), url: "/logs", icon: Activity },
      { title: t('nav.settings'), url: "/settings", icon: Settings2 },
      { title: t('nav.help'), url: "/help", icon: HelpCircle },
    ],
    [t],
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
