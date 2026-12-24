"use client";
import Link from "next/link";
export function AppModeNotice({ children, embedded = false }: { children: React.ReactNode; embedded?: boolean }) {
  const Container = embedded ? "section" : "main";
  return <Container className="mx-auto grid max-w-xl gap-6 px-6 py-16"><h1 className="text-xl font-bold">{children}</h1><div className="flex gap-6"><button type="button" onClick={() => window.history.back()}>뒤로가기</button><Link href="/account">마이페이지</Link></div></Container>;
}
