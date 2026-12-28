"use client";

import { androidFixedLightSurface, androidSelectedChipBackground } from "@/lib/theme/android/fixedSurfaces";
import { Gift, Plus, Search, Settings, UserPlus, UserRound } from "lucide-react";
import { type TemplatePreviewVisual } from "@/lib/theme/systemTemplates/preview";
import { chatListPreviewRows, previewAdBanner, previewLabels, previewTabs, updateProfileNames, friendBirthdayRows, previewBadgeColor, type PreviewTabKey } from "@/lib/theme/systemTemplates/previewScreenData";

function ScreenAvatar({ src, sizeClass = "size-10" }: { src?: string; sizeClass?: string }) {
  return (
    <span className={`grid ${sizeClass} shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--color-primary-container)]/55`}>
      {src ? <img src={src} alt="" className="object-cover w-full h-full" /> : <UserRound className="size-1/2 text-[var(--color-on-primary-container)]" aria-hidden="true" />}
    </span>
  );
}

// palette-guard:allow-preview-start
// 광고 예시 배너 (테마와 무관)
function PreviewAdBanner() {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-[10px] bg-[#f1f3f5] px-2 py-1.5" aria-label={previewAdBanner.ariaLabel}>
      <span className="grid h-8 w-11 place-items-center rounded-md bg-[#e2e5e9] text-[8px] font-bold tracking-[0.08em] text-[#868e96]" aria-hidden="true">{previewAdBanner.badge}</span>
      <span className="min-w-0">
        <strong className="block truncate text-[9.5px] font-semibold text-[#343a40]">{previewAdBanner.title}</strong>
        <span className="mt-0.5 block truncate text-[8px] font-medium text-[#868e96]">{previewAdBanner.description}</span>
      </span>
    </div>
  );
}

// 하단 탭바 (테마 실제 탭 아이콘 반영)
function PreviewTabBar({ visual, active }: { visual: TemplatePreviewVisual; active: PreviewTabKey }) {
  const icons = visual.tabIcons ?? {};
  // 5개 모두 기본(비포커스) 아이콘. 굽는 쪽 drawTabBar와 같은 규칙이다.
  return (
    <div
      className="grid grid-cols-5 items-center border-t border-black/5 bg-cover bg-center px-1 pb-1.5 pt-1"
      style={{ backgroundColor: visual.tabBackgroundColor, backgroundImage: visual.tabBackgroundImage ? `url(${visual.tabBackgroundImage})` : undefined }}
    >
      {previewTabs.map((tab) => (
        <div key={tab.key} className="grid justify-items-center gap-0.5">
          <span className="relative grid size-5 place-items-center">
            {icons[tab.key] ? (
              <img src={icons[tab.key]} alt="" className="object-contain w-full h-full" style={{ opacity: active === tab.key ? 1 : 0.55 }} />
            ) : (
              <span className="size-3.5 rounded-[5px] bg-black/15" style={{ opacity: active === tab.key ? 0.85 : 0.4 }} aria-hidden="true" />
            )}
            {tab.badge ? (
              <span className="absolute -right-1 -top-1 grid h-2.5 min-w-2.5 place-items-center rounded-full px-0.5 text-[6px] font-black leading-none text-white" style={{ backgroundColor: previewBadgeColor }}>
                {tab.badge}
              </span>
            ) : null}
          </span>
          <span className={`text-[7.5px] ${active === tab.key ? "font-black" : "font-semibold"}`} style={{ color: active === tab.key ? visual.titleColor : visual.descriptionColor }}>{tab.label}</span>
        </div>
      ))}
    </div>
  );
}

