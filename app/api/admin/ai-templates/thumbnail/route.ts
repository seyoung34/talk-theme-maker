import { NextResponse } from "next/server";
import { denyNonAdmin } from "@/lib/notices/adminApi";
import { createAdminClient } from "@/lib/supabase/server";
import { slugPattern, thumbnailBucket, validateWebp } from "@/lib/admin/aiTemplates";
export async function POST(request: Request) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  if (Number(request.headers.get("content-length")) > 2200000) return NextResponse.json({ error: "파일이 너무 큽니다." }, { status: 400 });
  try {
    const form = await request.formData();
    const slug = form.get("slug"); const file = form.get("file");
    if (typeof slug !== "string" || !slugPattern.test(slug) || !(file instanceof File)) throw new Error("슬러그와 이미지를 확인해 주세요.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    validateWebp(bytes, file.type);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map(v => v.toString(16).padStart(2, "0")).join("");
    const path = `ai-templates/${slug}/${hash}.webp`;
    const { error } = await createAdminClient().storage.from(thumbnailBucket).upload(path, bytes, { contentType: "image/webp", upsert: true });
    if (error) return NextResponse.json({ error: "썸네일을 저장하지 못했습니다." }, { status: 500 });
    return NextResponse.json({ thumbnailPath: path }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "이미지를 확인해 주세요." }, { status: 400 }); }
}
