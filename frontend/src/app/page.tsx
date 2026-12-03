"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getStoredToken } from "@/lib/api";

interface StoryChapter {
  id: string;
  step: string;
  role: string;
  headline: string;
  story: string;
  dailyHighlights: string[];
  accent: string;
  icon: React.ReactNode;
}

const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: "gm",
    step: "الفصل الأول",
    role: "المدير العام",
    headline: "الرؤية الشاملة وقيادة الدفة",
    story:
      "من اللحظة الأولى لبداية اليوم، يرى المدير العام الصورة الكاملة أمامه بوضوح: حركة المبيعات، كفاءة الفرق، وسلامة المنظومة في مكان واحد لاتخاذ القرار بثقة.",
    dailyHighlights: [
      "إدارة شاملة للموظفين والعملاء والوسائط",
      "مراقبة لحظية لأداء النظام والتقارير التنفيذية",
      "ضبط الصلاحيات والحوكمة عبر جميع الأقسام",
    ],
    accent: "from-amber-500/20 to-orange-500/10 border-amber-500/30",
    icon: (
      <svg className="w-6 h-6 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5" />
      </svg>
    ),
  },
  {
    id: "hr",
    step: "الفصل الثاني",
    role: "الموارد البشرية",
    headline: "بناء الفريق وتنظيم الكفاءات",
    story:
      "كل نجاح يبدأ بالإنسان؛ هنا تُدار رحلة كل موظف في شركة الطيب منذ انضمامه، وتُنظَّم ملفاته وصلاحياته بدقة تضمن بيئة عمل مستقرة ومنتجة.",
    dailyHighlights: [
      "تسجيل الموظفين الجدد وتحديث ملفاتهم الوظيفية",
      "إدارة المستندات والمرفقات الرسمية بأمان",
      "تحديد الأدوار والصلاحيات بدقة لكل عضو في الفريق",
    ],
    accent: "from-emerald-500/20 to-teal-500/10 border-emerald-500/30",
    icon: (
      <svg className="w-6 h-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
      </svg>
    ),
  },
  {
    id: "sales-manager",
    step: "الفصل الثالث",
    role: "مدير المبيعات",
    headline: "قراءة الأرقام وتوجيه الفرص",
    story:
      "وسط حركة السوق المتسارعة، يتابع مدير المبيعات نبض الصفقات والملخصات اليومية، ويعيد توزيع العملاء بمرونة حتى لا تضيع فرصة واحدة.",
    dailyHighlights: [
      "تحليل أداء فريق المبيعات والملخصات اليومية",
      "إعادة توزيع ونقل العملاء بين الموظفين بانسيابية",
      "متابعة معدلات الإغلاق وتحقيق المستهدفات",
    ],
    accent: "from-sky-500/20 to-blue-500/10 border-sky-500/30",
    icon: (
      <svg className="w-6 h-6 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
      </svg>
    ),
  },
  {
    id: "sales",
    step: "الفصل الرابع",
    role: "فريق السيلز",
    headline: "الواجهة الأولى وثقة العملاء",
    story:
      "هنا تبدأ العلاقة الحقيقية مع العميل؛ من أول مكالمة واستفسار عن تجهيز مكتب جديد، إلى تدوين كل تفصيلة ومتابعة الحالة خطوة بخطوة حتى التسليم.",
    dailyHighlights: [
      "تسجيل بيانات العملاء الجدد ومتابعة مراحلهم",
      "تدوين الملاحظات اليومية وتحديث حالة كل تواصل",
      "سرعة الوصول إلى سجل العميل لتقديم تجربة راقية",
    ],
    accent: "from-purple-500/20 to-fuchsia-500/10 border-purple-500/30",
    icon: (
      <svg className="w-6 h-6 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155" />
      </svg>
    ),
  },
];

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "استقبال العميل وفهم المساحة",
    desc: "توثيق احتياجات العميل من الأثاث المكتبي وتفاصيل شركته منذ اللحظة الأولى.",
  },
  {
    number: "02",
    title: "المتابعة الذكية وتنسيق الفريق",
    desc: "توزيع المهام ومتابعة التحديثات اليومية بين السيلز ومدير المبيعات دون أي تشتت.",
  },
  {
    number: "03",
    title: "رؤية إدارية دقيقة وقرارات أسرع",
    desc: "تحويل البيانات اليومية إلى مؤشرات واضحة تدعم نمو شركة الطيب واستدامة جودتها.",
  },
];

