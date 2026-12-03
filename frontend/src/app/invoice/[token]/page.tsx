"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";

function LegacyPublicInvoiceRedirectContent() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/${params.token}`);
  }, [params.token, router]);
  return null;
}

export default function LegacyPublicInvoiceRedirect() {
  return (
    <Suspense fallback={null}>
      <LegacyPublicInvoiceRedirectContent />
    </Suspense>
  );
}
