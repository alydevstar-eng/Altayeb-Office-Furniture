"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { getStoredEmployee } from "@/lib/api";

function LegacyEditWarehouseRedirectContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
    } else if (user.roleKey === "gm") {
      router.replace(`/management/warehouses/${params.id}/edit`);
    } else {
      router.replace(`/inventory/warehouses/${params.id}`);
    }
  }, [params.id, router]);

  return (
    <main className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
      جاري التوجيه...
    </main>
  );
}

export default function LegacyEditWarehouseRedirect() {
  return (
    <Suspense
      fallback={
        <main className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التوجيه...
        </main>
      }
    >
      <LegacyEditWarehouseRedirectContent />
    </Suspense>
  );
}
