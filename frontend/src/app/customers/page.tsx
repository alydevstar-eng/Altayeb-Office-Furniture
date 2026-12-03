import { redirect } from "next/navigation";

export default function CustomersLegacyRedirectPage() {
  redirect("/crm/customers");
}
