import type { PolicyDocument } from "@/lib/policies/documents";

/** 정책 본문. 정책 페이지와 앱의 정책 시트가 함께 쓴다. */
export function PolicySections({ document }: { document: PolicyDocument }) {
  return (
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
  );
}

function PolicyTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-[18px] border border-[var(--tt-line)]" role="region" aria-label={`${headers.join(", ")} 표`} tabIndex={0}>
      <table className="min-w-[720px] w-full border-collapse text-left tt-caption leading-5">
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
