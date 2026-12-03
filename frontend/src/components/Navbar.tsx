"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
} from "@/lib/api";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    const sync = () => setEmployee(getStoredEmployee());
    sync();
    window.addEventListener("altayeb-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("altayeb-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  function handleLogout() {
    clearStoredAuth();
    setEmployee(null);
    router.push("/login");
  }

  return (
    <nav className="sticky top-0 z-50 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="شركة الطيب للأثاث المكتبي"
            className="h-9 w-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
          />
          <div>
            <div className="font-bold text-base leading-tight">
              الطيب للأثاث المكتبي
            </div>
            <div className="text-[11px] text-slate-400">
              Altayeb Office Furniture
            </div>
          </div>
        </Link>

        <div className="hidden md:flex items-center gap-6 text-sm">
          <Link
            href="/"
            className={`hover:text-amber-400 transition ${
              pathname === "/" ? "text-amber-400 font-semibold" : "text-slate-200"
            }`}
          >
            الرئيسية
          </Link>
          <Link
            href="/workspace"
            className={`hover:text-amber-400 transition ${
              pathname === "/workspace"
                ? "text-amber-400 font-semibold"
                : "text-slate-200"
            }`}
          >
            مساحة عمل الموظف
          </Link>
        </div>

        <div className="flex items-center gap-3">
          {employee ? (
            <>
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-xs font-semibold text-amber-300">
                  {employee.fullName}
                </span>
                <span className="text-[11px] text-slate-400">
                  {employee.role}
                </span>
              </div>
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-600/90 text-xs font-medium transition border border-slate-700"
              >
                تسجيل الخروج
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
            >
              تسجيل دخول الموظفين
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
