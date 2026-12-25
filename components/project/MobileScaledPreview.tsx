"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

const referenceSizeBySection: Record<string, { width: number; height: number }> = {
  chatroom: { width: 310, height: Math.round((310 * 2123) / 1080) },
  passcode: {
    width: 366,
    height: Math.round((310 * 2340) / 1080) + 40,
  },
  // ProjectPreviewPanel은 섹션 전환 깜빡임을 막으려고 채팅방 프리뷰를 항상 invisible로
  // 함께 렌더한다. 그 세로로 긴 채팅방 폰이 공유 grid 행 높이를 chatroom 높이(~610)로
  // 밀어올려, common 섹션의 실제 렌더 높이도 항상 그만큼이 된다. 따라서 common 기준 높이는
  // 자체 콘텐츠가 아니라 chatroom 높이에 맞춰야 잘리지 않는다(콘텐츠는 그 안에서 중앙 정렬).
  common: { width: 360, height: Math.round((310 * 2123) / 1080) },
};
const defaultReferenceSize = { width: 310, height: Math.round((310 * 2340) / 1080) };

type MobileScaledPreviewPlacement = "center" | "raised";

export function MobileScaledPreview({
  section,
  placement = "center",
  isResizing = false,
  framed = true,
  children,
}: {
  section: string;
  placement?: MobileScaledPreviewPlacement;
  isResizing?: boolean;
  /** 채팅방·메인·탭·더보기가 기기 프레임 안에 그려질 때: 프레임 비율(1080×2340)로 기준 크기를 잡는다. 잠금·공통은 그대로다. */
  framed?: boolean;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  // 섹션 전환은 즉시 반영해야 하므로, section이 바뀐 커밋에서는 transition을 끈다.
  const [prevSection, setPrevSection] = useState(section);
  // 첫 크기 보정도 같은 이유로 transition 없이 시작한다(기준 크기에서 줄어드는 모습이 보이지 않게).
  const [sectionSwitching, setSectionSwitching] = useState(true);
  if (section !== prevSection) {
    setPrevSection(section);
    setSectionSwitching(true);
  }
  const framedSection = framed && section !== "common" && section !== "passcode";
  const reference = framedSection ? defaultReferenceSize : (referenceSizeBySection[section] ?? defaultReferenceSize);
  const scaledSize = useMemo(
    () => ({
      width: reference.width * scale,
      height: reference.height * scale,
    }),
    [reference.height, reference.width, scale],
  );

  // 첫 페인트 전에 재서 폰이 처음부터 최종 크기로 보이게 한다.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateScale = () => {
      const { clientWidth, clientHeight } = container;
      if (!clientWidth || !clientHeight) return;
      const nextScale = Math.min(clientWidth / reference.width, clientHeight / reference.height, 1);
      setScale(Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 1);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    return () => observer.disconnect();
  }, [reference.width, reference.height]);

  // 섹션 전환에 따른 크기/스케일 보정이 끝난 뒤 transition을 다시 켠다(더블 rAF로 한 프레임 확보).
  useEffect(() => {
    if (!sectionSwitching) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setSectionSwitching(false));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [sectionSwitching]);

  const noTransition = isResizing || sectionSwitching;

  // 여기서 자르지 않는다. 폰 아래 끝이 이 상자의 끝과 같아서, 자르면 폰 그림자가 시트 바로 위에서 가로선으로 끊긴다.
  // 넘친 부분은 바깥 미리보기 영역(`data-editor-preview-area`)이 자르고 시트가 덮는다.
  return (
    <div ref={containerRef} data-mobile-scaled-preview="" className={`flex h-full w-full justify-center ${placement === "raised" ? "items-start" : "items-center"}`}>
      <div
        className="relative shrink-0"
        style={{
          width: scaledSize.width,
          height: scaledSize.height,
          transition: noTransition ? "none" : "width var(--tt-time-panel-enter) var(--tt-ease-layout), height var(--tt-time-panel-enter) var(--tt-ease-layout)",
        }}
      >
        <div
          className="absolute left-1/2 top-0"
          style={{
            width: reference.width,
            height: reference.height,
            transform: `translateX(-50%) scale(${scale})`,
            transformOrigin: "top center",
            transition: noTransition ? "none" : "transform var(--tt-time-panel-enter) var(--tt-ease-layout)",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
