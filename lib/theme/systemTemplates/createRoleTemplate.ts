import { validateTemplateName } from "@/lib/theme/templateName";

export type CreatedRoleTemplate = {
  bundleId: string;
  androidVariantId: string;
  iosVariantId: string;
};

type RpcResult = PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
export type CreateRoleTemplateClient = { rpc(fn: string, args: Record<string, unknown>): RpcResult };

export class CreateRoleTemplateError extends Error {
  constructor(readonly code: "forbidden" | "invalid" | "unknown", message: string) {
    super(message);
    this.name = "CreateRoleTemplateError";
  }
}

/**
 * Atomically creates a private draft bundle with both Android and iOS variants
 * so `/admin/edit` opens directly in unified role-editing mode.
 */
export async function createRoleTemplate(
  client: CreateRoleTemplateClient,
  input: { title: string; description?: string; tags?: string[] },
): Promise<CreatedRoleTemplate> {
  const name = validateTemplateName(input.title);
  if (name.error) throw new CreateRoleTemplateError("invalid", name.error);
  if ((input.description ?? "").length > 500) {
    throw new CreateRoleTemplateError("invalid", "설명은 500자 이하여야 합니다.");
  }
  const tags = input.tags ?? [];
  if (tags.length > 20 || tags.some((tag) => !tag.trim() || tag.length > 30 || /[\u0000-\u001f\u007f]/.test(tag))) {
    throw new CreateRoleTemplateError("invalid", "태그는 20개 이하, 각 1~30자여야 합니다.");
  }

  const { data, error } = await client.rpc("create_system_role_template", {
    p_title: name.value,
    p_description: input.description ?? null,
    p_tags: tags,
  });
  if (error) {
    if (error.message === "forbidden" || error.code === "42501") {
      throw new CreateRoleTemplateError("forbidden", "관리자 권한이 필요합니다.");
    }
    if (error.message === "invalid_template_input") {
      throw new CreateRoleTemplateError("invalid", "템플릿 입력값이 올바르지 않습니다.");
    }
    throw new CreateRoleTemplateError("unknown", "시스템 템플릿을 만들지 못했습니다.");
  }

  const row = data as { bundle_id?: string; android_variant_id?: string; ios_variant_id?: string } | null;
  if (!row?.bundle_id || !row.android_variant_id || !row.ios_variant_id) {
    throw new CreateRoleTemplateError("unknown", "시스템 템플릿 생성 응답이 올바르지 않습니다.");
  }
  return {
    bundleId: row.bundle_id,
    androidVariantId: row.android_variant_id,
    iosVariantId: row.ios_variant_id,
  };
}
