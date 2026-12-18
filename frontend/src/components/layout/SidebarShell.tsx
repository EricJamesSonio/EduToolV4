"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSidebar } from "@/context/SidebarContext";
import { useNavigationGuardOptional } from "@/context/NavigationGuardContext";
import type { LucideIcon } from "lucide-react";
import { toAdminPath } from "@/utils/registrar-access.util";


export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

interface SidebarShellProps {
  header: React.ReactNode;
  groups: NavGroup[];
  footer?: React.ReactNode;
  className?: string;
}

function useIsActive(href: string, exact?: boolean) {
  const pathname = toAdminPath(usePathname());
  const target = toAdminPath(href);
  if (exact) return pathname === target;
  return pathname === target || pathname.startsWith(target + "/");
}

function NavLink({
  item,
  collapsed,
}: {
  item: NavItem;
  collapsed: boolean;
}) {
  const isActive = useIsActive(item.href, item.exact);
  const guard = useNavigationGuardOptional();
  const { isMobile, setMobileOpen } = useSidebar();
  const Icon = item.icon;

  // Bigger rows on phones (the drawer), original compact rows on desktop.
  const base =
    "flex items-center gap-3 rounded-md px-3 py-3 text-base font-medium transition-colors lg:py-2 lg:text-sm";

  const stateStyles = isActive
    ? "bg-muted text-foreground"
    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground";

  // Close the phone drawer on every tap. When a NavigationGuardProvider is
  // mounted above us (e.g. inside the admin layout), route the click through
  // it so pages with unsaved in-progress state (like the Data Seeder) get a
  // chance to confirm before we navigate away.
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isMobile) setMobileOpen(false);
    if (guard) {
      e.preventDefault();
      guard.requestNavigation(item.href);
    }
  };

  const linkContent = (
    <Link
      href={item.href}
      onClick={handleClick}
      className={cn(base, stateStyles, collapsed && "justify-center px-2")}
    >
      <Icon
        className={cn(
          "h-5 w-5 shrink-0 lg:h-4 lg:w-4",
          isActive ? "text-foreground" : "text-muted-foreground"
        )}
      />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger>
          {linkContent}
        </TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return linkContent;
}

export function SidebarShell({
  header,
  groups,
  footer,
  className,
}: SidebarShellProps) {
  const { collapsed, setCollapsed, isMobileOpen, setMobileOpen, isMobile } = useSidebar();

  const sidebarContent = (
    <aside
      className={cn(
        "flex flex-col border-r",
        "bg-card text-foreground border-border",
        "transition-all duration-200",
        isMobile
          ? "fixed left-0 top-[var(--navbar-h)] bottom-0 z-40 w-72 max-w-[85vw] shadow-xl"
          : cn(
              "fixed left-0 top-[var(--navbar-h)] bottom-0 z-40",
              collapsed ? "w-14" : "w-56"
            ),
        isMobile && !isMobileOpen && "-translate-x-full",
        isMobile && isMobileOpen && "translate-x-0",
        !isMobile && "translate-x-0",
        className
      )}
    >
      {/* Header */}
      <div className={cn(
        "border-b border-border px-4 py-3 flex items-center gap-2",
        isMobile ? "flex" : collapsed ? "hidden" : "flex"
      )}>
        <div className="flex-1 min-w-0">
          {header}
        </div>
        {isMobile && (
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Header when collapsed on desktop */}
      {!isMobile && collapsed && (
        <div className="border-b border-border" />
      )}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-2 space-y-4">
        {groups.map((group, gi) => (
          <div key={gi} className="space-y-1">
            {group.label && (isMobile || !collapsed) && (
              <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground not-interactive">
                {group.label}
              </p>
            )}

            {group.items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                collapsed={collapsed && !isMobile}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* Footer */}
      {footer && (
        <div
          className={cn(
            "border-t border-border p-2",
            collapsed && !isMobile && "flex justify-center"
          )}
        >
          {footer}
        </div>
      )}

      {/* Collapse toggle — desktop only */}
      {!isMobile && (
        <div className="border-t border-border p-2">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm",
              "bg-muted text-foreground hover:bg-muted/80 transition-colors",
              collapsed && "justify-center px-2"
            )}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      )}
    </aside>
  );

  return (
    <TooltipProvider>
      {/* Mobile backdrop */}
      {isMobile && isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {sidebarContent}
    </TooltipProvider>
  );
}