// 친구메인탭
export function FriendsScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  const avatars = [visual.profileImage, visual.profileImage2 ?? visual.profileImage, visual.profileImage3 ?? visual.profileImage];
  return (
    <div
      className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-cover bg-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <div className="flex items-center gap-2 px-3 py-2.5" style={{ backgroundColor: visual.mainHeaderColor, color: visual.mainHeaderForegroundColor }}>
        <ScreenAvatar src={avatars[0]} sizeClass="size-6" />
        <strong className="flex-1 text-[12px] font-bold">{previewLabels.myProfile}</strong>
        <div className="flex items-center gap-2">
          <Search className="size-3.5" aria-hidden="true" />
          <UserPlus className="size-3.5" aria-hidden="true" />
          <Gift className="size-3.5" aria-hidden="true" />
          <Settings className="size-3.5" aria-hidden="true" />
        </div>
      </div>

      <div className={`grid content-start gap-2 px-3 overflow-hidden ${visual.platform === "android" ? "pb-2" : "py-2"}`}>
        {visual.platform === "android" ? (
          // 칩 배경은 카카오톡 Android 고정색이고, 줄 뒤에는 헤더 배경색 띠가 이어진다.
          <div className="-mx-3 flex gap-1.5 px-3 py-2" style={{ backgroundColor: visual.mainHeaderColor }}>
            <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ backgroundColor: androidSelectedChipBackground, color: visual.mainBackgroundColor }}>{previewLabels.friends}</span>
            <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ backgroundColor: androidFixedLightSurface, color: visual.titleColor }}>{previewLabels.recommend}</span>
          </div>
        ) : (
          <div className="flex gap-1.5">
            <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ backgroundColor: visual.titleColor, color: visual.mainBackgroundColor }}>{previewLabels.friends}</span>
            <span className="rounded-full border px-2.5 py-1 text-[10px] font-bold" style={{ borderColor: visual.titleColor, color: visual.titleColor }}>{previewLabels.recommend}</span>
          </div>
        )}

        <PreviewAdBanner />

        <span className="px-0.5 text-[11px] font-bold" style={{ color: visual.sectionTitleColor }}>{previewLabels.updates}</span>
        <div className="grid grid-cols-5 gap-1 px-0.5">
          {updateProfileNames.map((name, index) => (
            <div key={name} className="grid min-w-0 gap-1 justify-items-center">
              <div className="relative">
                <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-8" />
                {index > 0 ? <span className="absolute -top-0.5 left-1 size-1.5 rounded-full bg-[#ff7246]" aria-hidden="true" /> : null}
              </div>
              <span className="block w-full truncate text-center text-[7px] font-medium leading-[1.1]" style={{ color: visual.titleColor }}>{name}</span>
            </div>
          ))}
        </div>

        <span className="my-0.5 block h-px w-full" style={{ backgroundColor: visual.bodyCellBorderColor }} aria-hidden="true" />

        <span className="px-0.5 text-[11px] font-bold" style={{ color: visual.sectionTitleColor }}>{previewLabels.birthdays}</span>
        {friendBirthdayRows.map((row, index) => (
          <div key={row.name} className="flex items-center gap-2.5 px-0.5 py-0.5">
            <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-9" />
            <div className="min-w-0">
              <strong className="block truncate text-[12px] font-bold leading-tight" style={{ color: visual.titleColor }}>{row.name}</strong>
              <span className="block truncate text-[10px] font-medium leading-tight" style={{ color: visual.descriptionColor }}>{row.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <PreviewTabBar visual={visual} active="friends" />
    </div>
  );
}

// 채팅목록탭
export function ChatsScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  const avatars = [visual.profileImage, visual.profileImage2 ?? visual.profileImage, visual.profileImage3 ?? visual.profileImage];
  return (
    <div
      className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] bg-cover bg-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <div className="flex items-center gap-2 px-3 py-2.5" style={{ backgroundColor: visual.mainHeaderColor, color: visual.mainHeaderForegroundColor }}>
        <strong className="flex-1 text-[13px] font-bold">{previewLabels.chats}</strong>
        <Search className="size-3.5" aria-hidden="true" />
        <Plus className="size-3.5" aria-hidden="true" />
      </div>

      <div className="grid content-start gap-2 px-3 py-2 overflow-hidden">
        <PreviewAdBanner />
        {chatListPreviewRows.map((row, index) => (
          <div key={row.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 py-0.5">
            <ScreenAvatar src={avatars[index % avatars.length]} sizeClass="size-9" />
            <div className="min-w-0">
              <strong className="block truncate text-[12px] font-bold leading-tight" style={{ color: visual.titleColor }}>{row.name}</strong>
              <span className="block truncate text-[10px] font-medium leading-tight" style={{ color: visual.paragraphColor }}>{row.message}</span>
            </div>
            <div className="grid gap-1 justify-items-end">
              <span className="text-[8.5px] font-medium" style={{ color: visual.paragraphColor, opacity: 0.85 }}>{row.time}</span>
              {row.unread > 0 ? (
                <span className="grid h-3.5 min-w-3.5 place-items-center rounded-full px-1 text-[8px] font-black leading-none text-white" style={{ backgroundColor: previewBadgeColor }}>{row.unread}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <PreviewTabBar visual={visual} active="chats" />
    </div>
  );
}

// 기본 프로필 사진 — profile_image_1 하나만 보여 준다(굽는 쪽 drawProfileScreen과 같은 구성).
export function ProfileScreenPreview({ visual }: { visual: TemplatePreviewVisual }) {
  return (
    <div
      className="grid h-full place-content-center gap-3 bg-cover bg-center px-6 justify-items-center"
      style={{ backgroundColor: visual.mainBackgroundColor, backgroundImage: visual.mainBackgroundImage ? `url(${visual.mainBackgroundImage})` : undefined }}
    >
      <ScreenAvatar src={visual.profileImage} sizeClass="size-28" />
      <p className="text-[11px] font-bold" style={{ color: visual.descriptionColor }}>{previewLabels.profilePhoto}</p>
    </div>
  );
}
// palette-guard:allow-preview-end
