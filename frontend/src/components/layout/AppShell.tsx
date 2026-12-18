"use client";

import { PortalNavbar } from "./PortalNavbar";
import { useSidebar } from "@/context/SidebarContext";
import { cn } from "@/lib/utils";

interface AppShellProps {
  sidebar: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  const { collapsed, isMobile } = useSidebar();

  return (
    <div className="app-no-text-cursor min-h-screen bg-background text-foreground">
      <PortalNavbar />

      {sidebar}

      <main
        className={cn(
          "pt-[var(--navbar-h)] transition-all duration-200 bg-background text-foreground overflow-x-hidden",
          isMobile ? "ml-0" : collapsed ? "ml-14" : "ml-56"
        )}
      >
        <div className="min-w-0 p-4 sm:p-6">{children}</div>
      </main>
    </div>
  );
}