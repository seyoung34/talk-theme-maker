// Finalize only the web scenes; device OS recordings are never selected.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { guideColorFilter, resolveFfmpeg, probeVideo, posterWebp } from "./encode.mjs";

const qa = process.argv[2];
if (!qa) throw new Error("Usage: node scripts/capture/publishGuide.mjs <QA directory>");
const scenes = ["template-gallery", "ai-create", "choose-screen", "change-color", "pick-background", "pick-icons", "edit-bubble", "export-dialog"];
const dest = path.resolve("public/guide/editor");
const { ffmpeg, ffprobe } = await resolveFfmpeg();
function videoStream(file) {
  const { streams } = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_streams", "-of", "json", file]));
  if (streams.length !== 1 || streams[0].codec_name !== "h264" || streams[0].pix_fmt !== "yuv420p" ||
      streams[0].color_space !== "bt709" || streams[0].color_range !== "tv") {
    throw new Error(`${file}: expected silent limited-range BT.709 H.264`);
  }
  return streams[0];
}
const metadata = [];
const tiles = [];
for (const mobile of [false, true]) {
  for (const scene of [...scenes, "ios-make-file"]) {
    const iphone = scene === "ios-make-file";
    const name = iphone ? (mobile ? scene : "ios-make-file-desktop") : `${scene}${mobile ? "-mobile" : ""}`;
    const source = path.join(qa, mobile ? "mobile" : "desktop", `${mobile ? "guide-mobile" : "guide"}-${scene}.mp4`);
    const measured = await probeVideo(source);
    const target = path.join(dest, `${name}.mp4`);
    // Slow screenshot hosts stretch cursor motion. Preserve every action in a short loop.
    const speed = Math.max(1, measured.durationSec / 11.9);
    const stream = videoStream(source);
    if (stream.color_primaries === "bt709" && stream.color_transfer === "bt709" && speed === 1 && (await stat(source)).size <= 1_500_000) await copyFile(source, target);
    else for (const crf of [23, 27, 30]) {
      execFileSync(ffmpeg, ["-y", "-v", "error", "-i", source, "-vf", `setpts=PTS/${speed},fps=30,${guideColorFilter}`,
        "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", target]);
      if ((await stat(target)).size <= 1_500_000) break;
    }
    const size = (await stat(target)).size;
    if (size > 1_500_000) throw new Error(`${name} exceeds 1.5 MB`);
    const result = await probeVideo(target);
    const output = videoStream(target);
    if (result.fps !== 30 || output.color_primaries !== "bt709" || output.color_transfer !== "bt709") {
      throw new Error(`${name}: expected 30 fps and BT.709 primaries/transfer`);
    }
    const expected = iphone && mobile ? [1206, 2432] : mobile ? [1080, 1920] : [1920, 1080];
    if (result.width !== expected[0] || result.height !== expected[1]) throw new Error(`${name}: wrong dimensions`);
    const poster = path.join(dest, `${name}-poster.webp`);
    await posterWebp(target, poster, { atSec: 0, quality: 90 });
    const tile = await sharp(poster).resize(280, 260, { fit: "contain", background: "#eeeeee" }).extend({ bottom: 30, background: "white" })
      .composite([{ input: Buffer.from(`<svg width="280" height="30"><text x="8" y="20" font-size="13">${name}</text></svg>`), top: 260, left: 0 }]).png().toBuffer();
    tiles.push({ input: tile, left: (tiles.length % 7) * 280, top: Math.floor(tiles.length / 7) * 290 });
    metadata.push({ name, bytes: size, ...result });
  }
}
await mkdir(qa, { recursive: true });
await sharp({ create: { width: 1960, height: Math.ceil(tiles.length / 7) * 290, channels: 3, background: "white" } }).composite(tiles).png().toFile(path.join(qa, "posters-montage.png"));
await writeFile(path.join(qa, "metadata.json"), JSON.stringify(metadata, null, 2));
console.log(JSON.stringify(metadata));
