import { PolicySections } from "@/components/policy/PolicySections";
import { getPolicyDocument, type PolicyDocument } from "@/lib/policies/documents";

/** 정책 본문은 길어서 시트를 열 때만 불러온다. */
export default function PolicySheetBody({ slug }: { slug: PolicyDocument["slug"] }) {
  const document = getPolicyDocument(slug);
  return (
    <>
      <p className="mb-3 px-1 text-[13px] leading-5 text-tt-ink-muted">시행일 {document.effectiveDate} · 문의 연락처는 마이의 고객지원·사업자 정보에 있어요.</p>
      <PolicySections document={document} />
    </>
  );
}
