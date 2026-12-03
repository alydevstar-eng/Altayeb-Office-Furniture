"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function InventorySuppliersRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/catalog/suppliers");
  }, [router]);
  return null;
}
