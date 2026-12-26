import { execFileSync } from "node:child_process";

// Dependencies read from disk rather than imported. Paths are relative to the repo root.
const compose = "lib/theme/engineResult/compose/";
const rules = [
  [/^app\/tool-ui\.css$/, ["components/project/ProjectSectionRail.drawer.test.tsx"]],
  [/^components\/(layout\/SiteHeader|landing\/LandingClient|template\/(TemplateCard|TemplateGalleryClient))\.tsx$/, ["components/layout/publicPalette.test.ts"]],
  [/^app\/(?:.*\/)?page\.tsx$/, ["middleware.test.ts"]],
  [/^supabase\/migrations\/\d+_(ai_prompt_templates|hide_paper_ai_template|add_glossy_3d_ai_template|ai_style_versions)\.sql$/, ["lib/admin/aiStyles.sql.test.ts"]],
  [/^supabase\/migrations\/\d+_(ai_prompt_templates|ai_template_order)\.sql$/, ["lib/admin/aiTemplateOrder.sql.test.ts"]],
  [/^supabase\/migrations\/\d+_(generation_jobs_and_credits|admin_ai_operations)\.sql$/, ["lib/admin/aiOperations.sql.test.ts"]],
  [/^supabase\/migrations\/\d+_admob_rewards\.sql$/, ["lib/ads/rewards.sql.test.ts"]],
  [/^supabase\/migrations\/\d+_system_template_order\.sql$/, ["lib/theme/systemTemplates/orderMigration.test.ts"]],
  [/^public\/images\/ai-templates\/.*\.webp$/, ["lib/admin/aiTemplates.test.ts"]],
  [/^wrangler\.jsonc$/, ["lib/theme/assetCatalog/rolloutConfig.test.ts"]],
  [/^\.github\/workflows\/ci\.yml$/, ["scripts/run-checks.test.mjs"]],
  [/^lib\/theme\/engineResult\/compose\/fixtures\/facing-ledge-golden\.json$/, [compose + "facing.test.ts", compose + "ledgeFit.test.ts"]],
  [/^lib\/theme\/engineResult\/compose\/fixtures\/factory-golden\.json$/, [
    compose + "planEngineBubbles.test.ts", compose + "roleDraftPatch.test.ts", compose + "dom/composeEngineBubbles.test.ts",
  ]],
  [/^lib\/theme\/engineResult\/compose\/fixtures\/(factory-golden\.json|stretch-golden\.json|.*\.png)$/, [compose + "factoryParity.test.ts"]],
];

export function includeFileReaders(paths, log = console.log) {
  const files = new Set(paths);
  for (const file of paths) {
    for (const [pattern, tests] of rules) {
      if (!pattern.test(file)) continue;
      log("[test:changed] " + file + " -> " + tests.join(", "));
      for (const test of tests) files.add(test);
    }
  }
  return [...files];
}

export default {
  findChangedFiles({ root, changedSince }) {
    function git(...args) {
      return execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
    }
    // Keep both sides of renames even when the old path no longer exists.
    const diff = ["diff", "--no-renames", "--name-only", "-z"];
    const paths = new Set([
      ...(typeof changedSince === "string" ? git(...diff, changedSince + "...HEAD") : []),
      ...git(...diff, "--cached"),
      ...git("ls-files", "-z", "--others", "--modified", "--exclude-standard"),
    ]);
    // Vitest still handles imports, full-suite triggers and the empty selection.
    return includeFileReaders(paths);
  },
};
