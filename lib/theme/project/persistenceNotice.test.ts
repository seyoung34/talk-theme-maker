import { describe, expect, it } from "vitest";
import { persistenceNotice } from "@/lib/theme/project/persistenceNotice";

describe("persistenceNotice", () => {
  it("계정 보관과 브라우저 보관, 서버 전송 범위를 구분한다", () => {
    expect(persistenceNotice.browserDetailed).toContain("이 브라우저에만");
    expect(persistenceNotice.browserDetailed).toContain("동기화되지 않아요");
    expect(persistenceNotice.accountSplit).toContain("계정에는 크레딧·파일·AI 기록");
    expect(persistenceNotice.exportTemporary).toContain("서버로 일시 전송");
    expect(persistenceNotice.aiTransfer).toContain("외부 AI 모델 제공자");
    expect(persistenceNotice.exportTemporary).not.toContain("AI");
  });
});
