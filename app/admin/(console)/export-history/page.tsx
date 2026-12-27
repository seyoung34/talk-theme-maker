import { redirect } from "next/navigation";
import { toSearchParams } from "@/lib/admin/exportDiagnostics";

/** 옛 주소. 권한 확인은 도착한 화면이 맡는다. */
export default async function ExportHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = toSearchParams(await searchParams);
  query.set("tab", "history");
  redirect(`/admin/exports?${query}`);
}
