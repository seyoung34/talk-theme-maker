"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { ArrowLeft, ArrowRight, Trash2, X } from "lucide-react";
import { useAppBack } from "@/components/runtime/useAppBack";
import { PreviewPhoneFrame } from "@/components/project/PreviewPhoneFrame";
import ChatroomScreenPreview from "@/components/template/ChatroomScreenPreview";
import { type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import { previewScreens, type PreviewScreenId } from "@/lib/theme/systemTemplates/previewScreenData";
import type { ThemePlatform } from "@/lib/theme/types";
import { usePreferredPlatform } from "@/components/account/PlatformPreference";
import { readLastPlatform } from "@/components/project/lastPlatform";
import { FriendsScreenPreview, ChatsScreenPreview, ProfileScreenPreview } from "./TemplatePreviewScenes";

export type TemplatePreviewModel = {
  title: string;
  eyebrow: string;
  closeLabel: string;
  androidLabel: string;
  iosLabel: string;
  visual: TemplatePreviewVisual;
  /**
   * 미리 구워 둔 화면 이미지(공개 버킷). 있으면 원본 에셋을 받지 않고 이것만 띄운다.
   * 없는 화면은 `visual`로 그리는 기존 DOM 렌더로 떨어진다.
   */
  screenImages?: Partial<Record<PreviewScreenId, string>>;
  availablePlatforms?: ThemePlatform[];
  note?: string;
  onStart: (platform: ThemePlatform, screenId?: PreviewScreenId) => void;
  /** 시작 버튼에 focus·pointerdown이 들어왔다. 고른 플랫폼의 준비를 미리 시작한다. */
  onIntent?: (platform: ThemePlatform) => void;
  onDelete?: () => void;
  deleteLabel?: string;
  /** 시작할 플랫폼이 이미 정해진 작업을 잇는다. 플랫폼별 시작 버튼 대신 이 버튼 하나만 보인다. */
  continueAction?: { label: string; onContinue: (screenId?: PreviewScreenId) => void };
  /** 저장본을 읽기 전이라 어느 플랫폼으로 열지 아직 모른다. */
  startDisabled?: boolean;
};

// 템플릿 미리보기 — 화면 목록과 예시 데이터는 굽는 쪽과 공유한다(previewScreenData).

/**
 * 화면을 넘기는 좌우 버튼.
 *
 * 배경도 테두리도 두지 않는다. 화살표 자체가 바탕색과 충분히 대비되므로 판을 깔지 않아도 읽히고,
 * 프리뷰 옆에서 시선을 덜 가져간다. 보이는 것은 아이콘뿐이지만 클릭 영역은 32px(sm 이상 36px)이다.
 *
 * 판이 없으면 hover에 반응할 면도 없으므로 화살표를 제 방향으로 밀어 낸다. 색만 진해지는 것보다
 * "이쪽으로 넘어간다"가 분명하고, 누를 때는 살짝 줄여 hover가 없는 터치에서도 반응이 보이게 한다.
 */
const screenStepButtonClassName =
  "group grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-on-surface-variant)] transition-colors hover:text-[var(--color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-surface)] sm:size-9";

// 움직임을 싫어하는 사용자에게는 색 변화만 남긴다.
const screenStepIconClassName = "size-5 transition-transform duration-150 ease-out motion-safe:group-active:scale-90";

export function TemplatePreviewModal({ preview, roleStart, isPreviewLoading = false, phoneFrameRef, onClose }: { preview: TemplatePreviewModel; roleStart: boolean; isPreviewLoading?: boolean; /** 전환의 출발 위치를 재는 폰 바깥 상자. */ phoneFrameRef?: Ref<HTMLDivElement>; onClose: () => void }) {
  const preferredPlatform = usePreferredPlatform();
  const [activeScreenIndex, setActiveScreenIndex] = useState(0);
  // 바깥을 눌러서 시작한 클릭만 닫는다. 모달 안에서 드래그하다 바깥에서 손을 떼면 click은 공통 조상인
  // 배경에서 발생하므로, 눌린 곳을 따로 기억하지 않으면 글자를 긁다가 창이 닫힌다.
  const backdropPressRef = useRef(false);
  const activeScreen = previewScreens[activeScreenIndex];
  const activeScreenImage = preview.screenImages?.[activeScreen.id];
  const goToPrevScreen = () => setActiveScreenIndex((current) => (current - 1 + previewScreens.length) % previewScreens.length);
  const goToNextScreen = () => setActiveScreenIndex((current) => (current + 1) % previewScreens.length);
  const canStartAndroid = preview.availablePlatforms?.includes("android") ?? true;
  const canStartIos = preview.availablePlatforms?.includes("ios") ?? true;
  const actions = [
    canStartAndroid ? { platform: "android" as const, label: preview.androidLabel, className: "bg-[var(--color-inverse-surface)] text-[var(--color-inverse-on-surface)]" } : null,
    canStartIos ? { platform: "ios" as const, label: preview.iosLabel, className: "bg-[var(--color-primary-container)] text-[var(--color-on-primary-container)]" } : null,
  ].filter((action): action is { platform: ThemePlatform; label: string; className: string } => Boolean(action));

  useAppBack(true, onClose);
  // 바깥 클릭으로 닫을 수 있으면 키보드에도 같은 수준의 탈출구가 있어야 한다.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose(); // 위에 뜬 확인창이 먼저 처리한 Esc는 넘긴다.
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[var(--tt-scrim)] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${preview.title} 미리보기`}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && backdropPressRef.current) onClose();
      }}
    >
      <section className="grid max-h-[min(92dvh,780px)] w-full max-w-md grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[var(--tt-radius-panel)] bg-[var(--tt-surface)] shadow-tt-dialog">
        <header className="flex items-center justify-between gap-3 py-2 pl-4 pr-2 sm:py-3 sm:pl-5 sm:pr-3">
          <div className="min-w-0">
            <h2 className="truncate font-[var(--font-display)] text-xl font-semibold leading-tight text-[var(--color-on-surface)] sm:text-2xl">{preview.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {preview.onDelete ? (
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--color-error)] transition hover:bg-[var(--color-error-container)] focus-visible:outline-2 focus-visible:outline-[var(--color-error)]"
                type="button"
                onClick={preview.onDelete}
              >
                <Trash2 className="w-4 h-4" />
                {preview.deleteLabel ?? "삭제"}
              </button>
            ) : null}
            <button
              className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--tt-surface)] text-[var(--color-on-surface-variant)] transition hover:bg-[var(--color-surface-low)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-surface)]"
              type="button"
              onClick={onClose}
              aria-label={preview.closeLabel}
            >
              <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* 폰과 화살표 줄이 좁은 화면의 안쪽 폭보다 넓다. 열을 묶어 두지 않으면 시작 버튼까지 같이 넓어져 오른쪽으로 쏠린다. */}
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-auto p-3 sm:p-5">
          <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start justify-items-center gap-3 pt-1">
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                aria-label="이전 화면"
                className={screenStepButtonClassName}
                onClick={goToPrevScreen}
              >
                <ArrowLeft className={`${screenStepIconClassName} motion-safe:group-hover:-translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
              </button>

              <ModalScreenFrame platform={preview.visual.platform} frameRef={phoneFrameRef}>
                {isPreviewLoading ? <ScreenPreviewSkeleton /> : activeScreenImage ? (
                  // 활성 화면만 렌더하므로 브라우저는 지금 보는 한 장만 받는다.
                  // next/image를 쓰지 않는다 — 이미 굽는 단계에서 표시 크기·WebP로 맞춰 둔 이미지라
                  // 최적화기를 한 번 더 태울 이득이 없다.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={activeScreenImage} alt={`${preview.title} ${activeScreen.label} 미리보기`} className="object-cover w-full h-full" decoding="async" />
                ) : (
                  <>
                    {activeScreen.id === "friends" ? <FriendsScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "chats" ? <ChatsScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "chatroom" ? <ChatroomScreenPreview visual={preview.visual} /> : null}
                    {activeScreen.id === "profile" ? <ProfileScreenPreview visual={preview.visual} /> : null}
                  </>
                )}
              </ModalScreenFrame>

              <button
                type="button"
                aria-label="다음 화면"
                className={screenStepButtonClassName}
                onClick={goToNextScreen}
              >
                <ArrowRight className={`${screenStepIconClassName} motion-safe:group-hover:translate-x-1`} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2" aria-live="polite">
              <span className="text-sm font-black text-[var(--color-on-surface)]">{activeScreen.label}</span>
              <div className="flex items-center gap-1">
                {previewScreens.map((screen, index) => (
                  <span
                    key={screen.id}
                    className={`size-1.5 rounded-full ${index === activeScreenIndex ? "bg-[var(--color-inverse-surface)]" : "bg-[var(--color-outline-variant)]"}`}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>

            {/* {preview.note ? <p className="max-w-[280px] text-center text-xs font-semibold leading-5 text-[var(--color-on-surface-variant)]">{preview.note}</p> : null} */}
          </div>

          <div className="grid content-start min-h-0 grid-cols-2 gap-2">
            {preview.continueAction ? <button className="tt-press col-span-2 min-h-12 whitespace-nowrap rounded-full bg-[var(--tt-ink)] px-4 text-sm font-bold text-[var(--tt-on-ink)] transition-colors hover:bg-[var(--tt-ink-soft)]" type="button" onClick={() => preview.continueAction?.onContinue(activeScreen.id)}>{preview.continueAction.label}</button> : roleStart ? <button className="tt-press col-span-2 min-h-12 whitespace-nowrap rounded-full bg-[var(--tt-ink)] px-4 text-sm font-bold text-[var(--tt-on-ink)] transition-colors hover:bg-[var(--tt-ink-soft)]" type="button" disabled={preview.startDisabled} onFocus={() => preview.onIntent?.(preferredPlatform ?? readLastPlatform())} onPointerDown={() => preview.onIntent?.(preferredPlatform ?? readLastPlatform())} onClick={() => preview.onStart(preferredPlatform ?? readLastPlatform(), activeScreen.id)}>선택한 템플릿으로 시작</button> : actions.map((action) => (
              <button key={action.platform} className={`tt-press min-h-12 whitespace-nowrap rounded-full px-4 text-sm font-bold ${actions.length === 1 ? "col-span-2" : ""} ${action.className}`} type="button" disabled={preview.startDisabled} onFocus={() => preview.onIntent?.(action.platform)} onPointerDown={() => preview.onIntent?.(action.platform)} onClick={() => preview.onStart(action.platform, activeScreen.id)}>
                {action.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 상세 에셋을 받는 동안 폰 화면 자리를 지킨다.
 *
 * 헤더·목록·하단 탭바의 골격은 실제 프리뷰와 같은 자리에 두어, 준비가 끝나고 바뀔 때
 * 레이아웃이 튀지 않게 한다. 색은 전부 중립 회색이다. 여기서 템플릿 색을 미리 칠하면
 * 기본 에셋을 보여 주지 않으려던 이유가 그대로 되살아난다.
 */
function ScreenPreviewSkeleton() {
  // `animate-pulse`의 투명도 변화는 옅은 회색 위에서 거의 보이지 않아 멈춘 화면과 구분되지 않는다.
  // 밝은 띠가 지나가는 `skeleton-shimmer`(globals.css)로 로딩 중임을 분명히 한다.
  const blockClassName = "skeleton-shimmer bg-black/10";

  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-[var(--color-surface-low)]" role="status" aria-label="미리보기를 준비하는 중입니다">
      <div className="flex items-center justify-between px-4 h-11">
        <span className={`w-16 h-3 rounded-full ${blockClassName}`} />
        <span className={`rounded-full size-5 ${blockClassName}`} />
      </div>
      <div className="grid content-start gap-3 px-4 py-3">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3">
            <span className={`rounded-full size-9 shrink-0 ${blockClassName}`} />
            <span className={`flex-1 h-4 rounded-full ${blockClassName}`} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-5 items-center gap-3 px-4 h-14 border-t border-[var(--color-outline-variant)]">
        {Array.from({ length: 5 }).map((_, index) => (
          <span key={index} className={`mx-auto rounded-lg size-6 ${blockClassName}`} />
        ))}
      </div>
    </div>
  );
}

const modalPhoneHeight = "min(74vw * 19.5 / 9, 62dvh, 540px)";
// 편집기 폰의 기준 크기(310×671.67)에 대한 비율. 두 폰의 테두리·안쪽 화면·라운드가 같은 비율로 겹친다.
const modalPhoneStyle = { height: modalPhoneHeight, "--phone-unit": `calc(${modalPhoneHeight} / 671.67)` } as CSSProperties;

function ModalScreenFrame({ platform, frameRef, children }: { platform: ThemePlatform; frameRef?: Ref<HTMLDivElement>; children: ReactNode }) {
  return <PreviewPhoneFrame platform={platform} frameRef={frameRef} sizeClassName="w-auto shrink-0" style={modalPhoneStyle}>{children}</PreviewPhoneFrame>;
}
