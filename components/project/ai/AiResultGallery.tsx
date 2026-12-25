"use client";

import { useAppBack } from "@/components/runtime/useAppBack";
import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";

import { aiGalleryImages } from "../aiGalleryImages";
import { galleryAssetHashes, mergeGalleryItems } from "../aiGalleryMerge";
import { useSameArtwork } from "../hooks/useSameArtwork";
import { roleLabelKo } from "@/lib/theme/engineResult/editTargets";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { canRecolorBubbles } from "@/lib/theme/engineResult/compose/dom/recolorBubbles";
import { listBubbleMaterialPaths, type EngineResultManifest } from "@/lib/theme/engineResult/manifest";
import type { ThemePlatform } from "@/lib/theme/types";

import { Check, Loader2, Pencil, RotateCcw, X } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import type { AiSidePanelProps } from "../AiSidePanel";
const BUBBLE_ROLES = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const;
const TAB_NAMES = ["friends", "chats", "now", "shopping", "more"] as const;
const INDICATOR_NUMBERS = [1, 2, 3, 4] as const;
const TRAILING_ROLES = ["main_background", "chat_background", "profile_image_1", "theme_icon", "passcode_background"] as const;
const GALLERY_ROLE_SET = new Set<string>([
  ...BUBBLE_ROLES,
  ...TAB_NAMES.flatMap((name) => [`tab_icon_${name}`, `tab_icon_${name}_focused`]),
  ...INDICATOR_NUMBERS.flatMap((number) => [`passcode_indicator_${number}`, `passcode_indicator_${number}_checked`]),
  ...TRAILING_ROLES,
]);

const PENDING_PREVIEW_SLOTS = [
  { key: "character", label: "캐릭터", groups: ["character"] },
  { key: "background", label: "배경", groups: ["background"] },
  { key: "kit", label: "아이콘 · 기타", groups: ["kit"] },
] as const;

function fallbackGroupLabel(role: string): string {
  if (role.startsWith("bubble_")) return "말풍선";
  if (role.startsWith("tab_icon_")) return "탭 아이콘";
  if (role.startsWith("passcode_indicator_")) return "잠금 표시";
  if (role === "profile_image_1") return "프로필";
  if (role === "passcode_background") return "잠금화면";
  if (role === "chat_background") return "채팅 배경";
  if (role === "main_background") return "메인 배경";
  if (role === "theme_icon") return "테마 아이콘";
  return ROLE_LABELS[role] ?? role;
}

export function getGalleryFallbackLabels(
  staged: AiSidePanelProps["aiJob"]["staged"],
  platform: AiSidePanelProps["platform"],
  bubbleFallback: AiSidePanelProps["bubbleFallback"],
): string[] {
  if (!staged) return [];
  const labels: string[] = [];
  const add = (label: string) => {
    if (!labels.includes(label)) labels.push(label);
  };
  if (bubbleFallback) add("말풍선");
  const targetPlatform = platform ?? "ios";
  for (const slot of staged.manifest.slots[targetPlatform] ?? []) {
    if (!GALLERY_ROLE_SET.has(slot.role)) continue;
    if (slot.status === "missing" || slot.status === "app-default") {
      add(fallbackGroupLabel(slot.role));
    }
  }
  if (staged.manifest.backgroundCandidates?.some((c) => c.source === "ai" && c.status === "failed")) {
    add("AI 배경");
  }
  return labels;
}

export function formatGalleryFallbackNotice(labels: readonly string[]): string | null {
  if (labels.length === 0) return null;
  if (labels.length <= 2) return `${labels.join(" · ")} 항목은 기본 스타일로 적용됐어요.`;
  return `${labels.slice(0, 2).join(" · ")} 외 ${labels.length - 2}개는 기본 스타일로 적용됐어요.`;
}

// Gallery labels intentionally omit comparison-only qualifiers.
const ROLE_LABELS: Record<string, string> = Object.fromEntries([
  ...BUBBLE_ROLES,
  ...TAB_NAMES.flatMap(name => [`tab_icon_${name}`, `tab_icon_${name}_focused`]),
  ...INDICATOR_NUMBERS.flatMap(number => [`passcode_indicator_${number}`, `passcode_indicator_${number}_checked`]),
  ...TRAILING_ROLES,
].map(role => [role, role === "profile_image_1" ? "프로필"
  : role === "passcode_background" ? "잠금화면"
  : roleLabelKo(role).replace(/ 탭 아이콘(?: \(선택\))?$/, "").replace(/ \(입력됨\)$/, "")]));

