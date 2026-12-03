"use client";

import { useEffect, useState } from "react";
import { getStoredEmployee } from "@/lib/api";

export function PrintHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const [nowStr, setNowStr] = useState("");
  const [printedBy, setPrintedBy] = useState("");

  useEffect(() => {
    setNowStr(new Date().toLocaleString("ar-EG"));
    const user = getStoredEmployee();
    if (user?.fullName) setPrintedBy(user.fullName);
  }, []);

  return (
    <div className="print-header hidden print:flex items-center justify-between border-b-2 border-slate-900 pb-4 mb-6">
      <div className="flex items-center gap-3">
        <img
          src="/logo.png"
          alt="شركة الطيب للأثاث المكتبي"
          className="h-12 w-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
        />
        <div>
          <h2 className="text-lg font-black text-slate-900">
            شركة الطيب للأثاث المكتبي
          </h2>
          <p className="text-xs text-slate-600">{title}</p>
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <div className="text-left text-[11px] text-slate-600 space-y-0.5">
        {nowStr && <div>تاريخ الطباعة: {nowStr}</div>}
        {printedBy && <div>طُبع بواسطة: {printedBy}</div>}
      </div>
    </div>
  );
}
