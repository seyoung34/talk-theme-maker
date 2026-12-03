import { NextResponse } from "next/server";
import {
  buildEngineHeaders,
  engineNotConfiguredResponse,
  getEngineConfig,
  requireAiPilotAccess,
} from "@/lib/theme/server/aiEngineProxy";

export const dynamic = "force-dynamic";

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `edit-${crypto.randomUUID()}`;
  }
  return `edit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function POST(request: Request) {
  const access = await requireAiPilotAccess();
  if (!access.ok) return access.response;

  const { baseUrl, token } = getEngineConfig();
  if (!baseUrl) return engineNotConfiguredResponse();

  const incoming = await request.formData().catch(() => null);
  if (!incoming) {
    return NextResponse.json({ error: "요청 형식을 읽을 수 없습니다." }, { status: 400 });
  }

  const concept = typeof incoming.get("concept") === "string" ? (incoming.get("concept") as string).trim() : "";
  if (!concept) {
    return NextResponse.json({ error: "컨셉을 입력해 주세요." }, { status: 400 });
  }
  if (concept.length > 500) {
    return NextResponse.json({ error: "컨셉은 500자 이하로 입력해 주세요." }, { status: 400 });
  }

  const outbound = new FormData();
  outbound.set("concept", concept);
  outbound.set("ownerRef", access.ownerRef);

  const rawIdempotency = incoming.get("idempotencyKey");
  const idempotencyKey =
    typeof rawIdempotency === "string" && rawIdempotency.trim().length >= 8
      ? rawIdempotency.trim()
      : generateIdempotencyKey();
  outbound.set("idempotencyKey", idempotencyKey);

  const quality = incoming.get("quality");
  if (typeof quality === "string" && quality.trim() !== "") {
    outbound.set("quality", quality.trim());
  }

  const bubbleStructure = incoming.get("bubbleStructure");
  if (typeof bubbleStructure === "string" && bubbleStructure.trim() !== "" && bubbleStructure !== "auto") {
    outbound.set("bubbleStructure", bubbleStructure.trim());
  }

  const references = incoming.getAll("references");
  for (const item of references) {
    if (typeof item !== "string" && item.size > 0) {
      outbound.append("references", item, item.name || "reference.png");
    }
  }

  try {
    const upstream = await fetch(`${baseUrl}/api/engine/jobs`, {
      method: "POST",
      headers: buildEngineHeaders(access.ownerRef, token),
      body: outbound,
    });
    const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
    if (!upstream.ok) {
      return NextResponse.json(
        { error: typeof payload.error === "string" ? payload.error : "엔진 작업 생성에 실패했습니다." },
        { status: upstream.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(payload, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "엔진 서버에 연결하지 못했습니다." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