export default function Home() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [activeChapter, setActiveChapter] = useState<string>("gm");
  const [mousePos, setMousePos] = useState({ x: 50, y: 30 });
  const [visibleSections, setVisibleSections] = useState<Record<string, boolean>>({});
  const heroRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (getStoredToken()) {
      router.replace("/workspace");
      return;
    }
    setChecked(true);
  }, [router]);

  // مراقب الظهور التدريجي عند التمرير (Scroll Reveal)
  useEffect(() => {
    if (!checked) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute("data-reveal");
            if (id) {
              setVisibleSections((prev) => ({ ...prev, [id]: true }));
            }
          }
        });
      },
      { threshold: 0.14 }
    );

    const elements = document.querySelectorAll("[data-reveal]");
    elements.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [checked]);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  if (!checked) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-slate-950 flex flex-col items-center justify-center px-4 text-center relative overflow-hidden"
      >
        <div className="absolute w-72 h-72 rounded-full bg-amber-500/10 blur-3xl animate-pulse" />
        <div className="relative flex flex-col items-center gap-4">
          <div className="relative w-14 h-14 flex items-center justify-center">
            <span className="absolute inset-0 rounded-2xl border-2 border-amber-500/30 animate-ping" />
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="w-11 h-11 rounded-2xl object-contain bg-white p-1"
            />
          </div>
          <p className="text-sm font-medium text-slate-300 tracking-wide">
            جاري تجهيز مساحة عملك في شركة الطيب...
          </p>
        </div>
      </main>
    );
  }

  const selectedChapter =
    STORY_CHAPTERS.find((c) => c.id === activeChapter) || STORY_CHAPTERS[0];

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 text-slate-100 selection:bg-amber-500 selection:text-slate-950 overflow-x-hidden"
    >
      {/* أنيميشن مخصص خفيف للخطوط والنبض */}
      <style jsx global>{`
        @keyframes floatSlow {
          0%, 100% {
            transform: translateY(0px) rotate(0deg);
          }
          50% {
            transform: translateY(-12px) rotate(1.5deg);
          }
        }
        @keyframes shimmerLine {
          0% {
            transform: translateX(100%);
          }
          100% {
            transform: translateX(-100%);
          }
        }
        .animate-float-slow {
          animation: floatSlow 7s ease-in-out infinite;
        }
        .animate-float-delayed {
          animation: floatSlow 9s ease-in-out 2s infinite;
        }
      `}</style>

      {/* شريط علوي عائم أنيق */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-slate-950/75 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="w-9 h-9 rounded-xl object-contain bg-white p-0.5 shadow-lg"
            />
            <div>
              <div className="text-sm font-extrabold text-white leading-none">
                الطيب للأثاث المكتبي
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                بوابة العمل الداخلية
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-300">
            <a href="#story" className="hover:text-amber-400 transition">
              قصتنا في العمل
            </a>
            <a href="#chapters" className="hover:text-amber-400 transition">
              فصول الفريق
            </a>
            <a href="#journey" className="hover:text-amber-400 transition">
              كيف تسير الرحلة
            </a>
          </nav>

          <Link
            href="/login"
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm transition-all duration-200 shadow-md shadow-amber-500/20 hover:scale-[1.03] active:scale-[0.98]"
          >
            دخول الموظفين
          </Link>
        </div>
      </header>

      {/* الفصل الافتتاحي: Hero التفاعلي */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        className="relative py-20 md:py-28 px-4 sm:px-6 border-b border-white/10 overflow-hidden"
      >
        {/* إضاءة تتبع حركة المؤشر */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(600px circle at ${mousePos.x}% ${mousePos.y}%, rgba(245, 158, 11, 0.14), transparent 65%)`,
          }}
        />

        {/* شبكة هندسية معمارية في الخلفية */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        <div className="relative max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* النص القصصي الرئيسي */}
          <div className="lg:col-span-7 space-y-7">
            <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400" />
              </span>
              حكاية التنظيم والإتقان في كل مساحة عمل
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black leading-[1.18] tracking-tight text-white">
              في شركة{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-l from-amber-300 via-amber-400 to-amber-500">
                الطيب
              </span>
              <br />
              نصنع بيئات العمل، ونُديرها بشغف.
            </h1>

            <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-2xl">
              خلف كل مكتب أنيق ومساحة عمل ملهمة نقدمها لعملائنا، يقف فريق متناغم
              يعمل بدقة. هذه المنصة هي قلب التشغيل اليومي الذي يجمع الإدارة،
              الموارد البشرية، وفريق المبيعات في قصة نجاح واحدة.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/login"
                className="group relative inline-flex items-center gap-2.5 px-7 py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm sm:text-base transition-all duration-300 shadow-xl shadow-amber-500/25 hover:-translate-y-0.5"
              >
                <span>ابدأ يومك وسجّل الدخول</span>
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
              </Link>

              <a
                href="#chapters"
                className="inline-flex items-center gap-2 px-6 py-4 rounded-2xl bg-white/5 hover:bg-white/10 text-slate-200 font-bold text-sm border border-white/10 transition-all duration-200"
              >
                اكتشف دورك في القصة
              </a>
            </div>
          </div>

          {/* بطاقة بصرية متحركة تمثل نبض المنصة */}
          <div className="lg:col-span-5 relative">
            <div className="animate-float-slow relative rounded-3xl bg-gradient-to-b from-slate-900 to-slate-900/70 border border-white/15 p-6 sm:p-7 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between pb-5 border-b border-white/10">
                <div>
                  <span className="text-xs text-amber-400 font-bold">
                    منظومة الطيب الموحدة
                  </span>
                  <h2 className="text-lg font-extrabold text-white mt-0.5">
                    يوم عمل متكامل في مكان واحد
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  متصل ومؤمّن
                </span>
              </div>

              <div className="space-y-3.5 my-6">
                {[
                  {
                    label: "متابعة العملاء والصفقات",
                    status: "تحديث لحظي",
                    bar: "w-11/12",
                  },
                  {
                    label: "توزيع المهام وصلاحيات الفريق",
                    status: "مرونة كاملة",
                    bar: "w-4/5",
                  },
                  {
                    label: "تقارير الأداء والموارد البشرية",
                    status: "دقة عالية",
                    bar: "w-full",
                  },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-amber-400/30 transition"
                  >
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-bold text-slate-200">
                        {item.label}
                      </span>
                      <span className="text-amber-400 font-semibold">
                        {item.status}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${item.bar} rounded-full bg-gradient-to-l from-amber-400 to-amber-600`}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 text-center">
                <div className="p-3 rounded-2xl bg-slate-950/70 border border-white/5">
                  <div className="text-xl font-black text-amber-400">4</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    مسارات وظيفية
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-950/70 border border-white/5">
                  <div className="text-xl font-black text-white">100%</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    تكامل البيانات
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-950/70 border border-white/5">
                  <div className="text-xl font-black text-emerald-400">24/7</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    جاهزية النظام
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* القسم القصصي: فلسفة المكان */}
      <section
        id="story"
        data-reveal="story"
        className={`max-w-5xl mx-auto px-4 sm:px-6 py-20 transition-all duration-700 ${
          visibleSections["story"]
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-8"
        }`}
      >
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/20 border border-white/10 p-8 sm:p-12 relative overflow-hidden">
          <div className="max-w-3xl space-y-5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
              لماذا صُممت هذه البوابة؟
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-white leading-snug">
              لأن الجودة التي نعد بها عملاءنا تبدأ من وضوح أدواتنا الداخلية
            </h2>
            <p className="text-slate-300 text-base leading-relaxed">
              في شركة الطيب للأثاث المكتبي، نؤمن أن كل عميل يبحث عن مساحة عمل
              تعكس طموحه. ولكي نمنحه هذه التجربة دون تأخير أو ارتباك، جمعنا
              كل خيوط العمل في منصة واحدة: من تسجيل بيانات الموظفين وصلاحياتهم،
              إلى متابعة كل عميل منذ أول اتصال وحتى إتمام التوريد والتركيب.
            </p>
          </div>
        </div>
      </section>

      {/* فصول القصة التفاعلية حسب الدور الوظيفي */}
      <section
        id="chapters"
        data-reveal="chapters"
        className={`max-w-6xl mx-auto px-4 sm:px-6 py-12 transition-all duration-700 ${
          visibleSections["chapters"]
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-8"
        }`}
      >
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
          <span className="text-xs font-bold text-amber-400">
            أبطال القصة اليومية
          </span>
          <h2 className="text-2xl sm:text-4xl font-black text-white">
            لكل دور فصلٌ يصنع الفارق
          </h2>
          <p className="text-sm sm:text-base text-slate-400">
            اختر أي دور وظيفي لتستكشف دوره داخل المنظومة وكيف تتكامل صلاحياته
            مع بقية الفريق
          </p>
        </div>

        {/* أزرار التنقل التفاعلية بين الفصول */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
          {STORY_CHAPTERS.map((chapter) => {
            const isSelected = chapter.id === activeChapter;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => setActiveChapter(chapter.id)}
                className={`text-right p-4 sm:p-5 rounded-2xl border transition-all duration-300 cursor-pointer ${
                  isSelected
                    ? "bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/10 -translate-y-1"
                    : "bg-slate-900/70 border-white/10 hover:border-white/25 hover:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-amber-400">
                    {chapter.step}
                  </span>
                  {chapter.icon}
                </div>
                <div className="font-extrabold text-base text-white">
                  {chapter.role}
                </div>
                <div className="text-xs text-slate-400 mt-1 line-clamp-1">
                  {chapter.headline}
                </div>
              </button>
            );
          })}
        </div>

        {/* عرض تفاصيل الفصل المختار بأنيميشن ناعم */}
        <div
          key={selectedChapter.id}
          className={`rounded-3xl bg-gradient-to-br ${selectedChapter.accent} bg-slate-900/90 border p-7 sm:p-10 transition-all duration-500 animate-[fadeIn_0.4s_ease-out]`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-bold text-white">
                <span>{selectedChapter.step}</span>
                <span>•</span>
                <span className="text-amber-300">{selectedChapter.role}</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-black text-white">
                {selectedChapter.headline}
              </h3>

              <p className="text-slate-200 text-base leading-relaxed">
                {selectedChapter.story}
              </p>
            </div>

            <div className="lg:col-span-5 bg-slate-950/70 rounded-2xl p-6 border border-white/10 space-y-3.5">
              <div className="text-xs font-extrabold text-amber-400 mb-2">
                أبرز الصلاحيات والمهام في مساحة العمل:
              </div>
              {selectedChapter.dailyHighlights.map((point, index) => (
                <div
                  key={index}
                  className="flex items-start gap-3 text-sm text-slate-200"
                >
                  <span className="mt-1 w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold shrink-0">
                    ✓
                  </span>
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* رحلة العمل اليومية في 3 خطوات */}
      <section
        id="journey"
        data-reveal="journey"
        className={`max-w-6xl mx-auto px-4 sm:px-6 py-20 transition-all duration-700 ${
          visibleSections["journey"]
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-8"
        }`}
      >
        <div className="mb-12">
          <span className="text-xs font-bold text-amber-400">
            إيقاع العمل اليومي
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
            كيف تتحول الفكرة إلى صفقة ناجحة داخل المنصة؟
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {WORKFLOW_STEPS.map((item, idx) => (
            <div
              key={item.number}
              style={{ transitionDelay: `${idx * 120}ms` }}
              className="group relative rounded-3xl bg-slate-900/80 border border-white/10 p-7 hover:border-amber-400/40 hover:-translate-y-1.5 transition-all duration-300"
            >
              <div className="text-4xl font-black text-amber-500/25 group-hover:text-amber-400/50 transition-colors mb-4">
                {item.number}
              </div>
              <h3 className="text-lg font-extrabold text-white mb-2">
                {item.title}
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* الخاتمة ودعوة الدخول */}
      <section
        data-reveal="cta"
        className={`max-w-5xl mx-auto px-4 sm:px-6 pb-20 transition-all duration-700 ${
          visibleSections["cta"]
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-8"
        }`}
      >
        <div className="relative rounded-3xl bg-gradient-to-l from-amber-500 to-amber-600 p-8 sm:p-12 text-slate-950 overflow-hidden shadow-2xl shadow-amber-500/15">
          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl sm:text-3xl font-black">
                جاهز لمتابعة مهامك اليوم؟
              </h2>
              <p className="text-slate-900/85 font-medium text-sm sm:text-base">
                سجّل دخولك بحسابك الوظيفي في شركة الطيب للأثاث المكتبي وانتقل
                مباشرة إلى لوحة التحكم الخاصة بصلاحياتك.
              </p>
            </div>

            <Link
              href="/login"
              className="shrink-0 px-7 py-4 rounded-2xl bg-slate-950 hover:bg-slate-900 text-white font-extrabold text-sm sm:text-base transition-transform duration-200 hover:scale-105 shadow-xl"
            >
              الانتقال إلى تسجيل الدخول
            </Link>
          </div>
        </div>
      </section>

      {/* تذييل الصفحة */}
      <footer className="border-t border-white/10 py-8 px-4 sm:px-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} شركة الطيب للأثاث المكتبي — جميع الحقوق
        محفوظة لبوابة العمل الداخلية.
      </footer>
    </main>
  );
}