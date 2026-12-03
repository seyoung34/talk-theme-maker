import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "bg-white", regex: /\bbg-white(?:\/|\b)/ },
  { label: "text-white", regex: /\btext-white\b/ },
  { label: "text-[#ffffff]", regex: /text-\[#ffffff\]/i },
  { label: "fill-white", regex: /\bfill-white\b/ },
  { label: "Sky Pop blue shadow rgba(47, 107, 191", regex: /rgba\(\s*47\s*,\s*107\s*,\s*191/ },
  { label: "slate shadow rgba(15, 23, 42", regex: /rgba\(\s*15\s*,\s*23\s*,\s*42/ },
  {
    label: "legacy pastel hex",
    regex: /#(?:fff6d6|e3efff|ffe9ef|eafaf1|f2b705|5b9bff|ff8fa8|34c98a)\b/i,
  },
  { label: "grayscale(1) cover-up", regex: /grayscale\(1\)/ },
];

function stripPreviewRegions(source: string): string {
  return source
    .replace(
      /\/\/\s*palette-guard:allow-preview-start[\s\S]*?\/\/\s*palette-guard:allow-preview-end/g,
      "",
    )
    .replace(
      /\{\/\*\s*palette-guard:allow-preview-start\s*\*\/\}[\s\S]*?\{\/\*\s*palette-guard:allow-preview-end\s*\*\/\}/g,
      "",
    );
}

describe("public palette guard", () => {
  const targets = [
    "components/layout/SiteHeader.tsx",
    "components/landing/LandingClient.tsx",
    "components/template/TemplateCard.tsx",
    "components/template/TemplateGalleryClient.tsx",
  ];

  for (const relativePath of targets) {
    it(`${relativePath} chrome contains no forbidden hardcoded colors or shadows`, () => {
      const fullPath = path.resolve(process.cwd(), relativePath);
      const raw = fs.readFileSync(fullPath, "utf8");
      const content = relativePath.endsWith("TemplateGalleryClient.tsx")
        ? stripPreviewRegions(raw)
        : raw;

      const violations: string[] = [];
      for (const { label, regex } of FORBIDDEN_PATTERNS) {
        if (regex.test(content)) {
          violations.push(label);
        }
      }

      expect(violations).toEqual([]);
    });
  }
});
