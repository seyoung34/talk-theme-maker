import { channelFromUserAgent } from "@/lib/runtime/appChannel";
import { recordOperationFailure, setObservationStage, withRequestObservation } from "@/lib/ops/requestObservation";
import { NextResponse } from "next/server";
import { getCurrentUserOrNull } from "@/lib/billing/credits";
import { resolveIosExportDownload } from "@/lib/theme/ios/iosExportStatus";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (channelFromUserAgent(request.headers.get("user-agent")) === "android-play") {
    return NextResponse.json({ error: "앱에서는 이 기능을 사용할 수 없습니다.", reason: "app_channel_restricted" }, { status: 403 });
  }
  return withRequestObservation(request, "/api/export/ios/download", "export.download", () => handleRequest(request));
}

async function handleRequest(request: Request) {
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "로그인이 필요합니다.", reason: "unauthenticated" }, { status: 401 });

  const jobId = new URL(request.url).searchParams.get("jobId");
  if (!jobId || !uuidPattern.test(jobId)) {
    return NextResponse.json({ error: "jobId가 올바르지 않습니다.", reason: "invalid_job_id" }, { status: 400 });
  }

  try {
    setObservationStage("result_read", "database", jobId);
    const result = await resolveIosExportDownload(user.id, jobId);
    switch (result.kind) {
      case "not_found":
        return NextResponse.json({ error: "내보내기 작업을 찾을 수 없습니다.", reason: "not_found" }, { status: 404 });
      case "not_ready":
        return NextResponse.json({ error: "아직 내려받을 수 있는 결과가 없습니다.", reason: "not_ready" }, { status: 409 });
      case "expired":
        return NextResponse.json(
          { error: "보관 기간이 지나 결과 파일이 삭제됐습니다. 편집 화면에서 다시 내보내 주세요.", reason: "expired" },
          { status: 410 },
        );
      case "ready":
        return NextResponse.json({ downloadUrl: result.downloadUrl, fileName: result.fileName });
    }
  } catch {
    recordOperationFailure(undefined, 500);
    return NextResponse.json({ error: "다운로드 링크를 발급하지 못했습니다.", reason: "download_link_failed" }, { status: 500 });
  }
}
