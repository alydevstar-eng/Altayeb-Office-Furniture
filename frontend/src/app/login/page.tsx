"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, getStoredToken, setStoredAuth } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (getStoredToken()) {
      router.replace("/workspace");
    }
  }, [router]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setShake(false);

    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "بيانات الدخول غير صحيحة");
      }

      setStoredAuth(data.accessToken, data.employee);
      router.push("/workspace");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر الاتصال بخادم المصادقة"
      );
      setShake(true);
      setTimeout(() => setShake(false), 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      ref={containerRef}
      onMouseMove={handleMouseMove}
      dir="rtl"
      className="relative min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4 sm:px-6 py-12 overflow-hidden selection:bg-amber-500 selection:text-slate-950"
    >
      {/* أنيميشن مخصص للدخول والاهتزاز عند الخطأ */}
      <style jsx global>{`
        @keyframes slideUpFade {
          from {
            opacity: 0;
            transform: translateY(18px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes cardShake {
          0%, 100% {
            transform: translateX(0);
          }
          20%, 60% {
            transform: translateX(-6px);
          }
          40%, 80% {
            transform: translateX(6px);
          }
        }
        @keyframes pulseGlow {
          0%, 100% {
            opacity: 0.45;
            transform: scale(1);
          }
          50% {
            opacity: 0.75;
            transform: scale(1.06);
          }
        }
        .animate-slide-up {
          animation: slideUpFade 0.6s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .animate-slide-up-delay-1 {
          animation: slideUpFade 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.1s both;
        }
        .animate-slide-up-delay-2 {
          animation: slideUpFade 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
        }
        .animate-shake {
          animation: cardShake 0.45s ease-in-out;
        }
        .animate-pulse-glow {
          animation: pulseGlow 6s ease-in-out infinite;
        }
      `}</style>

      {/* توهج يتبع حركة المؤشر */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(550px circle at ${mousePos.x}% ${mousePos.y}%, rgba(245, 158, 11, 0.13), transparent 65%)`,
        }}
      />

      {/* شبكة خلفية معمارية */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* كرات إضاءة محيطية */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl animate-pulse-glow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-amber-600/10 blur-3xl animate-pulse-glow"
      />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* الجانب الأيمن: القصة والترحيب */}
        <div className="lg:col-span-6 space-y-6 animate-slide-up">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-amber-400 transition group"
          >
            <svg
              className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"
              />
            </svg>
            <span>العودة إلى البوابة الرئيسية</span>
          </Link>

          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-14 w-14 rounded-2xl object-contain bg-white p-1 shadow-lg"
            />
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                بوابة العمل الداخلية
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white">
                شركة الطيب للأثاث المكتبي
              </h2>
            </div>
          </div>

          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            أهلاً بك في مساحة عملك. بمجرد تسجيل الدخول، يقوم النظام بتجهيز
            أدواتك وصلاحياتك تلقائياً لتتابع مهامك وعملاءك بكل سلاسة ودقة.
          </p>

          {/* بطاقة توضيحية مصغرة */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 space-y-3 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-400">
                توجيه ذكي حسب الصلاحية
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                جلسة مشفّرة
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              سواء كنت ضمن الإدارة العامة، الموارد البشرية، إدارة المبيعات، أو
              فريق السيلز — ستجد لوحة التحكم الخاصة بك جاهزة فور التحقق من
              حسابك.
            </p>
          </div>
        </div>

        {/* الجانب الأيسر: بطاقة تسجيل الدخول */}
        <section
          className={`lg:col-span-6 animate-slide-up-delay-1 ${
            shake ? "animate-shake" : ""
          }`}
        >
          <div className="relative rounded-3xl bg-slate-900/85 border border-white/15 p-7 sm:p-10 shadow-2xl backdrop-blur-xl">
            <div className="mb-7">
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                تسجيل دخول الموظفين
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
                أدخل اسم المستخدم وكلمة المرور المعتمدة للوصول إلى مساحة العمل
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <AlertBanner
                  type="error"
                  message={error}
                  onDismiss={() => setError(null)}
                />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* اسم المستخدم */}
              <div className="space-y-1.5">
                <label
                  htmlFor="username"
                  className="block text-xs font-bold text-slate-300"
                >
                  اسم المستخدم
                </label>
                <div className="relative group">
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-slate-400 group-focus-within:text-amber-400 transition-colors">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.8}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                      />
                    </svg>
                  </span>
                  <input
                    id="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="أدخل اسم المستخدم"
                    required
                    disabled={loading}
                    className="w-full pr-11 pl-4 py-3.5 border border-white/15 bg-slate-950/80 text-white placeholder:text-slate-500 rounded-2xl text-sm transition-all duration-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25 disabled:opacity-60"
                  />
                </div>
              </div>

              {/* كلمة المرور */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-bold text-slate-300"
                  >
                    كلمة المرور
                  </label>
                  {capsLockOn && (
                    <span className="text-[11px] font-semibold text-amber-400">
                      تنبيه: مفتاح Caps Lock مفعّل
                    </span>
                  )}
                </div>

                <div className="relative group">
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-slate-400 group-focus-within:text-amber-400 transition-colors">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.8}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                      />
                    </svg>
                  </span>

                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) =>
                      setCapsLockOn(e.getModifierState("CapsLock"))
                    }
                    placeholder="أدخل كلمة المرور"
                    required
                    disabled={loading}
                    className="w-full pr-11 pl-12 py-3.5 border border-white/15 bg-slate-950/80 text-white placeholder:text-slate-500 rounded-2xl text-sm transition-all duration-200 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25 disabled:opacity-60"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                    }
                    className="absolute inset-y-0 left-3 flex items-center px-1.5 text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"
                        />
                      </svg>
                    ) : (
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.8}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* زر الدخول */}
              <button
                type="submit"
                disabled={loading}
                className="group relative w-full py-4 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm sm:text-base transition-all duration-300 shadow-lg shadow-amber-500/20 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-2.5"
              >
                {loading ? (
                  <>
                    <span className="w-5 h-5 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                    <span>جاري التحقق من البيانات...</span>
                  </>
                ) : (
                  <>
                    <span>دخول إلى مساحة العمل</span>
                    <svg
                      className="w-5 h-5 transition-transform duration-300 group-hover:-translate-x-1"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                      />
                    </svg>
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-white/10 text-center text-xs text-slate-500">
              في حال فقدان بيانات الدخول، يُرجى التواصل مع إدارة الموارد البشرية.
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}