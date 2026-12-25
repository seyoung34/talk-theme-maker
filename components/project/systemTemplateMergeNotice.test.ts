import { describe, expect, it } from "vitest";
import type { SystemTemplateMergeConflict } from "@/lib/theme/project/draft";
import { adminTemplateMergeMessage, platformSwitchMergeMessage } from "./systemTemplateMergeNotice";

const entry = (role: string, bucket: SystemTemplateMergeConflict["bucket"] = "remoteUploadRefs"): SystemTemplateMergeConflict => ({ role, bucket, otherPlatform: "ios", reason: "unresolved-size" });
const resize = { role: "main_background", canonical: { platform: "ios" as const, width: 2, height: 2 }, target: { platform: "android" as const, width: 1, height: 1 } };

describe("adminTemplateMergeMessage", () => {
  it("다른 값이 없으면 안내하지 않는다", () => {
    expect(adminTemplateMergeMessage()).toBeNull();
    expect(adminTemplateMergeMessage({ conflicts: [], needsResize: [] })).toBeNull();
  });
  it("같은 항목의 이미지와 말풍선 값을 한 건으로 세고, 충돌이라고 부르지 않는다", () => {
    const message = adminTemplateMergeMessage({ conflicts: [entry("bubble_me_1"), entry("bubble_me_1", "geometry"), entry("chat_background")], needsResize: [resize] })!;
    expect(message).toContain("서로 다른 항목 2개");
    expect(message).toContain("이미지 1건");
    expect(message).not.toContain("충돌");
  });
});

describe("platformSwitchMergeMessage", () => {
  it("옮겨 간 플랫폼에 따로 있던 이미지만 센다", () => {
    const merge = { conflicts: [entry("bubble_me_1"), entry("bubble_me_1", "geometry"), entry("main_title_color", "selections")] };
    expect(platformSwitchMergeMessage(merge, "ios")).toBe("iOS용 이미지가 따로 있는 항목 1개는 편집하던 이미지를 이어서 써요.");
    expect(platformSwitchMergeMessage(merge, "android")).toBeNull();
    expect(platformSwitchMergeMessage(undefined, "ios")).toBeNull();
  });
});
