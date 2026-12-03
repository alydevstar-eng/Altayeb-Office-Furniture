import { redirect } from "next/navigation";

export default function InventoryIncreaseRedirectPage() {
  redirect("/inventory/adjust");
}
