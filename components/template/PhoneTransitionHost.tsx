"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { EditorSkeletonPage } from "@/components/project/EditorSkeleton";
import { handleStartRoute } from "@/components/template/startAbandonWatch";
import { attachPhoneTransitionHost, handlePhoneTransitionRoute } from "@/components/template/phoneTransition";

/**
 * 페이지가 바뀌어도 남는 전환 레이어. 루트 레이아웃에 한 번만 둔다. 내용은 `phoneTransition`이 직접 넣고 뺀다.
 * `/template`에는 편집기 준비 화면의 원본을 숨겨 두고, 전환이 시작될 때 복제해 쓴다. 경로가 바뀌어도 복제본은 남는다.
 * 레이어는 장식이라 보조기술·포커스·포인터에서 빼고, 준비 안내만 따로 읽히게 한다.
 */
export default function PhoneTransitionHost() {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const skeletonRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const lastPathRef = useRef(pathname);

  useEffect(() => {
    if (!layerRef.current || !statusRef.current) return;
    return attachPhoneTransitionHost(layerRef.current, statusRef.current, () => skeletonRef.current?.firstElementChild ?? null);
  }, []);

  useEffect(() => {
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    handlePhoneTransitionRoute(pathname);
    handleStartRoute(pathname);
  }, [pathname]);

  return (
    <>
      {pathname === "/template" ? <div ref={skeletonRef} hidden><EditorSkeletonPage /></div> : null}
      <div ref={layerRef} aria-hidden="true" inert className="tt-phone-transition-layer" />
      <p ref={statusRef} role="status" className="tt-phone-transition-status" />
    </>
  );
}
