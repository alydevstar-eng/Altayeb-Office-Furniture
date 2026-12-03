"use client";

import { useEffect, useState } from "react";
import { CurrentRateResponse, fetchExchangeRate } from "@/lib/api";

interface CurrencySelectorProps {
  value: "EGP" | "USD";
  onChange: (currency: "EGP" | "USD", rateData: CurrentRateResponse | null) => void;
  disabled?: boolean;
}

export default function CurrencySelector({
  value,
  onChange,
  disabled = false,
}: CurrencySelectorProps) {
  const [rateData, setRateData] = useState<CurrentRateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (value === "USD") {
      setLoading(true);
      setError(null);
      fetchExchangeRate()
        .then((data) => {
          setRateData(data);
          onChange("USD", data);
        })
        .catch(() => setError("تعذّر جلب سعر الصرف"))
        .finally(() => setLoading(false));
    } else {
      setRateData(null);
      onChange("EGP", null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleToggle = (cur: "EGP" | "USD") => {
    if (disabled || cur === value) return;
    onChange(cur, cur === "EGP" ? null : rateData);
    if (cur === "USD" && !rateData) {
      setLoading(true);
      setError(null);
      fetchExchangeRate()
        .then((data) => {
          setRateData(data);
          onChange("USD", data);
        })
        .catch(() => setError("تعذّر جلب سعر الصرف"))
        .finally(() => setLoading(false));
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
        العملة
      </label>

      {/* Toggle buttons */}
      <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden w-fit">
        {(["EGP", "USD"] as const).map((cur) => (
          <button
            key={cur}
            type="button"
            disabled={disabled}
            onClick={() => handleToggle(cur)}
            className={`px-4 py-2 text-sm font-semibold transition-colors ${
              value === cur
                ? "bg-blue-600 text-white"
                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700"
            } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
          >
            {cur === "EGP" ? "🇪🇬 جنيه" : "🇺🇸 دولار"}
          </button>
        ))}
      </div>

      {/* Rate badge */}
      {value === "USD" && (
        <div className="flex items-center gap-2 text-xs mt-0.5">
          {loading && (
            <span className="text-gray-400 dark:text-gray-500 animate-pulse">
              جارٍ جلب سعر الصرف...
            </span>
          )}
          {error && !loading && (
            <span className="text-red-500">{error}</span>
          )}
          {rateData && !loading && !error && (
            <span className="inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-400 rounded-full px-3 py-0.5">
              <span>💱</span>
              <span>
                1$ ={" "}
                <strong>{rateData.record.adjustedRate.toFixed(2)}</strong> ج.م
                (شامل هامش {rateData.record.marginPct}٪)
              </span>
              <span className="text-amber-400 dark:text-amber-600">•</span>
              <span>
                {rateData.freshness === "fallback"
                  ? "⚠️ سعر احتياطي"
                  : rateData.freshness === "stale"
                  ? `🕐 آخر تحديث ${rateData.staleHours ?? "?"} ساعة`
                  : `✅ ${rateData.record.asOfDate}`}
              </span>
              {rateData.record.source !== "manual" && (
                <>
                  <span className="text-amber-400 dark:text-amber-600">•</span>
                  <a
                    href="https://getdaleelak.com"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-amber-900 dark:hover:text-amber-200"
                  >
                    Daleelak
                  </a>
                </>
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