export type ImagePreview = { url: string; label: string };

export function AssetPreviewDialog({ image, onClose }: { image: ImagePreview; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  useAppBack(true, () => dialogRef.current?.close());

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="tt-ai-preview-dialog"
      aria-label={image.label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <figure className="tt-ai-preview-figure">
        <figcaption>{image.label}</figcaption>
        <button
          type="button"
          className="tt-ai-preview-close"
          aria-label="이미지 닫기"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
        {failed ? (
          <p role="status">이미지를 열 수 없습니다.</p>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={image.url} alt={image.label} onError={() => setFailed(true)} />
        )}
      </figure>
    </dialog>
  );
}

/** 파일이 늘어나도 이미 만든 object URL은 그대로 둔다(점진 표시에서 이미지가 다시 깜빡이지 않게). */
function useBlobUrls(files: ReadonlyMap<string, Blob> | undefined) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const held = useRef(new Map<string, { blob: Blob; url: string }>());
  useEffect(() => {
    const next = new Map<string, { blob: Blob; url: string }>();
    for (const [path, blob] of files ?? []) {
      const kept = held.current.get(path);
      if (kept?.blob === blob) { next.set(path, kept); held.current.delete(path); }
      else next.set(path, { blob, url: acquireSharedImageUrl(blob) });
    }
    for (const stale of held.current.values()) releaseSharedImageUrl(stale.url);
    held.current = next;
    setUrls(new Map([...next].map(([path, entry]) => [path, entry.url])));
  }, [files]);
  useEffect(() => () => {
    for (const entry of held.current.values()) releaseSharedImageUrl(entry.url);
    held.current = new Map();
  }, []);
  return urls;
}

/** 아직 도착하지 않은 파일 때문에 비어 있는 갤러리 role. */
function pendingGalleryRoles(manifest: EngineResultManifest, files: ReadonlyMap<string, Blob>, platform: ThemePlatform, composed: Record<string, string>) {
  const pending = new Set<string>();
  for (const slot of manifest.slots?.[platform] ?? []) if ("assetPath" in slot && GALLERY_ROLE_SET.has(slot.role) && !files.has(slot.assetPath)) pending.add(slot.role);
  for (const item of manifest.bubbles?.integrated?.bubbles ?? []) if (!files.has(item.path)) pending.add(item.role);
  if (manifest.bubbles?.mode === "separated") for (const role of BUBBLE_ROLES) if (!composed[role]) pending.add(role);
  return pending;
}

function PendingThumbnail({ label }: { label: string }) {
  return (
    <span className="tt-ai-gallery-thumb tt-ai-gallery-skeleton" role="img" aria-label={`${label} 불러오는 중`}>
      <Loader2 size={15} className="tt-ai-gallery-skeleton-spinner" aria-hidden="true" />
    </span>
  );
}

function AssetThumbnail({
  url,
  label,
  onOpen,
  pending,
}: {
  pending?: boolean;
  url?: string;
  label: string;
  onOpen: (image: ImagePreview) => void;
}) {
  const [failedUrl, setFailedUrl] = useState("");
  if (!url && pending) return <PendingThumbnail label={label} />;
  const content = (
    <span className="tt-ai-gallery-thumb">
      {!url ? (
        <span>미리보기 없음</span>
      ) : failedUrl === url ? (
        <span>이미지를 열 수 없음</span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img key={url} src={url} alt={label} loading="lazy" onError={() => setFailedUrl(url)} />
      )}
    </span>
  );

  return url ? (
    <button
      type="button"
      className="tt-ai-gallery-zoom"
      onClick={() => onOpen({ url, label })}
      aria-label={`${label} 크게 보기`}
    >
      {content}
    </button>
  ) : (
    content
  );
}

