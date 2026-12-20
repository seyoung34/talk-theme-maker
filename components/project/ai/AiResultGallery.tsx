"use client";

import { acquireSharedImageUrl, releaseSharedImageUrl } from "@/lib/theme/preview/sharedImageCache";

import { aiGalleryImages } from "../aiGalleryImages";
import { roleLabelKo } from "@/lib/theme/engineResult/editTargets";
import { trackAnalyticsEvent } from "@/lib/analytics/ga4";
import { canRecolorBubbles } from "@/lib/theme/engineResult/compose/dom/recolorBubbles";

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
const TRAILING_ROLES = ["chat_background", "profile_image_1", "theme_icon", "main_background", "passcode_background"] as const;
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

function AssetThumbnail({
  url,
  label,
  onOpen,
}: {
  url?: string;
  label: string;
  onOpen: (image: ImagePreview) => void;
}) {
  const [failedUrl, setFailedUrl] = useState("");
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
  const { staged, setError } = aiJob;
  const [stagedFileUrls, setStagedFileUrls] = useState<Map<string, string>>(new Map());
  const [composedBubbleUrls, setComposedBubbleUrls] = useState<Record<string, string>>({});
  const [partialUrls, setPartialUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!staged) {
      setStagedFileUrls(new Map());
      return;
    }
    const urls = new Map<string, string>();
    for (const [path, blob] of staged.files.entries()) {
      urls.set(path, acquireSharedImageUrl(blob));
    }
    setStagedFileUrls(urls);
    return () => {
      for (const url of urls.values()) releaseSharedImageUrl(url);
    };
  }, [staged]);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setComposedBubbleUrls({});
    if (staged?.manifest.bubbles.mode === "separated") {
      void import("@/lib/theme/engineResult/compose/dom/composeEngineBubbles").then(async ({ composeEngineBubbles }) => {
        const result = await composeEngineBubbles(staged.manifest, async (path) => staged.files.get(path), { platforms: ["ios"] });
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
  }, [staged]);

  // Preview-only layer for a running job: never touches the editor draft, autosave or the AI baseline.
  const partial = aiJob.partial;
  const backgroundCandidates = staged?.manifest.backgroundCandidates;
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
    return { ...composedBubbleUrls, ...aiGalleryImages(staged?.manifest, stagedFileUrls, platform ?? "ios") };
  }, [staged, stagedFileUrls, platform, composedBubbleUrls]);

  const visibleBubbles = BUBBLE_ROLES.filter((role) => generatedImages[role]);
  const hasTabs = TAB_NAMES.some((name) => generatedImages[`tab_icon_${name}`]);
  const hasIndicators = INDICATOR_NUMBERS.some((num) => generatedImages[`passcode_indicator_${num}`]);
  const visibleTrailing = TRAILING_ROLES.filter((role) => generatedImages[role]);
  const hasGalleryImages =
    visibleBubbles.length > 0 || hasTabs || hasIndicators || visibleTrailing.length > 0;

  const renderPairRow = (roles: string[], selected: boolean) =>
    roles.map((base) => {
      const role = `${base}${selected ? (base.startsWith("tab_icon") ? "_focused" : "_checked") : ""}`;
      const label = `${ROLE_LABELS[role] ?? role} · ${selected ? "선택" : "일반"}`;
      return (
        <div className="flex min-w-0 flex-col gap-1 text-[10px]" key={role} aria-label={label}>
          {generatedImages[role] && (
            <AssetThumbnail url={generatedImages[role]} label={label} onOpen={setPreviewImage} />
          )}
        </div>
      );
    });

  const fallbackLabels = useMemo(
    () => getGalleryFallbackLabels(staged, platform, bubbleFallback),
    [staged, platform, bubbleFallback],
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

        {partial?.aiBackground === "pending" && <p role="status">AI 배경 만드는 중</p>}
        {partial?.aiBackground === "failed" && <p role="status">AI 배경을 만들지 못했어요</p>}
        {backgroundCandidates && <div className="grid grid-cols-2 gap-2" aria-label="채팅 배경 후보">
          {backgroundCandidates.map(candidate => candidate.status === "failed" ? (candidate.source === "ai" ? <p key={candidate.id} role="status">AI 배경을 만들지 못했어요</p> : null) : (
            <button key={candidate.id} type="button" className="rounded-xl border border-tt-line-strong p-2 text-left" aria-pressed={(aiProject?.applied?.background ?? staged?.manifest.plan.backgroundDefault) === candidate.id} disabled={applying || !onSelectBackground || aiProject?.jobId !== staged?.jobId || !candidate.assetPath || !stagedFileUrls.has(candidate.assetPath)} onClick={async () => {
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
              <span>{candidate.source === "code" ? "코드 배경" : "AI 배경"}</span>
            </button>
          ))}
        </div>}
        {backgroundCandidates && aiProject?.jobId !== staged?.jobId && <p className="tt-ai-hint">테마를 적용한 뒤 배경을 선택할 수 있어요.</p>}

        {staged ? (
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
                          label={ROLE_LABELS[role] ?? role}
                          onOpen={setPreviewImage}
                        />
                        {canRecolorBubbles(currentRoleDraft) && onBubbleEdit && <button type="button" aria-label={`${ROLE_LABELS[role] ?? role} 색 바꾸기`} className="absolute right-1 top-1 grid size-8 place-items-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-sm hover:bg-neutral-100" onClick={e => { e.stopPropagation(); onBubbleEdit(role); }}><Pencil size={14} aria-hidden="true" /></button>}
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
                    {visibleTrailing.map((role) => (
                      <div key={role} className="tt-ai-gallery-card">
                        <AssetThumbnail
                          url={generatedImages[role]}
                          label={ROLE_LABELS[role] ?? role}
                          onOpen={setPreviewImage}
                        />
                        <span className="tt-ai-gallery-label">{ROLE_LABELS[role] ?? role}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="tt-ai-hint">
                {staged.source === "fixture" ? "테스트 픽스처" : `작업 ${staged.jobId}`} · 에셋 {staged.files.size}개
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
                const label = (item.role && ROLE_LABELS[item.role]) || (item.group === "background" ? "배경" : item.group === "character" ? "캐릭터" : item.group === "partner" ? "상대 캐릭터" : item.role ?? "키트");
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
        ) : (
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
              {bubbleFallback.issues[0] && <p className="mt-0.5 text-tt-ink-soft">{bubbleFallback.issues[0]}</p>}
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
