"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef } from "react";
import { useAppBack } from "@/components/runtime/useAppBack";
import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import type { ParticleSource } from "./promptParticles";

const descriptions: Record<string, string> = {
  "wobbly-handdrawn": "조금씩 흔들리는 연필 선에 손으로 그린 느낌이 살아 있어요. 따뜻한 크림색 바탕에 은은한 색을 얹어요.",
  "pixel-art": "작은 도트를 쌓아 또렷한 윤곽과 계단 모양의 선을 만들어요. 파스텔 색감으로 레트로 게임의 분위기를 부드럽게 살려요.",
  "glossy-3d": "둥글고 도톰한 형태에 반짝이는 빛을 더해요. 매끈한 장난감처럼 입체감이 느껴져요.",
  "silly-doodle": "툭툭 끊기는 낙서 선과 단순한 색면을 써요. 살짝 어긋난 모양이 장난스럽고 편안한 느낌을 줘요.",
};

export default function AiTemplateModal({ template, trigger, onClose, onUse }: {
  template: AiPromptTemplate;
  trigger: HTMLButtonElement;
  onClose: () => void;
  onUse: (source: ParticleSource) => void;
}) {
  const preview = useRef<HTMLImageElement>(null);
  const applying = useRef(false);
  useAppBack(true, onClose);
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--tt-scrim)]" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!applying.current && trigger.isConnected) trigger.focus({ preventScroll: true });
          }}
          className="fixed left-1/2 top-1/2 z-50 grid max-h-[92dvh] w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-tt-panel bg-tt-surface p-5 text-tt-ink shadow-tt-dialog"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-xl font-bold">{template.title}</Dialog.Title>
            <Dialog.Close aria-label="닫기" className="grid size-11 place-items-center rounded-full hover:bg-tt-surface-quiet"><X size={20} /></Dialog.Close>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={preview} src={template.thumbnail} alt={`${template.title} 스타일 미리보기`} className="mx-auto aspect-square max-h-[36dvh] w-full rounded-tt-control object-contain" />
          <Dialog.Description className="text-sm leading-6">
            {descriptions[template.styleTemplateId ?? template.id] ?? "예시의 선과 색감, 질감을 살려 그려요. 원하는 분위기에 맞춰 주제나 사진을 자유롭게 바꿔 보세요."}
          </Dialog.Description>
          <p className="rounded-tt-control bg-tt-surface-quiet p-3 text-sm leading-5 text-tt-ink-soft"><strong>예시 테마</strong> · {template.promptKo}</p>
          <button type="button" className="tt-press min-h-12 rounded-full bg-tt-ink font-bold text-tt-on-ink" onClick={() => {
            const image = preview.current;
            if (!image) return;
            applying.current = true;
            onUse({ image, rect: image.getBoundingClientRect() });
          }}>이 스타일 사용하기</button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
