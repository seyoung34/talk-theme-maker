import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CircleAlert, ChevronDown } from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import type { PolicyDocument } from "@/lib/policies/documents";
import type { PublicBusinessInfo } from "@/lib/policies/publicConfig";

export default function PolicyDocumentPage({ document, businessInfo }: { document: PolicyDocument; businessInfo: PublicBusinessInfo }) {
  const missingBusinessInfo = !businessInfo.operatorName || !businessInfo.representativeName || !businessInfo.businessRegistrationNumber || !businessInfo.businessAddress || !businessInfo.supportEmail;
  const privacyEmail = businessInfo.privacyContactEmail || businessInfo.supportEmail;
  const privacyPhone = businessInfo.privacyContactPhone || businessInfo.supportPhone;
  const missingPrivacyContact = !businessInfo.privacyContactName || !privacyEmail;

  return (
    <main className="min-h-screen bg-[var(--tt-canvas)] text-[var(--tt-ink)]">
      <SiteHeader currentPath={`/${document.slug}`} />
      <div className="mx-auto w-full max-w-7xl px-5 py-8 md:px-8 md:py-12">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--tt-line)] bg-tt-surface px-3.5 py-2 text-xs font-black text-[var(--tt-link)] transition hover:bg-[var(--tt-surface-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tt-focus-ring)]"><ArrowLeft size={15} aria-hidden="true" />서비스로 돌아가기</Link>

        <header className="mt-6 max-w-3xl">
          <h1 className="font-[var(--font-display)] text-2xl font-semibold leading-tight tracking-[-0.03em] text-tt-ink sm:text-[28px]">{document.title}</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-7 text-tt-ink-soft">{document.summary}</p>
          <p className="mt-2 text-[13px] text-tt-ink-muted">시행일 {document.effectiveDate} · 서비스 {businessInfo.serviceName}</p>
        </header>

        {document.slug === "support" ? <BusinessInfoPanel businessInfo={businessInfo} missing={missingBusinessInfo} /> : null}
        {document.slug === "privacy" ? <PrivacyContactPanel businessInfo={businessInfo} email={privacyEmail} phone={privacyPhone} missing={missingPrivacyContact} /> : null}

        <div className="mt-7 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
          <details className="group rounded-tt-control border border-tt-line bg-tt-surface lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-bold text-tt-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring [&::-webkit-details-marker]:hidden">목차<ChevronDown size={16} aria-hidden="true" className="text-tt-ink-muted transition-transform group-open:rotate-180" /></summary>
            <PolicyToc document={document} className="px-2 pb-2" linkClassName="flex min-h-11 items-center" />
          </details>
          <nav className="hidden lg:sticky lg:top-24 lg:block" aria-label={`${document.title} 목차`}>
            <PolicyToc document={document} linkClassName="block py-2" />
          </nav>

          <article className="overflow-hidden rounded-tt-panel border border-tt-line bg-tt-surface">
            {document.sections.map((section, index) => (
              <section id={`policy-section-${index + 1}`} key={section.title} className="scroll-mt-24 border-b border-[var(--tt-line)] px-5 py-6 last:border-b-0 sm:px-8 sm:py-8">
                <div className="grid gap-4 sm:grid-cols-[48px_minmax(0,1fr)]">
                  <span className="grid size-10 place-items-center rounded-2xl bg-[var(--tt-surface-quiet)] font-[var(--font-display)] text-lg font-semibold text-[var(--tt-link)]">{String(index + 1).padStart(2, "0")}</span>
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold tracking-[-0.02em] text-[var(--tt-ink)] sm:text-xl">{section.title}</h2>
                    {section.paragraphs?.map((paragraph) => <p key={paragraph} className="mt-3 text-sm leading-7 text-[var(--tt-ink-soft)]">{paragraph}</p>)}
                    {section.items ? <ul className="mt-3 grid gap-2.5">{section.items.map((item) => <li key={item} className="grid grid-cols-[8px_minmax(0,1fr)] gap-3 text-sm leading-7 text-[var(--tt-ink-soft)]"><span className="mt-[10px] size-2 rounded-full bg-[var(--tt-ink)] ring-2 ring-[var(--tt-line)]" aria-hidden="true" /><span>{item}</span></li>)}</ul> : null}
                    {section.table ? <PolicyTable headers={section.table.headers} rows={section.table.rows} /> : null}
                  </div>
                </div>
              </section>
            ))}
          </article>
        </div>

        <Link href="/support" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-tt-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring">고객지원 보기<ArrowUpRight size={16} aria-hidden="true" /></Link>
      </div>
    </main>
  );
}

