import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import BubbleCanvasPreview from "@/components/preview/BubbleCanvasPreview";
import { ChatroomHeader } from "@/components/preview/factory/chatroom/ChatroomHeader";
import { ChatroomInputBarV2 } from "@/components/preview/factory/chatroom/ChatroomInputBar";
import { chatroomHeaderButtonBackground } from "@/components/preview/factory/chatroom/layout";
import { getContrastingHeaderColor, getReadableTextColor } from "@/lib/theme/preview/headerContrast";
import { loadSharedImage } from "@/lib/theme/preview/sharedImageCache";
import { getPreviewBubble, type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import { chatroomPreviewContentTopRatio, chatroomPreviewMessages } from "@/lib/theme/systemTemplates/previewScreenData";

/**
 * 갤러리 모달의 채팅방 화면. 헤더와 입력바는 편집기 프리뷰의 컴포넌트를 그대로 쓴다.
 * 같은 화면을 굽는 `screenPreview.ts`의 `drawChatroomScreen`과 배치를 맞춘다.
 */
export default function ChatroomScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  const foreground = useHeaderForeground(visual.chatBackgroundImage, visual.chatBackgroundColor);
  return (
    <div
      className="relative h-full overflow-hidden bg-cover bg-center [container-type:inline-size]"
      style={{ backgroundColor: visual.chatBackgroundColor, backgroundImage: visual.chatBackgroundImage ? `url(${visual.chatBackgroundImage})` : undefined }}
    >
      <div className="absolute inset-0 grid content-start gap-2 overflow-hidden px-3" style={{ paddingTop: `${chatroomPreviewContentTopRatio * 100}cqw` }}>
        {chatroomPreviewMessages.map((message, index) => (
          <ChatroomBubble key={index} visual={visual} {...message} timeColor={foreground} />
        ))}
      </div>
      {/* 편집기에서는 슬롯을 고르는 버튼이지만 여기서는 그림이다. */}
      <div inert aria-hidden="true">
        <ChatroomHeader platform={visual.platform} foreground={foreground} iconColor={visual.chatInput.menuIconColor} buttonBackground={chatroomHeaderButtonBackground} />
        <ChatroomInputBarV2 platform={visual.platform} iosAppearance {...visual.chatInput} />
      </div>
    </div>
  );
}

/** 배경 이미지 윗부분의 밝기로 헤더 글자색을 고른다. 이미지를 읽지 못하면 배경색으로 정한다. */
function useHeaderForeground(imageUrl: string | undefined, backgroundColor: string) {
  const [measured, setMeasured] = useState<{ url: string; color: string } | null>(null);
  useEffect(() => {
    if (!imageUrl) return;
    let active = true;
    void loadSharedImage(imageUrl)
      .then((image) => { if (active) setMeasured({ url: imageUrl, color: getContrastingHeaderColor(image) }); })
      .catch(() => { /* 배경색 기준으로 남는다. */ });
    return () => { active = false; };
  }, [imageUrl]);
  return measured && measured.url === imageUrl ? measured.color : getReadableTextColor(backgroundColor);
}

function ChatroomBubble({ visual, mine, variant, text, time, timeColor }: { visual: TemplatePreviewVisual; mine: boolean; variant: 1 | 2; text: string; time: string; timeColor: string }) {
  const { image, sourceName, edit, textColor, fillColor } = getPreviewBubble(visual, mine, variant);
  const timeLabel = <span className="mb-0.5 text-[7px] font-medium" style={{ color: timeColor }}>{time}</span>;
  return (
    <div className={`flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"}`}>
      {!mine ? (
        <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--color-primary-container)]/55">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {visual.profileImage ? <img src={visual.profileImage} alt="" className="h-full w-full object-cover" /> : <UserRound className="size-1/2 text-[var(--color-on-primary-container)]" aria-hidden="true" />}
        </span>
      ) : null}
      {mine ? timeLabel : null}
      {image ? (
        <BubbleCanvasPreview imageUrl={image} sourceName={sourceName} platform={visual.platform} slot={mine ? "me" : "you"} edit={edit} text={text} textColor={textColor} fillColor={fillColor} scale={0.24} className="shrink-0" />
      ) : (
        <span
          className={`max-w-[68%] px-2.5 py-1.5 text-[11px] font-medium leading-snug ${mine ? "rounded-[14px] rounded-br-[4px]" : "rounded-[14px] rounded-bl-[4px]"}`}
          style={{ backgroundColor: fillColor, color: textColor }}
        >
          {text}
        </span>
      )}
      {!mine ? timeLabel : null}
    </div>
  );
}
