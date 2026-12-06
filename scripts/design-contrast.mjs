import fs from "node:fs";
// WCAG contrast for the factory light pairs; source backgrounds are reference values, not active app styles.
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const css = fs.readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const token = (name) => { const match = css.match(new RegExp(`--tt-${name}:\\s*(#[0-9a-fA-F]{6})`)); if (!match) throw new Error(`Missing token ${name}`); return match[1]; };
const pairs = [["ink white", "#1a1a1a", "#ffffff"], ["ink canvas", "#1a1a1a", "#f7f7f8"], ["ink-soft white", "#444444", "#ffffff"], ["muted white", "#666666", "#ffffff"], ["muted canvas", "#666666", "#f7f7f8"], ["muted field", "#666666", "#f4f5f6"], ["muted quiet", "#666666", "#f2f2f2"], ["muted faint", "#666666", "#f8f8f8"], ["muted stage", "#666666", "#efeff1"], ["muted card", "#666666", "#eceeef"], ["plan notice", "#505c65", "#eef0f1"], ["link white", "#222222", "#ffffff"], ["note", "#333333", "#eeeeee"], ["focus white", "#5e5e5e", "#ffffff"], ["focus canvas", "#5e5e5e", "#f7f7f8"]];
// Resolve actual site aliases so palette changes cannot silently invalidate these pairs.
const siteCss = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const site = (name) => {
  const match = siteCss.match(new RegExp(`--color-${name}:\\s*(?:var\\(--tt-([a-z-]+)\\)|(#[0-9a-fA-F]{6}))`));
  if (!match) throw new Error(`Missing site token ${name}`);
  return match[1] ? token(match[1]) : match[2];
};
const sitePairs = [
  ["site body", "on-background", "background"], ["site surface", "on-surface", "surface"],
  ["site description", "on-surface-variant", "surface-container"],
  ["site payment notice", "outline", "background"], ["site payment notice surface", "outline", "surface"],
  ["site primary", "on-primary", "primary"], ["site primary button", "on-primary-container", "primary-container"],
  ["site secondary", "on-secondary", "secondary"], ["site secondary container", "on-secondary-container", "secondary-container"],
  ["site tertiary", "on-tertiary", "tertiary"], ["site tertiary container", "on-tertiary-container", "tertiary-container"],
  ["site info", "info", "surface"], ["site info strong", "info-strong", "info-container-high"],
  ["site info text", "on-info-container", "info-container"], ["site info variant", "on-info-container-variant", "info-container-high"],
].map(([label, fg, bg]) => [label, site(fg), site(bg)]);
const publicNoticePairs = [
  ["footer legal notice", token("ink-muted"), token("surface-faint")],
  ["payment notice", site("outline"), token("surface")],
  ["policy contents", token("ink-muted"), token("surface")],
];
if (publicNoticePairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Public notice text contrast below 4.5:1");
pairs.push(...publicNoticePairs);
if (sitePairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Site text contrast below 4.5:1");
pairs.push(...sitePairs);
const selectionPairs = [["selection white", token("selection"), token("surface")], ["selection canvas", token("selection"), token("surface-quiet")]];
if (selectionPairs.some(([, fg, bg]) => ratio(fg, bg) < 3)) throw new Error("Selection contrast below 3:1");
pairs.push(...selectionPairs);
const headerPairs = [
  ["header title", token("ink"), token("surface")],
  ["header muted", token("ink-muted"), token("surface")],
  ["header platform", token("ink-soft"), token("surface-faint")],
  ["header primary", token("surface"), token("ink")],
  ["header primary hover", token("surface"), token("ink-soft")],
];
const railPairs = [["rail selected", token("ink"), token("surface-quiet")], ["rail muted", token("ink-muted"), token("surface-faint")], ["rail label", token("ink-soft"), token("surface")]];
const togglePairs = [["toggle active", token("surface"), token("ink")], ["toggle inactive", token("ink-soft"), token("surface-quiet")], ["toggle hover", token("ink-soft"), token("line")], ["toggle hint", token("ink-muted"), token("surface")]];
const quickEditPairs = [["edit selected", token("link"), token("surface-quiet")], ["edit description", token("ink-soft"), token("surface-faint")], ["edit muted", token("ink-muted"), token("surface-faint")], ["edit primary", token("surface"), token("link")]];
const dialogPairs = [["dialog text", token("ink"), token("surface")], ["dialog muted", token("ink-muted"), token("surface-faint")], ["dialog selected", token("link"), token("surface-quiet")], ["dialog primary", token("surface"), token("ink")]];
const mobilePairs = [["mobile selected", token("ink"), token("surface-quiet")], ["mobile muted", token("ink-muted"), token("surface")], ["mobile primary", token("surface"), token("ink")], ["mobile primary hover", token("surface"), token("ink-soft")]];
const mobilePanelPairs = [["mobile group active", token("surface"), token("ink")], ["mobile slot selected", token("link"), token("surface")], ["mobile segment selected", token("link"), token("surface")], ["mobile candidate selected", token("link"), token("surface-quiet")], ["mobile action hover", token("link"), token("stage")]];
const bubblePairs = [["bubble control hover", token("link"), token("surface-quiet")], ["bubble panel text", token("ink-soft"), token("surface-faint")], ["group linked badge", token("link"), token("surface-quiet")]];
const adminPairs = [["admin muted", token("ink-muted"), token("surface-faint")], ["admin note", token("note-ink"), token("note-bg")], ["admin selected", token("ink"), token("surface-quiet")], ["admin primary", token("surface"), token("ink")], ["admin secondary", token("ink-soft"), token("surface-faint")]];
if (adminPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Admin text contrast below 4.5:1");
pairs.push(...adminPairs);
if (bubblePairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Bubble and group text contrast below 4.5:1");
pairs.push(...bubblePairs);
if (mobilePanelPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Mobile panel text contrast is below 4.5:1");
pairs.push(...mobilePanelPairs);
if (mobilePairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Mobile shell text contrast is below 4.5:1");
pairs.push(...mobilePairs);
if (dialogPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Dialog text contrast is below 4.5:1");
pairs.push(...dialogPairs);
if (quickEditPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Quick edit text contrast is below 4.5:1");
pairs.push(...quickEditPairs);
if (togglePairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Toggle text contrast is below 4.5:1");
pairs.push(...togglePairs);
if (railPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Rail text contrast is below 4.5:1");
pairs.push(...headerPairs, ...railPairs);
if (headerPairs.some(([, fg, bg]) => ratio(fg, bg) < 4.5)) throw new Error("Header text contrast is below 4.5:1");
pairs.push(["original muted white", "#666f76", "#ffffff"], ["original muted canvas", "#666f76", "#f7f7f8"], ["original muted field", "#666f76", "#f4f5f6"], ["original muted stage", "#666f76", "#efeff1"], ["original line white", "#e8eaec", "#ffffff"], ["original line canvas", "#e8eaec", "#f7f7f8"], ["dashed white", "#bdbdbd", "#ffffff"], ["strong line white", "#d0d0d0", "#ffffff"], ["line white", "#e5e5e5", "#ffffff"]);
for (const row of pairs) {
  const key = row[0].split(" ")[0];
  const aliases = { ink: "ink", "ink-soft": "ink-soft", muted: "ink-muted", link: "link", focus: "focus-ring", note: "note-ink" };
  if (aliases[key]) row[1] = token(aliases[key]);
  if (row[0] === "muted quiet") row[2] = token("surface-quiet");
  if (row[0] === "muted faint") row[2] = token("surface-faint");
  if (row[0] === "note") row[2] = token("note-bg");
  if (row[0] === "dashed white") row[1] = token("line-dashed");
  if (row[0] === "strong line white") row[1] = token("line-strong");
  if (row[0] === "line white") row[1] = token("line");
}
console.log("| Pair | Foreground | Background | Contrast |\n| --- | --- | --- | --- |");
for (const [name, fg, bg] of pairs) console.log(`| ${name} | ${fg} | ${bg} | ${ratio(fg,bg).toFixed(2)}:1 |`);
