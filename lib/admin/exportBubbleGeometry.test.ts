import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createStoredZipBytes } from "@/lib/theme/project/zip";
import { iosBubbleEdits, ninePatchChunkEdit } from "./exportBubbleGeometry";
import { readExportPreview } from "./readExportPreview";

// android-sample-theme의 `theme_chatroom_bubble_me_01_image.9.png`(124×114)를 aapt2 35.0.0으로 컴파일한 PNG다.
// 내부 122×112, 늘림 x 54–56·y 55–57, 여백 L20 R30 T12 B12.
const compiled = new Uint8Array(readFileSync("lib/admin/__fixtures__/bubble_me_01.compiled.png"));
const chunkAt = Buffer.from(compiled).indexOf("npTc");

/** npTc 데이터의 `at` 위치 int32를 바꾼 사본. */
function patched(changes: Record<number, number>) {
  const copy = compiled.slice();
  const view = new DataView(copy.buffer);
  for (const [at, value] of Object.entries(changes)) view.setInt32(chunkAt + 4 + Number(at), value);
  return copy;
}

it("turns a compiled npTc chunk into markers", () => {
  expect(ninePatchChunkEdit(compiled)).toEqual({ markers: {
    top: { start: 55, end: 57 }, left: { start: 56, end: 58 },
    bottom: { start: 21, end: 93 }, right: { start: 13, end: 101 },
  } });
});

it("falls back to the stretch range on the axis without padding", () => {
  expect(ninePatchChunkEdit(patched({ 12: -1, 16: -1 }))?.markers).toMatchObject({ bottom: { start: 55, end: 57 }, right: { start: 13, end: 101 } });
  expect(ninePatchChunkEdit(patched({ 20: -1 }))?.markers).toMatchObject({ bottom: { start: 21, end: 93 }, right: { start: 56, end: 58 } });
});

it("ignores missing, truncated, short and out-of-range chunks", () => {
  expect(ninePatchChunkEdit(new Uint8Array(readFileSync("public/template-assets/basic/ios/chatroomBubbleSend01.png")))).toBeUndefined();
  expect(ninePatchChunkEdit(compiled.slice(0, chunkAt + 20))).toBeUndefined();
  expect(ninePatchChunkEdit(compiled.slice(0, 10))).toBeUndefined();
  const short = compiled.slice();
  new DataView(short.buffer).setUint32(chunkAt - 4, 8);
  expect(ninePatchChunkEdit(short)).toBeUndefined();
  const manyDivs = compiled.slice();
  manyDivs[chunkAt + 5] = 200;
  expect(ninePatchChunkEdit(manyDivs)).toBeUndefined();
  expect(ninePatchChunkEdit(patched({ 36: 4000 }))).toBeUndefined();
});

it("reads bubble markers from an APK", async () => {
  const archive = createStoredZipBytes([{ path: "res/drawable-xxhdpi-v4/theme_chatroom_bubble_me_01_image.9.png", bytes: compiled }]);
  const data = await readExportPreview(archive.slice().buffer, "android");
  expect(data.bubbleEdits.bubble_me_1?.markers?.top).toEqual({ start: 55, end: 57 });
  expect(Object.keys(data.bubbleEdits)).toEqual(["bubble_me_1"]);
});

const css = `
/* MessageCellStyle-Send { -ios-title-edgeinsets: 99px 99px 99px 99px; } */
MessageCellStyle-Send
{
    -ios-background-image: 'chatroomBubbleSend01.png' 17px 18px;
    /* -ios-background-image: 'chatroomBubbleSend01.png' 1px 1px; */
    -ios-group-background-image: 'chatroomBubbleSend02.png' 20px 21px;
    -ios-title-edgeinsets: 10px 11px 7px 17px;
    -ios-group-title-edgeinsets: 1px 2px 3px 4px;
}
MessageCellStyle-Receive
{
    -ios-background-image: 'chatroomBubbleReceive01.png' 22px 17px;
}`;

it("scales iOS CSS geometry by the chosen image and reads group values for the second bubble", async () => {
  const bytes = readFileSync("public/template-assets/basic/ios/chatroomBubbleSend01.png");
  const archive = createStoredZipBytes([
    { path: "Images/chatroomBubbleSend01@3x.png", bytes },
    { path: "Images/chatroomBubbleSend02@2x.png", bytes },
    { path: "Images/chatroomBubbleReceive01@3x.png", bytes },
    { path: "KakaoTalkTheme.css", bytes: new TextEncoder().encode(css) },
  ]);
  const { bubbleEdits } = await readExportPreview(archive.slice().buffer, "ios");
  // 여백이 없는 받은 말풍선은 건너뛴다.
  expect(bubbleEdits).toEqual({
    bubble_me_1: { geometry: { stretch: { x: 51, y: 54 }, contentInsets: { top: 30, left: 33, bottom: 21, right: 51 } } },
    bubble_me_2: { geometry: { stretch: { x: 40, y: 42 }, contentInsets: { top: 2, left: 4, bottom: 6, right: 8 } } },
  });
});

it("uses scale 1 for unsuffixed images and ignores malformed values", () => {
  const block = (stretch: string) => `MessageCellStyle-Send{-ios-background-image: 'a b.png' ${stretch};-ios-title-edgeinsets: 1px 2px 3px 4px}`;
  expect(iosBubbleEdits(block("5px 6px"), () => 1).bubble_me_1?.geometry?.stretch).toEqual({ x: 5, y: 6 });
  expect(iosBubbleEdits(block("auto"), () => 1)).toEqual({});
  expect(iosBubbleEdits(block("5px 6px"), () => undefined)).toEqual({});
});