function PolicyToc({ document, className = "", linkClassName }: { document: PolicyDocument; className?: string; linkClassName: string }) {
  return (
    <ol className={`grid gap-0.5 ${className}`}>
      {document.sections.map((section, index) => (
        <li key={section.title}><a href={`#policy-section-${index + 1}`} className={`${linkClassName} rounded-xl px-2 text-[13px] leading-5 text-tt-ink-soft transition hover:bg-tt-surface-quiet hover:text-tt-ink`}>{section.title}</a></li>
      ))}
    </ol>
  );
}

function BusinessInfoPanel({ businessInfo, missing }: { businessInfo: PublicBusinessInfo; missing: boolean }) {
  const entries = [
    ["운영자/상호", businessInfo.operatorName], ["대표자", businessInfo.representativeName], ["사업자등록번호", businessInfo.businessRegistrationNumber],
    ["통신판매업 신고번호", businessInfo.ecommerceRegistrationNumber], ["사업장 주소", businessInfo.businessAddress], ["고객지원 이메일", businessInfo.supportEmail], ["고객지원 전화", businessInfo.supportPhone],
  ];
  return (
    <section className="mt-7 rounded-[18px] border border-[var(--tt-line)] bg-tt-surface p-5 sm:p-7" aria-labelledby="business-info-title">
      <div className="flex items-start justify-between gap-3"><h2 id="business-info-title" className="text-lg font-bold">사업자·연락처</h2>{missing ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tt-surface-quiet)] px-3 py-1.5 text-[11px] font-black text-[var(--tt-ink-soft)]"><CircleAlert size={14} aria-hidden="true" />출시 전 확인 필요</span> : null}</div>
      <dl className="mt-5 grid gap-px overflow-hidden rounded-tt-control border border-[var(--tt-line)] bg-[var(--tt-line)] sm:grid-cols-2">{entries.map(([label, value]) => <div key={label} className="bg-[var(--tt-surface-faint)] p-4"><dt className="text-[11px] font-bold text-[var(--tt-ink-muted)]">{label}</dt><dd className={`mt-1 text-sm font-extrabold ${value ? "text-[var(--tt-ink)]" : "text-[var(--tt-ink-muted)]"}`}>{value || "운영 정보 확정 후 공개"}</dd></div>)}</dl>
    </section>
  );
}

function PrivacyContactPanel({ businessInfo, email, phone, missing }: { businessInfo: PublicBusinessInfo; email?: string; phone?: string; missing: boolean }) {
  const entries = [
    ["개인정보 보호책임자 또는 담당부서", businessInfo.privacyContactName],
    ["개인정보 문의 이메일", email],
    ["개인정보 문의 전화", phone],
  ];

  return (
    <section className="mt-7 rounded-[18px] border border-[var(--tt-line)] bg-tt-surface p-5 sm:p-7" aria-labelledby="privacy-contact-title">
      <div className="flex items-start justify-between gap-3"><h2 id="privacy-contact-title" className="text-lg font-bold">개인정보 문의처</h2>{missing ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tt-surface-quiet)] px-3 py-1.5 text-[11px] font-black text-[var(--tt-ink-soft)]"><CircleAlert size={14} aria-hidden="true" />출시 전 입력 필요</span> : null}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[var(--tt-ink-soft)]">개인정보 열람·정정·삭제, 처리정지, 동의 철회와 불만 처리를 아래 연락처로 요청할 수 있습니다.</p>
      <dl className="mt-5 grid gap-px overflow-hidden rounded-tt-control border border-[var(--tt-line)] bg-[var(--tt-line)] sm:grid-cols-3">{entries.map(([label, value]) => <div key={label} className="bg-[var(--tt-surface-faint)] p-4"><dt className="text-[11px] font-bold text-[var(--tt-ink-muted)]">{label}</dt><dd className={`mt-1 break-words text-sm font-extrabold ${value ? "text-[var(--tt-ink)]" : "text-[var(--tt-ink-muted)]"}`}>{value || "운영 정보 확정 후 공개"}</dd></div>)}</dl>
    </section>
  );
}

function PolicyTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-[18px] border border-[var(--tt-line)]" role="region" aria-label={`${headers.join(", ")} 표`} tabIndex={0}>
      <table className="min-w-[720px] w-full border-collapse text-left text-xs leading-5">
        <thead className="bg-[var(--tt-surface-faint)] text-[var(--tt-ink-soft)]">
          <tr>{headers.map((header) => <th key={header} scope="col" className="border-b border-[var(--tt-line)] px-4 py-3 font-extrabold">{header}</th>)}</tr>
        </thead>
        <tbody className="bg-tt-surface text-[var(--tt-ink-soft)]">
          {rows.map((row, rowIndex) => <tr key={`${row[0]}-${rowIndex}`} className="border-b border-[var(--tt-line)] align-top last:border-b-0">{row.map((cell, cellIndex) => <td key={`${rowIndex}-${cellIndex}`} className={`px-4 py-3 font-semibold ${cellIndex === 0 ? "whitespace-nowrap font-extrabold text-[var(--tt-ink)]" : ""}`}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
