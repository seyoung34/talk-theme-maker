import { redirect } from "next/navigation";

export default async function LegacyInquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/inquiries?id=${encodeURIComponent(id)}`);
}
