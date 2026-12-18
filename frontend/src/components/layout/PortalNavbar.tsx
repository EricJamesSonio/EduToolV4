"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { useSidebar } from "@/context/SidebarContext";
import { NotificationDropdown } from "@/components/shared/NotificationDropdown";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getProfileImageUrl } from "@/utils/profile.util";
import { Menu } from "lucide-react";

const PROFILE_ROUTES: Record<string, string> = {
  student: "/student/profile",
  educator: "/educator/profile",
  admin: "/admin/profile",
  platform_owner: "/admin/profile",
};

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function PortalNavbar() {
  const { user } = useAuth();
  const { toggleMobileOpen } = useSidebar();

  const profileHref = user?.isRegistrar
    ? "/registrar/profile"
    : (PROFILE_ROUTES[user?.role ?? ""] ?? "/");

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 h-[var(--navbar-h)] border-b border-sidebar-border bg-secondary text-secondary-foreground shadow-sm">
      <div className="flex h-full items-center justify-between px-3 sm:px-6">
        {/* Left: hamburger (mobile) + logo */}
        <div className="flex min-w-0 items-center gap-1 sm:gap-3">
          <button
            onClick={toggleMobileOpen}
            className="lg:hidden flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-white/80 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Toggle sidebar"
          >
            <Menu className="h-6 w-6" />
          </button>
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3 group">
            <div className="h-9 w-9 shrink-0 rounded-xl overflow-hidden shadow-sm transition-all duration-200 group-hover:shadow-md group-hover:scale-105 sm:h-11 sm:w-11">
              <img
                src="/edutool-yellow.png"
                alt="Relief-ED logo"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="truncate font-heading font-bold text-lg tracking-tight text-white sm:text-xl">Relief-ED</span>
          </Link>
        </div>

        {/* Right: notifications + user menu */}
        <div className="flex shrink-0 items-center gap-1 text-white">
          <NotificationDropdown />

          <Link
            href={profileHref}
            className="flex min-h-10 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-white hover:bg-white/10 transition-colors outline-none"
          >
            <Avatar className="h-8 w-8 sm:h-7 sm:w-7">
              <AvatarImage src={user?.profileImage ? getProfileImageUrl(user.profileImage) : undefined} alt={user?.fullName ?? ""} />
              <AvatarFallback className="text-xs bg-white/15 text-white font-semibold">
                {user?.fullName ? getInitials(user.fullName) : "?"}
              </AvatarFallback>
            </Avatar>
            <span className="hidden sm:block font-medium max-w-[140px] truncate">
              {user?.fullName ?? "User"}
            </span>
          </Link>
        </div>
      </div>
    </nav>
  );
}