import { redirect } from "next/navigation";

/** 예전 안내나 직접 입력한 주소로 들어와도 실제 문의 화면으로 보낸다. */
export default function InquiryRedirectPage() {
  redirect("/account/inquiries");
}
