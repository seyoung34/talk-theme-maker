"use client";

import { useRef } from "react";
import { ImagePlus, Info, LoaderCircle, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { BubbleBuilderEditorProps, BubbleBuilderDialogProps, BubbleBuilderEditorHandle } from "./bubble-builder/types";
import { BuilderSection, ColorField, RangeField } from "./bubble-builder/BuilderFields";
import { decorationMimeTypes } from "./bubble-builder/builderUtils";
import { BubblePreview } from "./bubble-builder/BubblePreview";

import { useBubbleBuilderEditor } from "./bubble-builder/useBubbleBuilderEditor";

export function BubbleBuilderEditor({ side, variant, slotLabel, platform, initialSpec, initialDecorationFiles, replacesExisting = false, onApply, onDecorationReadPendingChange, active = true, ref, fill = false, onClose, closeOnApply = true, onCloseCancelled }: BubbleBuilderEditorProps) {
  const {
    spec,
    decorationUrls,
    decorationSizes,
    decorationContentBoxes,
    selectedLayerId,
    setSelectedLayerId,
    isApplying,
    error,
    dragActive,
    setDragActive,
    activeTab,
    setActiveTab,
    closeConfirmOpen,
    setCloseConfirmOpen,
    isDesktop,
    layers,
    enqueueDecorationFile,
    removeLayer,
    patchLayer,
    collidingLayerIds,
    stretchedLayerIds,
    decorationCollision,
    decorationStretched,
    updateDesign,
    updateCanvasSize,
    apply,
    hasPendingDecorationReads,
    requestClose,
    radiusMax,
  } = useBubbleBuilderEditor({
    side,
    variant,
    slotLabel,
    platform,
    initialSpec,
    initialDecorationFiles,
    onApply,
    onDecorationReadPendingChange,
    active,
    ref,
    fill,
    onClose,
    closeOnApply,
    onCloseCancelled,
  });

  const bubbleSection = (
    <BuilderSection compact={!isDesktop}>
      <div className={`grid grid-cols-2 ${isDesktop ? "gap-3" : "gap-x-3 border-b border-tt-line pb-1"}`}>
        <ColorField compact={!isDesktop} label="배경색" value={spec.design.fill} onChange={(fill) => updateDesign({ fill })} />
        <ColorField compact={!isDesktop} label="테두리색" value={spec.design.borderColor} onChange={(borderColor) => updateDesign({ borderColor })} />
      </div>
      <RangeField compact={!isDesktop} label="테두리 굵기" value={spec.design.borderWidth} min={0} max={10} onChange={(borderWidth) => updateDesign({ borderWidth })} />
      <RangeField compact={!isDesktop} label="모서리 둥글기" value={spec.design.radius} min={0} max={radiusMax} onChange={(radius) => updateDesign({ preset: "rounded", radius })} />
      {/*
        `말풍선 크기(작게/기본/크게)`를 없앴다.

        이 값은 화면에 보이는 말풍선 크기를 바꾸지 않는다. 9-slice에서 보이는 말풍선 가로는
        `글자폭 + 2 × (테두리 굵기 + 10 + 둥글기 × 0.29)`이고 본체 배율이 들어가지 않는다.
        실제로 바뀌는 것은 프레임 대비 투명 여백((프레임 - 본체) / 2)뿐인데, 그건 프레임 손잡이가
        반대 방향으로 조절하는 바로 그 값이다 — 컨트롤 두 개가 한 결과를 두고 씨름했고, `크게`를
        고르면 채팅방에서 말풍선이 차지하는 최소 폭이 오히려 줄었다.
        `작게`(0.8)는 group에서 이미 고장나 있었다. 본체 95×60에서 content 높이가 24px 바닥에
        눌려 테두리·둥글기 조절이 화면에 반영되지 않는다.

        저장된 값은 계속 읽는다(`getVariantMetrics`). 1로 눌러 버리면 이미 만들어 둔 테마의
        여백이 조용히 달라진다.
      */}
      {/* 프레임 크기는 숫자보다 눈으로 맞추는 값이라 미리보기의 손잡이로 옮겼다. */}
      <p className={`${isDesktop ? "text-[11px]" : "border-t border-tt-line pt-1.5 text-[10px] leading-4"} font-bold text-tt-ink-muted`}>프레임(점선)은 장식이 삐져나올 자리예요. 미리보기의 손잡이를 끌어 넓힐 수 있어요.</p>
    </BuilderSection>
  );

  const decorationSection = (
    <BuilderSection compact={!isDesktop}>
      <div
        data-testid="bubble-decoration-dropzone"
        className={`${isDesktop ? "rounded-2xl border-2 p-3" : "rounded-lg border px-3 py-2"} border-dashed transition ${dragActive ? "border-tt-line-strong bg-tt-surface-quiet ring-4 ring-tt-focus-ring/20" : "border-tt-line-strong bg-tt-surface-faint"}`}
        onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragLeave={(event) => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }}
        onDrop={(event) => { event.preventDefault(); setDragActive(false); void enqueueDecorationFile(Array.from(event.dataTransfer.files).find((file) => decorationMimeTypes.has(file.type)) ?? event.dataTransfer.files[0]); }}
      >
        <label className={`${isDesktop ? "min-h-20 flex-col justify-center gap-1 rounded-xl text-center" : "min-h-12 flex-row gap-2.5 text-left"} flex cursor-pointer items-center text-tt-ink hover:bg-tt-surface/50`}>
          <span className={`${isDesktop ? "gap-2 text-sm" : "grid size-8 shrink-0 place-items-center rounded-md bg-tt-surface text-xs shadow-sm"} flex items-center font-black`}><ImagePlus size={isDesktop ? 19 : 17} /><span className={isDesktop ? "" : "sr-only"}>꾸미기 이미지 추가</span></span>
          <span className={`${isDesktop ? "contents" : "grid min-w-0 gap-0.5"}`}>
            <span className={`${isDesktop ? "hidden" : "text-xs"} font-black`}>꾸미기 이미지 추가</span>
            <span className={`${isDesktop ? "text-[11px]" : "truncate text-[10px]"} font-bold text-tt-ink-soft`}>{isDesktop ? "클릭해서 선택 · Ctrl+V 붙여넣기 · 파일 끌어놓기" : "선택 · 붙여넣기 · 끌어놓기"}</span>
            <span className={`${isDesktop ? "text-[10px]" : "text-[9px]"} font-medium text-tt-ink-muted`}>PNG · JPG · WebP · 여러 장 추가 가능</span>
          </span>
          <input className="hidden" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => { for (const file of Array.from(event.currentTarget.files ?? [])) void enqueueDecorationFile(file); event.currentTarget.value = ""; }} />
        </label>
      </div>
      {layers.length > 0 ? <>
        <div className="grid gap-1.5">
          {layers.map((layer, index) => (
            <button
              key={layer.id}
              type="button"
              aria-pressed={selectedLayerId === layer.id}
              onClick={() => setSelectedLayerId(layer.id)}
              className={`flex items-center gap-2 border text-left text-xs font-bold transition ${isDesktop ? "rounded-xl px-3 py-2" : "rounded-lg px-2 py-1.5"} ${selectedLayerId === layer.id ? "border-tt-line-strong bg-tt-surface-faint text-tt-ink" : "border-tt-line bg-tt-surface text-tt-ink-soft hover:bg-tt-surface-faint"}`}
            >
              <span className="size-7 shrink-0 rounded-md border border-tt-line bg-tt-surface-faint bg-contain bg-center bg-no-repeat" style={{ backgroundImage: decorationUrls[layer.id] ? `url(${decorationUrls[layer.id]})` : undefined }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{layer.sourceName ?? `이미지 ${index + 1}`}</span>
              {collidingLayerIds.includes(layer.id) ? <span className="shrink-0 text-[10px] font-black text-amber-600">겹침</span> : null}
              {stretchedLayerIds.includes(layer.id) ? <span className="shrink-0 text-[10px] font-black text-amber-600">늘어남</span> : null}
            </button>
          ))}
        </div>
        {/*
          둘 다 amber로 둔다. 바로 아래 에러 표시가 rose를 쓰고 있어서, 막지 않는 알림에 rose를
          주면 같은 자리에서 두 색의 뜻이 갈린다.
        */}
        {decorationCollision ? <p className={`${isDesktop ? "rounded-xl p-3 text-xs" : "rounded-lg p-2 text-[10px] leading-4"} border border-amber-200 bg-amber-50 font-bold text-amber-800`}>그림이 <b>글자 영역</b>과 겹쳐요. 투명한 여백만 걸친 것이라면 그대로 두어도 괜찮아요.</p> : null}
        {decorationStretched ? <p className={`${isDesktop ? "rounded-xl p-3 text-xs" : "rounded-lg p-2 text-[10px] leading-4"} border border-amber-200 bg-amber-50 font-bold text-amber-800`}>그림이 <b>늘어나는 선</b>을 지나가요. 긴 메시지에서는 그 부분이 늘어나 보여요.</p> : null}
      </> : null}
    </BuilderSection>
  );

  /**
   * 단계가 아니라 탭이다.
   *
   * 위저드였을 때는 `적용하기`가 마지막 단계에만 있어서, 배경색만 바꾸려는 사람도 `다음`을 눌러
   * 끝까지 가야 했다 — 가장 흔한 경로에 가장 많은 탭이 붙어 있었다. 남은 묶음이 둘뿐이라
   * 순서를 강제할 이유도 없어서, 순서 없는 탭으로 바꾸고 `적용하기`를 항상 띄운다.
   */
  const tabs = [
    { id: "decoration", name: "꾸미기", node: decorationSection },
    { id: "bubble", name: "말풍선", node: bubbleSection },
  ] as const;

  const applyButton = (
    <button type="button" disabled={isApplying || hasPendingDecorationReads} className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-tt-ink px-4 text-sm font-black text-tt-surface hover:bg-tt-ink-soft disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void apply()}>{isApplying ? <LoaderCircle size={18} className="animate-spin" /> : null}{isApplying ? "만드는 중" : "적용하기"}</button>
  );

  const helpPopover = (
    <Popover.Root>
      <Popover.Trigger className="grid size-11 place-items-center rounded-full text-tt-ink-muted hover:bg-tt-surface-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring focus-visible:ring-offset-2 " aria-label="도움말"><Info size={20} /></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={8} align="end" className="z-[92] w-64 rounded-2xl border border-tt-line bg-tt-surface p-4 text-xs font-medium leading-5 text-tt-ink-soft shadow-xl focus:outline-none">
          <p className="mb-2 text-sm font-black text-tt-ink">미리보기 안내</p>
          <ul className="grid gap-1.5">
            <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-4 shrink-0 rounded-sm border border-dashed border-emerald-600/80" /><span><b className="font-bold text-tt-ink">글자 영역</b> · 그림이 여기를 덮으면 메시지가 가려요.</span></li>
            <li className="flex items-center gap-2"><span className="inline-block h-2.5 w-4 shrink-0 rounded-sm bg-sky-400/70" /><span><b className="font-bold text-tt-ink">늘어나는 구간</b> · 긴 메시지에서 늘어나는 곳이에요. 이 선을 가로지르는 그림도 함께 늘어나요.</span></li>
          </ul>
          <p className="mt-3 border-t border-tt-line pt-3">현재 선택한 {slotLabel} 슬롯 하나에만 적용되고, 다른 말풍선은 바뀌지 않아요.</p>
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );

  const closeButton = onClose
    ? <button type="button" disabled={isApplying || hasPendingDecorationReads} onClick={requestClose} className="grid size-11 shrink-0 place-items-center rounded-full text-tt-ink-muted hover:bg-tt-surface-quiet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tt-focus-ring focus-visible:ring-offset-2 disabled:opacity-50 " aria-label="닫기"><X size={20} /></button>
    : null;

  const preview = (
    <BubblePreview
      spec={spec}
      variant={variant}
      layers={layers}
      decorationUrls={decorationUrls}
      decorationSizes={decorationSizes}
      decorationContentBoxes={decorationContentBoxes}
      selectedLayerId={selectedLayerId}
      onSelectLayer={setSelectedLayerId}
      onRemoveLayer={removeLayer}
      onDecorationChange={patchLayer}
      onBodyChange={updateDesign}
      onCanvasSizeChange={updateCanvasSize}
      compactControls={!isDesktop}
    />
  );

  const errorNote = error ? <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700" role="alert">{error}</p> : null;

  const replaceNote = replacesExisting ? <p className="text-xs font-semibold text-tt-ink-muted">적용하면 지금 말풍선을 교체해요</p> : null;

  // 모바일은 꾸미기를 먼저 보여 주되, 각 항목은 이름으로 전환한다.
  const tabList = (
    <div className="grid grid-cols-2 border-b border-tt-line" role="tablist" aria-label="편집 항목">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={`bubble-builder-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          aria-controls="bubble-builder-tabpanel"
          className={`min-h-11 border-b-2 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-tt-focus-ring ${activeTab === tab.id ? "border-tt-ink text-tt-ink" : "border-transparent text-tt-ink-muted hover:text-tt-ink-soft"}`}
          onClick={() => setActiveTab(tab.id)}
        >
          {tab.name}
        </button>
      ))}
    </div>
  );

  /*
    셸을 둘로 나눈다.

    한 벌로 버티던 동안 모바일은 중앙 모달 안의 세로 스크롤이었고, 390px 화면에서 내용 969px 중
    787px만 보였다 — `적용하기`가 열자마자 화면 밖(모달 하단보다 117px 아래)이라, 못 찾고 ✕로
    나가는 것이 자연스러운 결과였다. 캔버스도 386px 안의 한 블록이라 손으로 끌어 맞출 자리가
    없었다. 세로가 귀한 쪽과 가로가 남는 쪽은 배치의 답이 달라서, 한 트리로 둘 다 맞출 수 없다.
  */
  return (
    <>
      {isDesktop ? null : <>{/*
        모바일: 전체 화면. 앱바(적용하기 고정) · 캔버스 · 독립 스크롤 컨트롤.
        높이는 `100dvh`가 아니라 `h-full`로 받는다. 감싸는 `Dialog.Content`가 `inset-0`이라
        이미 확정 높이다. 미리보기 높이만 동적 뷰포트에 맞춰 제한하고, 남은 높이는 설정 패널이
        전부 받는다. 설정이 길어져도 캔버스와 크기 정보는 움직이거나 가려지지 않는다.
      */}
      <section className={`grid min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden bg-tt-surface text-tt-ink ${fill ? "h-full" : "min-h-[40rem]"}`}>
        <header className="flex min-w-0 shrink-0 items-center gap-1 border-b border-tt-line px-2 py-1.5">
          {closeButton}
          <h2 className="min-w-0 flex-1 truncate px-1 text-base font-black">나만의 말풍선 만들기</h2>
          {helpPopover}
          {/*
            적용하기는 앱바에 둔다. 스크롤 맨 아래에 있던 동안에는 열자마자 화면 밖이라,
            버튼을 못 찾고 ✕로 나가면서 편집을 통째로 잃는 일이 구조적으로 일어났다.
          */}
          <button
            type="button"
            disabled={isApplying || hasPendingDecorationReads}
            aria-label={isApplying ? "말풍선 만드는 중" : "적용하기"}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-tt-ink px-2 text-sm font-black text-tt-surface hover:bg-tt-ink-soft disabled:cursor-not-allowed disabled:opacity-50 min-[360px]:px-3.5"
            onClick={() => void apply()}
          >
            {isApplying ? <LoaderCircle size={16} className="animate-spin" /> : null}
            <span aria-hidden="true">{isApplying ? <><span className="min-[360px]:hidden">처리 중</span><span className="hidden min-[360px]:inline">만드는 중</span></> : <>적용<span className="hidden min-[360px]:inline">하기</span></>}</span>
          </button>
        </header>

        <div>
        {replaceNote ? <div className="px-3 pt-1.5">{replaceNote}</div> : null}
        <div className="h-[min(27.0625rem,calc(100vw+3.5625rem))] min-h-0 px-2 py-1.5" data-testid="bubble-builder-preview-region">
          {preview}
        </div>
        </div>

        <section className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] border-t border-tt-line bg-tt-surface" aria-label="말풍선 편집 설정">
          <div className="px-3 pt-1">{tabList}</div>
          <div
            id="bubble-builder-tabpanel"
            role="tabpanel"
            aria-labelledby={`bubble-builder-tab-${activeTab}`}
            data-testid="bubble-builder-controls-scroll"
            className="grid min-h-0 content-start gap-2 overflow-y-auto overscroll-contain px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 [scrollbar-color:var(--tt-line-strong)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-tt-line-strong"
          >
            {tabs.find((tab) => tab.id === activeTab)?.node}
            {errorNote}
          </div>
        </section>
      </section>
      </>}

      {isDesktop ? <>{/*
        데스크톱: 넓은 컬럼은 캔버스가 가진다.
        반대로 두었을 때는 색 두 칸과 슬라이더 두 개가 488px를 쓰고, 손으로 끌어 맞추는 캔버스가
        340px에 눌려 원본보다 작은 0.88배로 그려졌다. 직접 조작이 일어나는 쪽에 자리를 준다.
      */}
      <section className={`grid min-w-0 w-full grid-rows-[auto_minmax(0,1fr)] gap-5 bg-tt-surface p-6 text-tt-ink ${fill ? "h-full" : "min-h-[34rem]"}`}>
        <div className="flex items-start justify-between gap-2">
          {/*
            어느 슬롯에 적용되는지는 도움말 팝오버가 이미 문장으로 설명한다. 헤더에서 같은 말을
            한 줄 더 쓰지 않는다.
          */}
          <div className="grid min-w-0 gap-1">
            <h2 className="min-w-0 text-xl font-black text-tt-ink">나만의 말풍선 만들기</h2>
            {replaceNote}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {helpPopover}
            {closeButton}
          </div>
        </div>

        <div className="grid min-h-0 min-w-0 w-full grid-cols-[minmax(0,1fr)_340px] gap-5">
          <aside className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] gap-3 rounded-2xl bg-tt-surface-faint p-4">
            {preview}
          </aside>

          {/*
            컨트롤만 스크롤한다.

            두 컬럼이 같은 행에 있어서, 예전에는 오른쪽 내용이 길어지면 행이 높아지고 왼쪽 캔버스가
            거기에 늘어났다. 경고 두 줄이 뜨고 사라지는 것만으로 캔버스가 140px 커졌다 작아지고
            배율이 129%↔141%로 흔들렸다 — 장식을 끄는 도중에 그 일이 벌어지면 화면 이동량을
            캔버스 좌표로 되돌리는 나눗셈의 분모가 바뀌어 손끝과 그림이 어긋난다.
            높이를 바깥에서 고정하고 넘치는 쪽만 스크롤시키면, 경고뿐 아니라 레이어 추가·에러·
            무엇이 들고 나든 캔버스가 가만히 있는다.
          */}
          <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4">
            <div className="grid content-start gap-5 overflow-y-auto pr-1 [scrollbar-color:var(--tt-line-strong)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-tt-line-strong">
              {bubbleSection}
              {decorationSection}
              {errorNote}
            </div>
            {/* 적용하기는 스크롤 밖에 둔다. 모바일 앱바와 같은 이유다. */}
            {applyButton}
          </div>
        </div>
      </section>
      </> : null}

      {closeConfirmOpen ? (
        <CloseConfirm
          busy={isApplying}
          onKeepEditing={() => { setCloseConfirmOpen(false); onCloseCancelled?.(); }}
          onDiscard={() => { setCloseConfirmOpen(false); onClose?.(); }}
          onApplyAndClose={() => void apply().then((ok) => { setCloseConfirmOpen(false); if (ok) onClose?.(); else onCloseCancelled?.(); })}
        />
      ) : null}
    </>
  );
}


/**
 * 닫기 전 되묻기.
 *
 * `적용 후 닫기`를 맨 위에 둔다. 여기까지 온 사람은 대체로 적용하기를 못 찾았을 뿐이라
 * 되묻기의 기본 답이 곧 원래 하려던 일이다. 버리는 쪽은 마지막에 두고 색으로만 구분한다.
 */
export function CloseConfirm({ busy, onKeepEditing, onDiscard, onApplyAndClose }: {
  busy: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  onApplyAndClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[95] grid place-items-center bg-[var(--tt-scrim)] p-4" role="dialog" aria-modal="true" aria-label="말풍선 편집 종료 확인">
      <section className="grid w-full max-w-[360px] gap-4 rounded-tt-panel bg-tt-surface p-5 text-tt-ink shadow-tt-dialog">
        <div className="grid gap-1">
          <h3 className="text-lg font-black">적용하지 않은 변경 사항이 있어요</h3>
          <p className="text-sm font-medium leading-6 text-tt-ink-muted">지금 나가면 이번에 바꾼 색·모양과 올린 꾸미기 이미지가 사라져요.</p>
        </div>
        <div className="grid gap-2">
          <button type="button" disabled={busy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-tt-ink px-4 text-sm font-black text-tt-surface hover:bg-tt-ink-soft disabled:cursor-not-allowed disabled:opacity-50" onClick={onApplyAndClose}>
            {busy ? <LoaderCircle size={18} className="animate-spin" /> : null}{busy ? "만드는 중" : "적용 후 닫기"}
          </button>
          <button type="button" disabled={busy} className="min-h-12 rounded-xl border border-tt-line px-4 text-sm font-black text-tt-ink-soft hover:bg-tt-surface-faint disabled:opacity-50" onClick={onKeepEditing}>계속 편집하기</button>
          <button type="button" disabled={busy} className="min-h-11 rounded-xl px-4 text-sm font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50" onClick={onDiscard}>적용하지 않고 나가기</button>
        </div>
      </section>
    </div>
  );
}


export function BubbleBuilderDialog({ open, onOpenChange, ...editorProps }: BubbleBuilderDialogProps) {
  const editorRef = useRef<BubbleBuilderEditorHandle>(null);
  /*
    Esc와 바깥 클릭도 ✕와 같은 길을 타게 한다. Radix는 둘 다 `onOpenChange(false)`로 알려 오는데,
    `open`이 통제 대상이라 여기서 내리지 않으면 열린 채로 남는다. 그 사이에 편집기가 되물을지
    그냥 닫을지 정한다.
  */
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (next) onOpenChange(true); else editorRef.current?.requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="radix-dialog-overlay fixed inset-0 z-[90] bg-[var(--tt-scrim)]" />
        {/*
          어느 쪽이든 바깥 스크롤이 없다.

          모달이 내용에 따라 늘었다 줄면 캔버스도 같이 흔들리고, 가운데 정렬이라 모달 자체가
          위아래로 움직인다. 높이를 여기서 확정하고 안에서 넘치는 부분만 스크롤시킨다.
          `44rem` 상한은 큰 모니터에서 모달이 화면 끝까지 늘어나지 않게 하는 선이다.
        */}
        <Dialog.Content className="radix-dialog-content fixed inset-0 z-[91] overflow-hidden bg-tt-surface focus:outline-none lg:inset-x-3 lg:top-1/2 lg:mx-auto lg:inset-y-auto lg:h-[min(92dvh,44rem)] lg:min-w-0 lg:w-auto lg:max-w-4xl lg:-translate-y-1/2 lg:rounded-tt-panel lg:shadow-tt-dialog">
          <BubbleBuilderEditor {...editorProps} ref={editorRef} active={open} fill onClose={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export { getBubbleEditSignature } from "./bubble-builder/builderUtils";
export type { BubbleBuilderEditorHandle } from "./bubble-builder/types";
