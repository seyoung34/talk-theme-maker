import { describe, expect, it } from "vitest";
import { getPersistenceNotice } from "@/lib/theme/project/persistenceNotice";

const persistenceNotice = getPersistenceNotice("web");

describe("persistenceNotice", () => {
  it("계정 보관과 브라우저 보관, 서버 전송 범위를 구분한다", () => {
    expect(persistenceNotice.browserDetailed).toContain("이 브라우저에만");
    expect(persistenceNotice.browserDetailed).toContain("동기화되지 않아요");
    expect(persistenceNotice.accountSplit).toContain("계정에는 크레딧·파일·AI 기록");
    expect(persistenceNotice.exportTemporary).toContain("서버로 일시 전송");
    expect(persistenceNotice.aiTransfer).toContain("외부 AI 모델 제공자");
    expect(persistenceNotice.exportTemporary).not.toContain("AI");
  });

  it("앱 문구에는 브라우저·다운로드가 없고 앱 삭제 시 사라진다고 알린다", () => {
    const app = getPersistenceNotice("android-play");
    expect(Object.values(app).join(" ")).not.toMatch(/브라우저|시크릿|다운로드|내보내/);
    expect(app.browserDetailed).toContain("앱을 삭제하면 함께 사라져요");
    expect(app.aiTransfer).toBe(persistenceNotice.aiTransfer);
  });
});
