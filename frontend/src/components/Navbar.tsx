"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, LogIn, LogOut, RefreshCw, User } from "lucide-react";
import { UserProfile, checkHealth, clearSession, getStoredUser } from "@/lib/api";

export default function Navbar() {
  const pathname = usePathname();
  const [apiState, setApiState] = useState<"checking" | "online" | "offline">("checking");
  const [user, setUser] = useState<UserProfile | null>(null);

  const pingHealth = () => {
    setApiState("checking");
    checkHealth().then(() => setApiState("online")).catch(() => setApiState("offline"));
  };

  useEffect(() => {
    pingHealth();
    const syncUser = () => setUser(getStoredUser());
    syncUser();
    window.addEventListener("kriplo-auth-change", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("kriplo-auth-change", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  const isInternalRoute =
    pathname.startsWith("/adminparth") ||
    pathname.startsWith("/providerdetails") ||
    pathname.startsWith("/profile");

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-navy text-white flex items-center justify-center font-head font-extrabold text-sm">K</span>
          <span className="font-head font-extrabold text-lg tracking-tight text-navy">
            Kriplo<span className="text-tealbrand">.</span>
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          {isInternalRoute && (
            <Link
              href="/"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-navy inline-flex items-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Kriplo
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <Link
                href="/profile"
                className="px-3 py-1.5 rounded-full bg-tealbrand-soft border border-tealbrand/30 text-xs font-semibold text-tealbrand-ink hover:bg-tealbrand-pill inline-flex items-center gap-1.5 transition"
              >
                <User className="w-3.5 h-3.5" />
                <span className="max-w-[110px] truncate">{user.full_name || user.phone}</span>
              </Link>
              <button
                onClick={() => {
                  if (window.confirm("Log out of your Kriplo account?")) clearSession();
                }}
                title="Logout"
                className="p-1.5 rounded-full border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/profile"
              className="px-3.5 py-1.5 rounded-full bg-navy hover:bg-navy-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <LogIn className="w-3.5 h-3.5" /> Login
            </Link>
          )}

          <div className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50">
            <span className={`w-2 h-2 rounded-full ${apiState === "online" ? "bg-emerald-500" : apiState === "offline" ? "bg-red-500" : "bg-amber-400"}`} />
            <span className="text-slate-600">{apiState === "online" ? "Live" : apiState === "offline" ? "Offline" : "..."}</span>
          </div>
        </div>
      </div>

      {apiState === "offline" && (
        <div className="bg-amber-50 border-t border-amber-200 text-amber-900 text-xs py-2 px-4 flex items-center justify-center gap-3">
          <span>Unable to reach Kriplo right now. Check your internet connection.</span>
          <button
            onClick={pingHealth}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-900 text-white font-semibold hover:bg-amber-800 transition"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}
    </header>
  );
}
