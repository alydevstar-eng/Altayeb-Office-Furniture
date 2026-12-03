"use client";

export interface PerformancePoint {
  date: string;
  avgRating: number | null;
  customersAdded: number;
  cumulativeCustomers: number;
  performanceIndex: number;
}

export interface PerformanceSummary {
  totalCustomers: number;
  totalNotes: number;
  evalCount: number;
  avgRating: number | null;
  performanceScore: number | null;
}

export interface HrEmployeeMetric {
  id: number;
  employeeCode: string | null;
  fullName: string;
  role: string;
  roleKey: string;
  avgRating: number | null;
  evalCount: number;
  customerCount: number;
  performanceScore: number;
}

export interface TrendPoint {
  date: string;
  avgRating: number | null;
  evalCount: number;
  customersAdded: number;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function shortDate(iso: string): string {
  return iso.length >= 10 ? iso.slice(5, 10) : iso;
}

export function EmployeePerformanceCurve({
  summary,
  timeline,
}: {
  summary: PerformanceSummary;
  timeline: PerformancePoint[];
}) {
  const width = 680;
  const height = 240;
  const padX = 42;
  const padY = 26;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxAdded = Math.max(1, ...timeline.map((p) => p.customersAdded));

  const perfPoints = timeline.map((p, idx) => {
    const x =
      timeline.length === 1
        ? padX + plotW / 2
        : padX + (idx / (timeline.length - 1)) * plotW;
    const y = padY + plotH - (p.performanceIndex / 100) * plotH;
    return { x, y, point: p };
  });

  const ratingPoints = timeline
    .map((p, idx) => {
      if (p.avgRating === null) return null;
      const x =
        timeline.length === 1
          ? padX + plotW / 2
          : padX + (idx / (timeline.length - 1)) * plotW;
      const y = padY + plotH - ((p.avgRating / 5) * 100 * plotH) / 100;
      return { x, y, rating: p.avgRating, date: p.date };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const perfPath = buildSmoothPath(perfPoints.map(({ x, y }) => ({ x, y })));
  const ratingPath = buildSmoothPath(
    ratingPoints.map(({ x, y }) => ({ x, y })),
  );

  const areaPath =
    perfPoints.length >= 2
      ? `${perfPath} L ${perfPoints[perfPoints.length - 1].x} ${padY + plotH} L ${perfPoints[0].x} ${padY + plotH} Z`
      : "";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
          <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
            مؤشر الأداء العام
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {summary.performanceScore ?? 0}%
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
            متوسط التقييمات
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {summary.avgRating !== null ? `${summary.avgRating}/5` : "—"}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900">
          <div className="text-[11px] text-sky-700 dark:text-sky-300 font-semibold">
            إجمالي العملاء
          </div>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {summary.totalCustomers}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
            التقييمات / الملاحظات
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.evalCount} / {summary.totalNotes}
          </div>
        </div>
      </div>

      {timeline.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد بيانات زمنية كافية لرسم المنحنى حتى الآن (سيظهر المنحنى فور إضافة تقييمات أو عملاء).
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              منحنى تطور الأداء والعملاء والتقييمات
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                مؤشر الأداء (%)
              </span>
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                التقييم (1–5)
              </span>
              <span className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-semibold">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-500/70" />
                عملاء اليوم
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[460px] h-56 select-none"
              role="img"
              aria-label="منحنى أداء الموظف"
            >
              <defs>
                <linearGradient id="perfAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {[0, 25, 50, 75, 100].map((tick) => {
                const y = padY + plotH - (tick / 100) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={padX + plotW}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padX - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px]"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {/* Customer bars */}
              {perfPoints.map(({ x, point }) => {
                const barH = (point.customersAdded / maxAdded) * (plotH * 0.45);
                return (
                  <rect
                    key={`bar-${point.date}`}
                    x={x - 6}
                    y={padY + plotH - barH}
                    width={12}
                    height={Math.max(2, barH)}
                    rx={3}
                    className="fill-sky-500/45 dark:fill-sky-400/45"
                  >
                    <title>{`${point.date}: ${point.customersAdded} عميل مضاف`}</title>
                  </rect>
                );
              })}

              {/* Performance area & curve */}
              {areaPath && <path d={areaPath} fill="url(#perfAreaGrad)" />}
              {perfPath && (
                <path
                  d={perfPath}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              )}

              {/* Rating curve */}
              {ratingPath && (
                <path
                  d={ratingPath}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  strokeDasharray="6 3"
                  strokeLinecap="round"
                />
              )}

              {/* Points */}
              {perfPoints.map(({ x, y, point }) => (
                <g key={`pt-${point.date}`}>
                  <circle
                    cx={x}
                    cy={y}
                    r={4.5}
                    className="fill-amber-500 stroke-white dark:stroke-slate-950"
                    strokeWidth={2}
                  >
                    <title>
                      {`${point.date} | الأداء: ${point.performanceIndex}% | إجمالي العملاء: ${point.cumulativeCustomers}`}
                    </title>
                  </circle>
                  <text
                    x={x}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-slate-400 text-[9px]"
                  >
                    {shortDate(point.date)}
                  </text>
                </g>
              ))}

              {ratingPoints.map((rp) => (
                <circle
                  key={`rp-${rp.date}`}
                  cx={rp.x}
                  cy={rp.y}
                  r={4}
                  className="fill-emerald-500 stroke-white dark:stroke-slate-950"
                  strokeWidth={1.5}
                >
                  <title>{`${rp.date} | التقييم: ${rp.rating}/5`}</title>
                </circle>
              ))}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

export function HrTeamPerformanceChart({
  employees,
  trendSeries,
}: {
  employees: HrEmployeeMetric[];
  trendSeries: TrendPoint[];
}) {
  const width = 680;
  const height = 210;
  const padX = 38;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxCust = Math.max(1, ...trendSeries.map((t) => t.customersAdded));

  const trendRatingPts = trendSeries
    .map((t, i) => {
      if (t.avgRating === null) return null;
      const x =
        trendSeries.length <= 1
          ? padX + plotW / 2
          : padX + (i / (trendSeries.length - 1)) * plotW;
      const y = padY + plotH - (t.avgRating / 5) * plotH;
      return { x, y, t };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const ratingCurve = buildSmoothPath(
    trendRatingPts.map(({ x, y }) => ({ x, y })),
  );

  const topEmployees = employees.slice(0, 8);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 14-day Trend Curve */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              منحنى التقييمات والعملاء (آخر 14 يوم)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              تطور متوسط التقييم اليومي مقارنة بعدد العملاء المضافين يومياً
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              التقييم
            </span>
            <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold">
              <span className="h-2 w-2 rounded-sm bg-sky-500/70" />
              العملاء
            </span>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[420px] h-48 select-none"
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const y = padY + plotH - (star / 5) * plotH;
              return (
                <g key={star}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={padX + plotW}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padX - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px]"
                  >
                    {star}★
                  </text>
                </g>
              );
            })}

            {trendSeries.map((t, i) => {
              const x =
                trendSeries.length <= 1
                  ? padX + plotW / 2
                  : padX + (i / (trendSeries.length - 1)) * plotW;
              const barH = (t.customersAdded / maxCust) * (plotH * 0.55);
              return (
                <g key={t.date}>
                  <rect
                    x={x - 7}
                    y={padY + plotH - barH}
                    width={14}
                    height={Math.max(2, barH)}
                    rx={3}
                    className="fill-sky-500/45 dark:fill-sky-400/40"
                  >
                    <title>{`${t.date}: ${t.customersAdded} عملاء، ${t.evalCount} تقييمات`}</title>
                  </rect>
                  {i % 2 === 0 && (
                    <text
                      x={x}
                      y={height - 5}
                      textAnchor="middle"
                      className="fill-slate-400 text-[9px]"
                    >
                      {shortDate(t.date)}
                    </text>
                  )}
                </g>
              );
            })}

            {ratingCurve && (
              <path
                d={ratingCurve}
                fill="none"
                stroke="#10b981"
                strokeWidth={3}
                strokeLinecap="round"
              />
            )}

            {trendRatingPts.map(({ x, y, t }) => (
              <circle
                key={`tr-${t.date}`}
                cx={x}
                cy={y}
                r={4.5}
                className="fill-emerald-500 stroke-white dark:stroke-slate-900"
                strokeWidth={2}
              >
                <title>{`${t.date} | متوسط التقييم: ${t.avgRating}/5`}</title>
              </circle>
            ))}
          </svg>
        </div>
      </div>

      {/* Employee Performance Score Comparison */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            مؤشر الأداء المركب للموظفين (العملاء + التقييمات)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            ترتيب الموظفين بناءً على 60% متوسط التقييمات + 40% حجم العملاء
          </p>
        </div>

        {topEmployees.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            لا توجد بيانات موظفين للعرض.
          </p>
        ) : (
          <div className="space-y-2.5 pt-1">
            {topEmployees.map((emp) => (
              <div key={emp.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                      {emp.fullName}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                      {emp.role}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                    <span className="text-sky-600 dark:text-sky-400">
                      {emp.customerCount} عميل
                    </span>
                    <span className="text-amber-600 dark:text-amber-400">
                      {emp.avgRating !== null ? `${emp.avgRating}★` : "—"}
                    </span>
                    <span className="font-black text-slate-900 dark:text-white w-9 text-left">
                      {emp.performanceScore}%
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-500 via-emerald-500 to-sky-500 transition-all duration-500"
                    style={{ width: `${Math.max(4, emp.performanceScore)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
