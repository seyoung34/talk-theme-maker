import { createClient } from "@/lib/supabase/client";
import { resolveEditorColors } from "@/components/project/autoColorRecommendations";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { applyDraftCommand } from "@/lib/theme/project/draftCommands";
import {
  aliasKeyToPlatformRole,
  resolveRoleAlias,
} from "@/lib/theme/role/aliases";
import { getDefaultSelectedCandidate } from "@/lib/theme/project/candidates";
import { getLegacyLauncherBackground } from "@/lib/theme/project/projectResolution";
import {
  candidateIdToRoleKey,
  projectDraftToPlatform,
  type RoleDraft,
} from "@/lib/theme/role/projection";
import {
  isBubbleRole,
  roleToSlot,
  type CanonicalRole,
} from "@/lib/theme/role/registry";
import {
  canon,
  composeRoleDraft,
  isKindMismatchRole,
} from "@/lib/theme/role/systemStore/classify";
import { buildSystemRoleDraft } from "@/lib/theme/role/systemStore/draft";
import { materializeVariants } from "@/lib/theme/role/systemStore/materialize";
import { planPendingUploads } from "@/lib/theme/role/systemStore/uploadPlan";
import { createAdminThemeAssetSignedUrls } from "@/lib/theme/systemTemplates/adminSignedUrls";
import {
  createSystemTemplatePreviewVisual,
  previewRoles,
  tabIconPreviewRoles,
  resolvePreviewUploadPath,
} from "@/lib/theme/systemTemplates/preview";
import {
  runRoleAuthoritySave,
  type BaselineVariantRow,
} from "@/lib/theme/systemTemplates/saveRoleAuthority";
import { generatePreviewScreens } from "@/lib/theme/systemTemplates/screenPreview";
import {
  buildPreviewMetadata,
  createRoleAuthorityStorageSession,
} from "@/lib/theme/systemTemplates/supabaseRepository";
import { getThemeSlots, getThemeTemplate } from "@/lib/theme/templates";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

type Change = {
  role: CanonicalRole;
  platform?: ThemePlatform;
  color?: string;
  sha?: string;
  base64?: string;
  name?: string;
  geometry?: BubbleGeometry;
};
type Item = Pick<Change, "role" | "color" | "sha" | "geometry"> & {
  platform: ThemePlatform;
  slot: string;
  selection?: string;
  automatic?: boolean;
  warning?: string;
};
type Input = {
  current: {
    bundle: { id: string; title: string; updated_at: string };
    variants: BaselineVariantRow[];
  };
  changes: Change[];
  render: boolean;
};
type Patches = ReturnType<typeof materializeVariants>["patches"];
const platforms = ["android", "ios"] as const;
const template = getThemeTemplate("basic");
const paletteRoles = [
  "main_background",
  "chat_background",
  "passcode_background",
  "bubble_me_1",
  "bubble_you_1",
];
const visible = new Set<string>([
  ...previewRoles.filter((r) => r !== "profile_image_full_1"),
  ...tabIconPreviewRoles.filter((r) => !r.endsWith("_focused")),
  "chat_background_color",
  "main_background_color",
  "tab_background",
  "chat_bubble_me_color",
  "chat_bubble_you_color",
  "main_header_color",
  "main_header_foreground_color",
  "main_title_color",
  "main_description_color",
  "tab_paragraph_color",
  "main_section_title_color",
  "main_body_cell_border_color",
  "chat_input_background_color",
  "chat_button_text_color",
  "chat_input_text_color",
  "chat_button_foreground_color",
  "chat_menu_icon_color",
  "chat_button_background_color",
  "chat_menu_button_color",
]);

