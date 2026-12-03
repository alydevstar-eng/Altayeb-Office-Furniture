"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function CrmSalesAnalyticsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/analytics/sales-analytics");
  }, [router]);
  return null;
}
