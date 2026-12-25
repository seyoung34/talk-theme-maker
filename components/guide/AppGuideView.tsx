import Link from "next/link";
import { Archive, CloudUpload, LayoutGrid, Palette } from "lucide-react";
import { appThemeFileNotice } from "@/lib/runtime/appChannel";

const steps = [
  { icon: LayoutGrid, title: "고르기", body: "템플릿에서 마음에 드는 테마를 고르거나, AI 만들기에서 원하는 분위기를 적어 새로 만들어요." },
  { icon: Palette, title: "꾸미기", body: "미리보기에서 바꾸고 싶은 곳을 누르면 배경, 색, 아이콘, 말풍선을 바꿀 수 있어요." },
  { icon: CloudUpload, title: "저장", body: "오른쪽 위 메뉴(···)에서 ‘계정에 저장’을 누르면 완성한 테마가 내 계정에 저장돼요. 내 테마에서 저장 상태를 볼 수 있어요." },
  { icon: Archive, title: "받기", body: appThemeFileNotice },
];

/** 앱의 이용 방법. 웹 가이드의 영상에는 웹 메뉴와 파일 설치 화면이 찍혀 있어 쓰지 않는다. */
export function AppGuideView() {
  return (
    <div className="mx-auto grid max-w-xl gap-3">
      <h1 className="sr-only">이용 방법</h1>
      <ol className="grid gap-3">
        {steps.map(({ icon: Icon, title, body }, index) => (
          <li key={title} className="flex gap-4 rounded-[18px] border border-tt-line bg-tt-surface p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-tt-surface-quiet"><Icon size={22} aria-hidden="true" /></span>
            <div className="min-w-0"><h2 className="text-lg font-bold">{index + 1}. {title}</h2><p className="mt-1 text-sm leading-6 text-tt-ink-soft">{body}</p></div>
          </li>
        ))}
      </ol>
      <Link href="/template" className="mt-2 inline-flex min-h-12 items-center justify-center rounded-full bg-tt-ink px-6 font-semibold text-tt-surface">템플릿 고르기</Link>
    </div>
  );
}