type Props = Pick<AiSidePanelProps, "analyticsVisible" | "aiJob" | "aiProject" | "currentRoleDraft" | "platform" | "applying" | "onBubbleEdit" | "onSelectBackground" | "canUndoAiApply" | "bubbleFallback"> & {
  setPreviewImage: (image: ImagePreview) => void;
  handleUndo: () => Promise<void>;
  handleRetryBubbleCompose: () => Promise<void>;
};
export function AiResultGallery({ analyticsVisible, aiJob, aiProject, currentRoleDraft, platform, applying, onBubbleEdit, onSelectBackground, canUndoAiApply, bubbleFallback, handleUndo, handleRetryBubbleCompose, setPreviewImage }: Props) {
  const { staged, setError, restore } = aiJob;
  const restoring = restore?.status === "loading";
  // 불러오는 중에는 지금까지 도착한 파일을 그린다.
  const view = restoring ? restore.preview : staged ?? undefined;
  const viewManifest = view?.manifest;
  const stagedFileUrls = useBlobUrls(view?.files);
  const viewFiles = useRef(view?.files);
  viewFiles.current = view?.files;
  // 말풍선은 재료가 모두 도착한 뒤 한 번만 합성한다.
  const bubblesReady = !restoring || Boolean(viewManifest && listBubbleMaterialPaths(viewManifest).every(path => view?.files.has(path)));
  const [composedBubbleUrls, setComposedBubbleUrls] = useState<Record<string, string>>({});
  const [partialUrls, setPartialUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setComposedBubbleUrls({});
    if (bubblesReady && viewManifest?.bubbles?.mode === "separated") {
      void import("@/lib/theme/engineResult/compose/dom/composeEngineBubbles").then(async ({ composeEngineBubbles }) => {
        const result = await composeEngineBubbles(viewManifest, async (path) => viewFiles.current?.get(path), { platforms: ["ios"] });
        if (cancelled || !result.ok) return;
        const images: Record<string, string> = {};
        for (const bubble of result.platforms.ios?.bubbles ?? []) {
          const url = acquireSharedImageUrl(bubble.file);
          urls.push(url);
          images[bubble.role] = url;
        }
        setComposedBubbleUrls(images);
      }).catch(() => { /* Other generated assets remain available if composition fails. */ });
    }
    return () => { cancelled = true; for (const url of urls) releaseSharedImageUrl(url); };
  }, [viewManifest, bubblesReady]);

  // Preview-only layer for a running job: never touches the editor draft, autosave or the AI baseline.
  const partial = aiJob.partial;
  const backgroundCandidates = viewManifest?.backgroundCandidates;
  const backgroundExposure = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!analyticsVisible || !staged || !backgroundCandidates || backgroundExposure.current === staged.jobId) return;
    backgroundExposure.current = staged.jobId;
    trackAnalyticsEvent("ai_background_candidates_viewed", { mode: staged.manifest.plan.mode ?? "light" });
  }, [analyticsVisible, staged, backgroundCandidates]);
  useEffect(() => {
    if (!partial) {
      setPartialUrls(new Map());
      return;
    }
    const urls = new Map<string, string>();
    for (const [path, blob] of partial.files.entries()) urls.set(path, acquireSharedImageUrl(blob));
    setPartialUrls(urls);
    return () => {
      for (const url of urls.values()) releaseSharedImageUrl(url);
    };
  }, [partial]);

  const generatedImages = useMemo(() => {
    return { ...composedBubbleUrls, ...aiGalleryImages(viewManifest?.slots ? viewManifest : undefined, stagedFileUrls, platform ?? "ios") };
  }, [viewManifest, stagedFileUrls, platform, composedBubbleUrls]);

  const pendingRoles = restoring && view ? pendingGalleryRoles(view.manifest, view.files, platform ?? "ios", composedBubbleUrls) : new Set<string>();
  const shown = (role: string) => Boolean(generatedImages[role]) || pendingRoles.has(role);

  const visibleBubbles = BUBBLE_ROLES.filter(shown);
  const hasTabs = TAB_NAMES.some((name) => shown(`tab_icon_${name}`));
  const hasIndicators = INDICATOR_NUMBERS.some((num) => shown(`passcode_indicator_${num}`));
  const visibleTrailing = TRAILING_ROLES.filter(shown);
  const assetHashes = useMemo(() => galleryAssetHashes(viewManifest, platform ?? "ios"), [viewManifest, platform]);
  const sameProfileArtwork = useSameArtwork(generatedImages.profile_image_1, generatedImages.theme_icon,
    Boolean(assetHashes.profile_image_1 && assetHashes.profile_image_1 === assetHashes.theme_icon));
  const sameImage = (a: string, b: string) =>
    Boolean(assetHashes[a] && assetHashes[a] === assetHashes[b]) ||
    Boolean(generatedImages[a] && generatedImages[a] === generatedImages[b]) ||
    (a === "profile_image_1" && b === "theme_icon" && sameProfileArtwork);
  const trailingItems = mergeGalleryItems(visibleTrailing, sameImage);
  const hasGalleryImages =
    visibleBubbles.length > 0 || hasTabs || hasIndicators || visibleTrailing.length > 0;

  const renderPairRow = (roles: string[], selected: boolean) =>
    roles.map((base) => {
      const role = `${base}${selected ? (base.startsWith("tab_icon") ? "_focused" : "_checked") : ""}`;
      const label = `${ROLE_LABELS[role] ?? role} · ${selected ? "선택" : "일반"}`;
      return (
        <div className="flex min-w-0 flex-col gap-1 text-[10px]" key={role} aria-label={label}>
          {shown(role) && (
            <AssetThumbnail url={generatedImages[role]} pending={pendingRoles.has(role)} label={label} onOpen={setPreviewImage} />
          )}
        </div>
      );
    });

  const fallbackLabels = useMemo(
    () => restoring ? [] : getGalleryFallbackLabels(staged, platform, bubbleFallback),
    [restoring, staged, platform, bubbleFallback],
  );
  const fallbackNotice = formatGalleryFallbackNotice(fallbackLabels);
  const readyPartialItems = useMemo(() => {
    if (!partial) return [];
    return partial.ready.filter(
      (item, index, list) =>
        list.findIndex((other) => other.sha256 === item.sha256) === index &&
        partialUrls.has(item.assetPath),
    );
  }, [partial, partialUrls]);
  const pendingPreviewSlots = useMemo(() => {
    if (!aiJob.isGenerating) return [];
    const readyGroups = new Set<string>(readyPartialItems.map((item) => item.group));
    return PENDING_PREVIEW_SLOTS.filter((slot) => !slot.groups.some((group) => readyGroups.has(group)));
  }, [aiJob.isGenerating, readyPartialItems]);

  return <>
      <section className="tt-ai-gallery" aria-label="나만의 테마 에셋">
        <h3 className="tt-ai-gallery-heading">나만의 테마 에셋</h3>
        {fallbackNotice && (
          <p
            role="status"
            className="tt-ai-gallery-notice"
            title={fallbackLabels.join(", ")}
          >
            <span className="tt-ai-gallery-notice-dot" aria-hidden="true" />
            <span className="min-w-0 truncate">{fallbackNotice}</span>
          </p>
        )}

        {restoring && (
          <p className="tt-ai-hint flex items-center gap-1.5" role="status">
            <Loader2 size={13} className="tt-ai-gallery-skeleton-spinner" aria-hidden="true" />
            저장한 AI 에셋을 불러오는 중…
          </p>
        )}
        {restore?.status === "error" && (
          <div role="alert" className="tt-ai-reply tt-ai-issue-reply">
            <strong>✳ 저장한 AI 에셋을 불러오지 못했어요</strong>
            <button type="button" onClick={restore.retry} className="tt-press mt-2 flex items-center gap-1 rounded-full border border-tt-line-strong bg-tt-surface px-2.5 py-1 text-[11px] font-semibold text-tt-ink hover:bg-tt-surface-quiet">
              <RotateCcw size={12} aria-hidden="true" />
              <span>다시 불러오기</span>
            </button>
          </div>
        )}

        {partial?.aiBackground === "pending" && <p role="status">AI 배경 만드는 중</p>}
        {partial?.aiBackground === "failed" && <p role="status">AI 배경을 만들지 못했어요</p>}
        {backgroundCandidates && <div className="grid grid-cols-2 gap-2" aria-label="채팅 배경 후보">
          {backgroundCandidates.map(candidate => candidate.status === "failed" ? (candidate.source === "ai" ? <p key={candidate.id} role="status">AI 배경을 만들지 못했어요</p> : null) : (
            <button key={candidate.id} type="button" className="rounded-xl border border-tt-line-strong p-2 text-left" aria-pressed={(aiProject?.applied?.background ?? staged?.manifest.plan.backgroundDefault) === candidate.id} disabled={restoring || applying || !onSelectBackground || aiProject?.jobId !== staged?.jobId || !candidate.assetPath || !stagedFileUrls.has(candidate.assetPath)} onClick={async () => {
              const result = await onSelectBackground?.(candidate.id);
              if (result?.ok || (result && "applied" in result && result.applied)) {
                trackAnalyticsEvent("ai_background_selected", { source: candidate.source, mode: staged?.manifest.plan.mode ?? "light" });
                if (!result.ok) setError(result.issues?.[0] ?? "배경을 저장하지 못했어요.");
              } else setError("배경을 적용하지 못했어요.");
            }}>
              {candidate.assetPath && stagedFileUrls.get(candidate.assetPath) && <span className="tt-ai-gallery-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={stagedFileUrls.get(candidate.assetPath)} alt="" />
              </span>}
              {restoring && candidate.assetPath && !stagedFileUrls.get(candidate.assetPath) && <PendingThumbnail label="배경 후보" />}
              <span>{candidate.source === "code" ? "코드 배경" : "AI 배경"}</span>
            </button>
          ))}
        </div>}
        {!restoring && backgroundCandidates && aiProject?.jobId !== staged?.jobId && <p className="tt-ai-hint">테마를 적용한 뒤 배경을 선택할 수 있어요.</p>}

        {restoring && !hasGalleryImages ? (
          <div className="tt-ai-gallery-grid" role="region" aria-label="불러오는 중 미리보기" aria-busy="true" tabIndex={0}>
            {PENDING_PREVIEW_SLOTS.map((slot) => (
              <div key={slot.key} className="tt-ai-gallery-card" data-state="pending">
                <PendingThumbnail label={slot.label} />
                <span className="tt-ai-gallery-placeholder-label">{slot.label}</span>
              </div>
            ))}
          </div>
        ) : view ? (
          <>
            {hasGalleryImages ? (
              <div className="min-w-0">
                {visibleBubbles.length > 0 && (
                  <><h4 className="tt-ai-gallery-section-heading">말풍선</h4>
                  <div className="tt-ai-gallery-grid" role="region" aria-label="말풍선 이미지" tabIndex={0}>
                    {visibleBubbles.map((role) => (
                      <div key={role} className="tt-ai-gallery-card relative">
                        <AssetThumbnail
                          url={generatedImages[role]}
                          pending={pendingRoles.has(role)}
                          label={ROLE_LABELS[role] ?? role}
                          onOpen={setPreviewImage}
                        />
                        {!restoring && canRecolorBubbles(currentRoleDraft) && onBubbleEdit && <button type="button" aria-label={`${ROLE_LABELS[role] ?? role} 색 바꾸기`} className="absolute right-1 top-1 grid size-8 place-items-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-sm hover:bg-neutral-100" onClick={e => { e.stopPropagation(); onBubbleEdit(role); }}><Pencil size={14} aria-hidden="true" /></button>}
                        <span className="tt-ai-gallery-label">{ROLE_LABELS[role] ?? role}</span>
                      </div>
                    ))}
                  </div></>
                )}

                {hasTabs && (
                  <div className="tt-ai-gallery-tabs" aria-label="탭 아이콘">
                    <h4 className="tt-ai-gallery-section-heading">탭 아이콘</h4>
                    <div className="tt-ai-gallery-tab-scroll" role="region" aria-label="탭 아이콘 미리보기" tabIndex={0}>
                      <div className="tt-ai-gallery-tab-rows">
                        <div className="tt-ai-gallery-tab-row" aria-label="일반 아이콘">
                          <span className="tt-ai-gallery-row-label">일반</span>
                          {renderPairRow(TAB_NAMES.map((name) => `tab_icon_${name}`), false)}
                        </div>
                        <div className="tt-ai-gallery-tab-row" aria-label="선택 아이콘">
                          <span className="tt-ai-gallery-row-label">선택</span>
                          {renderPairRow(TAB_NAMES.map((name) => `tab_icon_${name}`), true)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {hasIndicators && (
                  <div className="tt-ai-gallery-tabs" aria-label="잠금 표시">
                    <h4 className="tt-ai-gallery-section-heading">잠금 표시</h4>
                    <div className="tt-ai-gallery-tab-scroll" role="region" aria-label="잠금 표시 미리보기" tabIndex={0}>
                      <div className="tt-ai-gallery-tab-rows">
                        <div className="tt-ai-gallery-tab-row tt-ai-gallery-indicator-row" aria-label="일반 잠금 표시">
                          <span className="tt-ai-gallery-row-label">일반</span>
                          {renderPairRow(INDICATOR_NUMBERS.map((num) => `passcode_indicator_${num}`), false)}
                        </div>
                        <div className="tt-ai-gallery-tab-row tt-ai-gallery-indicator-row" aria-label="선택 잠금 표시">
                          <span className="tt-ai-gallery-row-label">선택</span>
                          {renderPairRow(INDICATOR_NUMBERS.map((num) => `passcode_indicator_${num}`), true)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {visibleTrailing.length > 0 && (
                  <div className="tt-ai-gallery-trailing mt-2" role="region" aria-label="배경과 기타 이미지" tabIndex={0}>
                    {trailingItems.map(({ role, mergedLabel }) => {
                      const label = mergedLabel ?? ROLE_LABELS[role] ?? role;
                      return (
                        <div key={role} className="tt-ai-gallery-card">
                          <AssetThumbnail
                            url={generatedImages[role]}
                            pending={pendingRoles.has(role)}
                            label={label}
                            onOpen={setPreviewImage}
                          />
                          <span className="tt-ai-gallery-label">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <p className="tt-ai-hint">
                보여드릴 이미지가 없어요.
              </p>
            )}

          </>
        ) : (partial && partial.files.size > 0) || aiJob.isGenerating ? (
          <div className="min-w-0">
            <p className="tt-ai-hint" role="status">
              {readyPartialItems.length > 0
                ? "완성된 이미지부터 먼저 보여드려요."
                : "이미지 생성이 완료되면 순서대로 채워져요."}
            </p>
            <div className="tt-ai-gallery-grid" role="region" aria-label="생성 중 미리보기" tabIndex={0}>
              {readyPartialItems.map((item) => {
                const roles = partial?.ready.filter((other) => other.sha256 === item.sha256).flatMap((other) => other.role ?? []) ?? [];
                const label = mergeGalleryItems(roles, () => true).find((merged) => merged.mergedLabel)?.mergedLabel
                  || (item.role && ROLE_LABELS[item.role])
                  || (item.group === "background" ? "배경" : item.group === "character" ? "캐릭터" : item.group === "partner" ? "상대 캐릭터" : "아이콘 · 기타");
                return (
                  <div
                    key={item.sha256}
                    className="tt-ai-gallery-card"
                    data-state={aiJob.isGenerating ? "ready" : undefined}
                  >
                    <div className="relative w-full">
                      <AssetThumbnail url={partialUrls.get(item.assetPath)} label={label} onOpen={setPreviewImage} />
                      {aiJob.isGenerating && (
                        <span className="tt-ai-gallery-state-badge is-ready" aria-label="생성 완료">
                          <Check size={10} strokeWidth={2.5} aria-hidden="true" />
                          완료
                        </span>
                      )}
                    </div>
                    <span className="tt-ai-gallery-label">{label}</span>
                  </div>
                );
              })}
              {pendingPreviewSlots.map((slot) => (
                <div
                  key={slot.key}
                  className="tt-ai-gallery-card"
                  data-state="pending"
                  aria-label={`${slot.label} 생성 중`}
                >
                  <div className="tt-ai-gallery-skeleton" aria-hidden="true">
                    <Loader2 size={15} className="tt-ai-gallery-skeleton-spinner" />
                    <span>생성 중</span>
                  </div>
                  <span className="tt-ai-gallery-placeholder-label">{slot.label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : restore?.status === "error" ? null : (
          <p className="tt-ai-hint" role="status">
            이미지 생성이 완료되면 바로 보여드릴게요.
          </p>
        )}
      </section>

      {(canUndoAiApply || bubbleFallback) && (
        <section aria-label="적용 결과 및 복구" className="tt-ai-reply mt-3 grid gap-2">
          {bubbleFallback && (
            <div className="rounded-xl border border-tt-line-strong bg-tt-surface p-2.5 text-[11px] text-tt-ink">
              <p className="m-0 font-semibold">말풍선 합성에 실패해 기본 말풍선을 유지했습니다.</p>
              <button
                type="button"
                onClick={() => void handleRetryBubbleCompose()}
                disabled={applying}
                className="tt-press mt-2 inline-flex items-center gap-1 rounded-full border border-tt-line-strong bg-tt-surface-quiet px-2.5 py-1 font-semibold text-tt-ink hover:bg-tt-surface disabled:opacity-45"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>말풍선 다시 합성</span>
              </button>
            </div>
          )}

          {canUndoAiApply && (
            <button
              type="button"
              onClick={() => void handleUndo()}
              disabled={applying}
              className="tt-press inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-full border border-tt-line-strong bg-tt-surface px-3 py-1.5 text-xs font-semibold text-tt-ink hover:bg-tt-surface-quiet disabled:opacity-45"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>되돌리기</span>
            </button>
          )}
        </section>
      )}

  </>;
}