class InvalidPatch extends Error {}
function requirePatch(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InvalidPatch(message);
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const project = (draft: RoleDraft, platform: ThemePlatform) =>
  projectDraftToPlatform(draft, platform).draft;

// Same rule as applyDraftCommand: a new theme icon releases a lone legacy
// launcher_background. Stored refs stand in for the editor's hydrated uploads.
function releaseLegacyLauncher(draft: RoleDraft, platform: ThemePlatform) {
  const view = project(draft, platform);
  const old = getLegacyLauncherBackground(
    { ...view.remoteUploadRefs, ...view.uploads } as typeof view.uploads,
    view.candidateSelections,
    getThemeSlots(platform),
  );
  if (!old) return;
  const base = getDefaultSelectedCandidate(old, "basic", template);
  const key = resolveRoleAlias(old.role).canonical as CanonicalRole;
  if (base) draft.selections[key] = candidateIdToRoleKey(base.id);
  else delete draft.selections[key];
}

async function resolveColors(platform: ThemePlatform, draft: RoleDraft) {
  const view = project(draft, platform);
  const slots = getThemeSlots(platform);
  if (
    Object.values(view.candidateSelections).includes(autoMainPaletteCandidateId)
  ) {
    for (const slot of slots.filter((s) => paletteRoles.includes(s.role))) {
      if (view.uploads[slot.id]?.length) continue;
      const path = resolvePreviewUploadPath(
        slot,
        view.remoteUploadRefs,
        view.candidateSelections,
      );
      if (!path) continue;
      const urls = await createAdminThemeAssetSignedUrls(createClient(), [
        path,
      ]);
      const response = await fetch(urls[path]);
      requirePatch(response.ok, "palette download failed");
      const blob = await response.blob();
      view.uploads[slot.id] = [
        {
          id: view.candidateSelections[slot.id] ?? slot.id + ":upload:palette",
          file: new File([blob], path, { type: blob.type }),
        },
      ];
    }
  }
  const { colors } = await resolveEditorColors({
    platform,
    templateId: "basic",
    uploads: view.uploads,
    colors: view.colors,
    candidateSelections: view.candidateSelections,
    bubbleEdits: { geometry: view.bubbleGeometry, markers: view.bubbleMarkers, insets: view.bubbleInsets, stretch: view.bubbleStretch },
    isFreshResult: true,
  });
  for (const slot of slots) {
    if (
      view.candidateSelections[slot.id] !== autoMainPaletteCandidateId ||
      !colors[slot.id]
    )
      continue;
    const key = resolveRoleAlias(slot.role).canonical as CanonicalRole;
    draft.colors[key] = colors[slot.id];
  }
}

async function screens(platform: ThemePlatform, draft: RoleDraft) {
  const view = project(draft, platform);
  const { colors, candidateSelections, remoteUploadRefs: uploadRefs } = view;
  const local: Record<string, string> = {};
  for (const [slot, entries] of Object.entries(view.uploads)) {
    for (const entry of entries ?? []) {
      const file = entry.file;
      if (!file) continue;
      const storagePath = "local/" + slot + "/" + entry.id + "/" + file.name;
      local[storagePath] = URL.createObjectURL(file);
      // Keep the stored refs: other slots may still select one of them.
      uploadRefs[slot] = [
        ...(uploadRefs[slot] ?? []).filter((r) => r.id !== entry.id),
        {
          id: entry.id,
          storagePath,
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
        },
      ];
    }
  }
  const paths = getThemeSlots(platform)
    .filter((s) => visible.has(s.role) && s.kind !== "color")
    .map((s) => resolvePreviewUploadPath(s, uploadRefs, candidateSelections))
    .filter((p): p is string => !!p && !local[p]);
  const signedUrls = {
    ...(await createAdminThemeAssetSignedUrls(createClient(), paths)),
    ...local,
  };
  const bubbleEdits = {
    geometry: view.bubbleGeometry,
    markers: view.bubbleMarkers,
    insets: view.bubbleInsets,
    stretch: view.bubbleStretch,
    flipX: view.bubbleFlipX,
    designs: view.bubbleDesigns,
  };
  const previewMetadata = buildPreviewMetadata({
    platform,
    baseTemplateId: "basic",
    colors,
    candidateSelections,
    uploadRefs,
    bubbleEdits,
  });
  const visual = createSystemTemplatePreviewVisual({
    template,
    platform,
    signedUrls,
    summary: {
      platform,
      colors,
      candidateSelections,
      uploadRefs,
      previewMetadata,
      updatedAt: 0,
    },
  });
  const sourceName = (role: CanonicalRole) => {
    const selected = candidateSelections[roleToSlot(role, platform)!.id];
    return Object.values(view.uploads)
      .flatMap((entries) => entries ?? [])
      .find((entry) => entry.id === selected)?.file?.name;
  };
  visual.myBubbleSourceName = sourceName("bubble_me_1");
  visual.friendBubbleSourceName = sourceName("bubble_you_1");
  visual.myBubbleSourceName2 = sourceName("bubble_me_2");
  visual.friendBubbleSourceName2 = sourceName("bubble_you_2");
  const blobs = await generatePreviewScreens(visual);
  Object.values(local).forEach((url) => URL.revokeObjectURL(url));
  requirePatch(Object.keys(blobs).length === 4, "preview rendering failed");
  const result: Record<string, string> = {};
  for (const [id, blob] of Object.entries(blobs)) {
    const reader = new FileReader();
    result[id] = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  return result;
}

function verify(plan: Item[], patches: Patches, rows: BaselineVariantRow[]) {
  for (const item of plan) {
    const { platform, slot, selection, color, geometry } = item;
    const patch = patches[platform];
    const row = rows.find((r) => r.platform === platform)!;
    // Legacy normalization infers auto links on read. Persist them with the
    // computed color so a later read does not mistake it for a manual edit.
    if (patch && item.automatic && patch.colors?.[slot] === color) {
      patch.candidate_selections ??= {
        ...(row.candidate_selections as Record<string, unknown>),
      };
      patch.candidate_selections[slot] = selection;
    }
    const selections = (patch?.candidate_selections ??
      row.candidate_selections) as Record<string, unknown>;
    const refs = patch?.upload_refs?.[slot] as
      | { id: string; storagePath: string }[]
      | undefined;
    const colors = (patch?.colors ?? row.colors) as Record<string, unknown>;
    const edits = (patch?.bubble_edits ?? row.bubble_edits) as {
      geometry?: Record<string, unknown>;
    };
    const present = color
      ? (patch?.colors?.[slot] === color ||
          (patch?.candidate_selections?.[slot] === selection &&
            selection !== undefined)) &&
        colors?.[slot] === color
      : refs?.some((r) => r.id === selection && r.storagePath) &&
        patch?.candidate_selections?.[slot] === selection;
    requirePatch(
      present &&
        selections?.[slot] === selection &&
        (!geometry || same(edits?.geometry?.[slot], geometry)),
      "missing or unchanged patch: " + platform + "/" + item.role,
    );
  }
}

let pending: (() => Promise<unknown>) | undefined;
export async function commitPatch() {
  const save = pending;
  pending = undefined;
  if (!save) throw new Error("missing plan");
  return save();
}

export async function planPatch(input: Input) {
  pending = undefined;
  try {
    return await prepare(input);
  } catch (e) {
    if (e instanceof InvalidPatch) return { error: e.message };
    throw e;
  }
}

async function prepare({
  current: { bundle, variants: rows },
  changes,
  render,
}: Input) {
  requirePatch(
    rows.length === 2 &&
      platforms.every((p) =>
        rows.some((r) => r.platform === p && r.base_template_id === "basic"),
      ),
    "both basic variants required",
  );
  const { draft: before } = buildSystemRoleDraft(bundle, rows);
  const after = structuredClone(before);
  const plan: Item[] = [];
  const output: Record<string, unknown> = {};
  for (const platform of platforms) {
    const original = composeRoleDraft(before.base, before.overrides[platform]);
    const draft = (after.overrides[platform] = structuredClone(original));
    const slots = getThemeSlots(platform);
    const requested = new Map<string, Change>();
    for (const c of changes) {
      if (c.platform && c.platform !== platform) continue;
      const role = resolveRoleAlias(c.role).canonical as CanonicalRole;
      const slot = roleToSlot(aliasKeyToPlatformRole(role, platform), platform);
      requirePatch(
        slot &&
          !requested.has(slot.id) &&
          (slot.kind === "color") === !!c.color,
        "invalid or duplicate role: " + platform + "/" + role,
      );
      if (
        c.platform &&
        !isKindMismatchRole(role) &&
        platforms.every((p) => roleToSlot(aliasKeyToPlatformRole(role, p), p))
      ) {
        const split = before.conflicts.some(
          (x) => x.role === role && x.class !== "sameAsset" && !x.derived,
        );
        requirePatch(split, "shared role requires both platforms: " + role);
      }
      requested.set(slot.id, c);
      if (c.color === "auto") {
        requirePatch(slot.autoColorRecipe, "auto unavailable: " + role);
        draft.selections[role] = autoMainPaletteCandidateId;
      } else if (c.color) {
        const { draft: next } = applyDraftCommand(
          project(draft, platform),
          { type: "set-color", slotId: slot.id, value: c.color },
          { slots, platform, templateId: "basic", template, now: 0 },
        );
        draft.colors[role] = next.colors[slot.id];
        const selection = next.candidateSelections[slot.id];
        if (selection) draft.selections[role] = candidateIdToRoleKey(selection);
      } else {
        const id = role + ":upload:" + c.sha;
        const file = new File(
          [Uint8Array.from(atob(c.base64!), (v) => v.charCodeAt(0))],
          c.name!,
          { type: "image/png" },
        );
        if (slot.role === "theme_icon")
          releaseLegacyLauncher(draft, platform);
        // Append: other slots may share the existing uploads of this role.
        draft.uploads[role] = [
          ...(draft.uploads[role] ?? []).filter((e) => e.id !== id),
          { id, file },
        ];
        draft.selections[role] = id;
        if (isBubbleRole(role)) {
          requirePatch(
            c.platform && c.geometry,
            "platform and geometry required",
          );
          draft.bubble.geometry[role] = c.geometry;
          // A flip shared by both platforms lives in base. Each override is a
          // full copy of before, so the other platform keeps its own value.
          delete draft.bubble.flipX[role];
          delete after.base.bubble.flipX[role];
        }
      }
    }
    const displayed = structuredClone(original);
    if (render || requested.size) await resolveColors(platform, displayed);
    if (requested.size) {
      await resolveColors(platform, draft);
      // Do not backfill unrelated inferred defaults when patching a single slot.
      for (const slot of slots) {
        const role = resolveRoleAlias(slot.role).canonical as CanonicalRole;
        if (
          slot.kind !== "color" ||
          requested.has(slot.id) ||
          displayed.colors[role] !== draft.colors[role]
        )
          continue;
        if (original.colors[role] === undefined) delete draft.colors[role];
        else draft.colors[role] = original.colors[role];
      }
    }
    const view = project(draft, platform),
      old = project(original, platform);
    for (const slot of slots) {
      const c = requested.get(slot.id);
      const color = view.colors[slot.id];
      if (!c && color === old.colors[slot.id]) continue;
      if (slot.kind === "color")
        requirePatch(
          color && (!c || c.color === "auto" || color === c.color),
          "unresolved color: " + slot.role,
        );
      plan.push({
        platform,
        role: c?.role ?? (slot.role as CanonicalRole),
        slot: slot.id,
        selection: view.candidateSelections[slot.id],
        color: slot.kind === "color" ? color : undefined,
        automatic:
          view.candidateSelections[slot.id] === autoMainPaletteCandidateId,
        sha: c?.sha,
        geometry: c?.geometry,
        warning: visible.has(slot.role)
          ? undefined
          : "화면에서 확인 불가(unrendered_in_4screen)",
      });
    }
    if (render) {
      const first = await screens(platform, displayed);
      const preview = composeRoleDraft(displayed, draft);
      preview.bubble.flipX = draft.bubble.flipX;
      output[platform] = {
        before: first,
        after: requested.size ? await screens(platform, preview) : first,
      };
    }
  }
  const active = plan[0]?.platform ?? "android";
  const { patches, skipped } = materializeVariants({
    before,
    after,
    rows,
    ids: before.ids,
  });
  const { plans, rejected } = planPendingUploads({
    after,
    rows,
    active,
    skipped,
    revisionId: "preview",
  });
  requirePatch(
    !rejected.length && skipped.every((s) => s.reason === "pending-upload"),
    "unsupported patch",
  );
  for (const p of plans) {
    const patch = (patches[p.platform] ??= {});
    const row = rows.find((r) => r.platform === p.platform)!;
    (patch.upload_refs ??= {
      ...(row.upload_refs as Record<string, unknown>),
    })[p.slot] = p.refs;
    (patch.candidate_selections ??= {
      ...(row.candidate_selections as Record<string, unknown>),
    })[p.slot] = p.selection;
  }
  verify(plan, patches, rows);
  if (changes.length)
    pending = async () => {
      const supabase = createClient();
      const editorBaseline = composeRoleDraft(
        before.base,
        before.overrides[active],
      );
      const { result } = await runRoleAuthoritySave(
        {
          supabase,
          bundleId: bundle.id,
          platform: active,
          variantId: rows.find((r) => r.platform === active)!.id,
          bundlePayload: { title: bundle.title },
          editorBaseline,
          editorRoleDraft: after.overrides[active],
        },
        {
          prepareBatch(baseline) {
            requirePatch(
              baseline.rows.length === rows.length &&
                rows.every((r) =>
                  baseline.rows.some(
                    (b) => b.id === r.id && b.updated_at === r.updated_at,
                  ),
                ) &&
                same(baseline.before, {
                  base: before.base,
                  overrides: before.overrides,
                }),
              "stale plan",
            );
            return {
              after,
              changes: plan.map(({ platform, role }) => ({ platform, role })),
            };
          },
          expectedBundleUpdatedAt: bundle.updated_at,
          validatePatches: (actual) => verify(plan, actual, rows),
          openStorageSession: (id, revision) =>
            createRoleAuthorityStorageSession(supabase, id, revision),
          cleanupVariantStorage: async () => {},
        },
      );
      return result;
    };
  return { plan, screens: output };
}
