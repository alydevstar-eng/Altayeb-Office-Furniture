"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PayrollStatement } from "@/components/PayrollStatement";

function EmployeePayrollStatementContent() {
  const params = useParams<{ id: string }>();
  const employeeId = Number(params?.id);
  if (!employeeId) return null;
  return <PayrollStatement mode="employee" employeeId={employeeId} />;
}

export default function EmployeePayrollStatementPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <LoadingSkeleton rows={6} />
        </main>
      }
    >
      <EmployeePayrollStatementContent />
    </Suspense>
  );
}
