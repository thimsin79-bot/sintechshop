"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { NAV_SECTIONS } from "@/lib/navigation";
import { useAuth } from "@/lib/auth";
import { useCompany } from "@/lib/company";
import { cn, initials } from "@/lib/utils";

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export function Sidebar({ open, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { profile } = useCompany();

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <aside
      id="app-sidebar"
      aria-label="Sidebar"
      className={cn(
        "w-64 shrink-0 bg-slate-950/95 border-r border-slate-800 flex-col shadow-xl z-40 backdrop-blur-md",
        open ? "flex fixed inset-y-0 left-0 lg:static" : "hidden lg:flex",
      )}
    >
      <div className="p-5 border-b border-slate-800">
        <div className="flex items-center gap-3">
          {profile.logo ? (
            <img
              src={profile.logo}
              alt={`${profile.name} logo`}
              className="w-10 h-10 rounded-xl object-contain bg-slate-900 border border-slate-800"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-white shadow-lg shadow-brand-500/30">
              <i className="fas fa-laptop text-lg" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-bold text-lg leading-tight text-white truncate">
              {profile.name}
            </h1>
            <p className="text-xs text-slate-400">Inventory System</p>
          </div>
          <button
            type="button"
            onClick={onNavigate}
            className="ml-auto p-2 text-slate-400 hover:text-slate-200 lg:hidden"
            aria-label="Close navigation"
          >
            <i className="fas fa-times" />
          </button>
        </div>
      </div>

      <nav
        aria-label="Primary"
        className="flex-1 overflow-y-auto py-4 px-3 space-y-1"
      >
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="px-3 text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2 mt-4 first:mt-0">
              {section.label}
            </p>
            {section.items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "sidebar-link flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                    active ? "active" : "text-slate-300 hover:text-white",
                  )}
                >
                  <i className={`fas ${item.icon} w-5 text-center`} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-brand-600/25 text-brand-400 border border-brand-500/30 flex items-center justify-center font-semibold text-sm">
            {initials(user?.name ?? "Admin User")}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-200 truncate">
              {user?.name ?? "Admin User"}
            </p>
            <p className="text-xs text-slate-400 truncate" title={user?.role}>
              {user?.username ?? "admin"}
            </p>
          </div>
          <button
            type="button"
            className="text-slate-400 hover:text-rose-400 transition"
            title="Logout"
            aria-label="Log out"
            onClick={handleLogout}
          >
            <i className="fas fa-sign-out-alt" />
          </button>
        </div>
      </div>
    </aside>
  );
}
