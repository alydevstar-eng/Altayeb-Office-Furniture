"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { getStoredEmployee } from "@/lib/api";

export default function LegacyNewWarehouseRedirect() {
  const router = useRouter();
  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
    } else if (user.roleKey === "gm") {
      router.replace("/management/warehouses/new");
    } else {
      router.replace("/inventory");
    }
  }, [router]);

  return (
    <main className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
      جاري التوجيه إلى إدارة المخازن في الإدارة العليا...
    </main>
  );
}
