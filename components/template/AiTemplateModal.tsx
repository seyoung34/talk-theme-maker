"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef } from "react";
import { useAppBack } from "@/components/runtime/useAppBack";
import type { AiPromptTemplate } from "@/lib/theme/aiPromptTemplates";
import type { ParticleSource } from "./promptParticles";

function styleDescription(id: string) {
  switch (id) {
    case "handdrawn":
    case "wobbly-handdrawn":
      return "펜으로 꾹꾹 눌러 그린 듯한 흔들리는 손그림 선과 따뜻한 종이 질감을 살려줘요. 아기자기하고 포근한 분위기의 테마에 잘 어울려요.";
    case "paper":
    case "soft-paper-cut":
      return "무광 색종이를 겹쳐 오려 붙인 듯한 둥글고 부드러운 입체감으로 표현해요. 차분하고 깔끔한 파스텔 톤 테마에 잘 어울려요.";
    case "pixel":
    case "pixel-art":
      return "네모난 색 조각이 모여 옛 게임처럼 또렷하고 귀여운 윤곽을 만들어요. 말풍선도 각진 모양으로 어우러져 레트로한 느낌을 살려줘요.";
    case "3d":
    case "glossy-3d":
      return "외곽선 없이 은은한 명암과 광택으로 말랑하고 둥근 입체감을 표현해요. 매끈하고 귀여운 3D 오브젝트 느낌의 테마에 잘 어울려요.";
    case "doodle":
    case "silly-doodle":
      return "그림판으로 쓱쓱 그린 듯 어긋난 선과 유쾌한 낙서 감성으로 완성해요. 가볍고 재치 있는 분위기의 테마에 잘 어울려요.";
    default:
      return "미리보기의 선과 색감, 질감을 살려 그려요. 원하는 분위기에 맞춰 주제나 사진을 자유롭게 바꿔 보세요.";
  }
}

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
            {styleDescription(template.styleTemplateId ?? template.id)}
          </Dialog.Description>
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
