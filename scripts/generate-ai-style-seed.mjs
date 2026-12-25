// Builds the operator-only seed SQL for ai_style_versions from the private seed file.
// This repository is public: the input and the output must both stay outside it.
//   node scripts/generate-ai-style-seed.mjs <seed-styles.json> <output.sql>
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SEED_SHA256 = "d7f06cab00ece65fa272308f3a71cef232043616df0e6091798286ab296be319";
const idPattern = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function buildSeedSql(source, expectedSha256 = SEED_SHA256) {
  const sha = createHash("sha256").update(source).digest("hex");
  if (sha !== expectedSha256) throw new Error(`Seed file SHA-256 mismatch: ${sha}`);
  const styles = Object.entries(JSON.parse(source.toString("utf8")));
  if (!styles.length) throw new Error("Seed file has no styles");
  const values = styles.map(([id, definition]) => {
    const json = JSON.stringify(definition);
    if (!idPattern.test(id) || json.includes("$style$")) throw new Error("Seed file has an unusable style");
    return `('${id}', 1, $style$${json}$style$::jsonb, 'initial seed')`;
  });
  const ids = styles.map(([id]) => `'${id}'`).join(", ");
  return `-- PRIVATE: hidden style wording. Do not commit, paste into a PR, or upload. Source SHA-256: ${sha}
-- Run once after 20261226150000_ai_style_versions.sql and before the app deploy. Safe to run again.
begin;
create temporary table ai_style_seed on commit drop as
select * from (values
${values.join(",\n")}
) as seed(style_id, version, definition, note);
insert into public.ai_style_versions(style_id, version, definition, note)
select style_id, version, definition, note from ai_style_seed on conflict (style_id, version) do nothing;
do $check$ begin
  if exists (select 1 from ai_style_seed s left join public.ai_style_versions v using (style_id, version) where v.definition is distinct from s.definition) then
    raise exception 'ai_style_versions already holds a different version 1';
  end if;
end $check$;
-- The seed has no actor, and the audit trigger rejects actor-less mutations.
alter table public.ai_prompt_templates disable trigger audit_ai_prompt_templates;
update public.ai_prompt_templates set style_version = 1 where style_version is null and style_template_id in (${ids});
alter table public.ai_prompt_templates enable trigger audit_ai_prompt_templates;
alter table public.ai_prompt_templates validate constraint ai_prompt_templates_public_style_check;
commit;
`;
}

export function assertOutsideRepository(path, root = join(dirname(fileURLToPath(import.meta.url)), "..")) {
  // Resolves links in the folder part and returns the real path, so the check and the write use the same place.
  const target = join(realpathSync(dirname(resolve(path))), basename(path));
  const inside = relative(realpathSync(root), target);
  // Only a whole ".." segment leaves the repository; a folder named "..private" is still inside it.
  const outside = inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside);
  if (!outside) throw new Error("Write the seed SQL outside this public repository");
  return target;
}

/** Creates the file and never replaces one: "wx" also refuses an existing symlink, which could point back into the repository. */
export function writeSeedFile(path, sql, root) {
  const target = assertOutsideRepository(path, root);
  try { writeFileSync(target, sql, { encoding: "utf8", flag: "wx", mode: 0o600 }); }
  catch (error) {
    if (error.code === "EEXIST") throw new Error(`Already exists, choose a new file name or remove it first: ${target}`);
    throw error;
  }
  return target;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error("Usage: node scripts/generate-ai-style-seed.mjs <seed-styles.json> <output.sql>");
  console.log(`Seed SQL written: ${writeSeedFile(output, buildSeedSql(readFileSync(input)))}`);
}
