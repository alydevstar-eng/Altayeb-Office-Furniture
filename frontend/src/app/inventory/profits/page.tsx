"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function InventoryProfitsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/analytics/profits");
  }, [router]);
  return null;
}
