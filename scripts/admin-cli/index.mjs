import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  args,
  check,
  digest,
  manifest,
  plan,
  publicationError,
  resolveImportVisibility,
  uuid,
  visibility,
} from "./core.mjs";
import { config, run } from "./runner.mjs";
import { resumeJournal } from "./journal.mjs";
import { templateArgs, prepare, execute } from "./templates.mjs";
delete process.env.DEBUG;

const argv = process.argv.slice(2);
function print(value) {
  console.log(JSON.stringify(value, null, argv.includes("--json") ? 0 : 2));
}
async function withJournal(options, ref, items, work) {
  const root = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "state"),
    "talktheme-admin",
  );
  const runs = path.join(root, "runs");
  mkdirSync(runs, { recursive: true, mode: 0o700 });
  const lock = path.join(root, "apply.lock");
  const release = () => unlinkSync(lock);
  if (options.apply) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch (error) {
      check(error.code !== "EEXIST", `apply lock exists at ${lock}`);
      throw error;
    }
    process.once("exit", release);
  }
  try {
    const runId = options.resume ?? String(Date.now());
    const file = path.join(runs, runId + ".jsonl");
    const header = {
      ref,
      command: options.command,
      apply: options.apply,
      fingerprint: digest(
        JSON.stringify(items.map(({ id, input, sha }) => [id, input, sha])),
      ),
    };
    let done = new Set();
    if (options.resume) {
      done = resumeJournal(file, header);
    } else
      writeFileSync(file, JSON.stringify(header) + "\n", {
        flag: "wx",
        mode: 0o600,
      });
    const record = (entry) =>
      appendFileSync(file, JSON.stringify(entry) + "\n");
    const backup = (id, current) => {
      const dest = path.join(
        runs,
        runId + "-" + id + "-" + Date.now() + ".json",
      );
      writeFileSync(dest, JSON.stringify(current), { flag: "wx", mode: 0o600 });
    };
    return await work({ runId, record, backup, done });
  } finally {
    if (options.apply) {
      process.off("exit", release);
      release();
    }
  }
}
async function processItems(options, items, ref, call) {
  return withJournal(
    options,
    ref,
    items,
    async ({ runId, record, backup, done }) => {
      const results = [];
      for (const item of items) {
        const { key, id } = item;
        let input = item.input;
        const result = { key, id };
        try {
          if (done.has(id)) result.action = "completed";
          else if (options.command === "visibility")
            Object.assign(result, await visibility(item, options.apply, call, { record, backup }));
          else if (!call)
            result.action = "upsert (offline, remote state unknown)";
          else {
            const current = await call("read", id);
            if (current) {
              const row = current.row;
              const spec = row.admin_asset_bubble_specs;
              row.admin_asset_bubble_specs = Array.isArray(spec)
                ? spec
                : spec
                  ? [spec]
                  : [];
              current.sha = digest(Buffer.from(current.base64, "base64"));
            }
            if (!input) {
              check(
                current && current.row.mime_type === "image/png",
                "missing PNG",
              );
              // The catalog pointer alone does not establish that the R2 preview exists.
              // The endpoint reuses matching active bytes and fills missing presets.
              result.action = "republish";
            } else {
              check(
                !current ||
                  (!current.row.admin_asset_variants.length &&
                    ![current.row.admin_asset_bubble_designs]
                      .flat()
                      .some(Boolean)),
                "unsupported variants or design",
              );
              const resolved = resolveImportVisibility(item, current);
              input = resolved.input;
              result.action = plan(resolved, current, options.resume);
            }
            if (options.apply && result.action !== "skip") {
              const retry = result.action === "republish";
              const bytes = retry
                ? Buffer.from(current.base64, "base64")
                : readFileSync(item.source);
              check(retry || digest(bytes) === item.sha, "file changed");
              if (current) backup(id, current);
              record({ ...result, stage: "before-write" });
              result.publication = await call("write", {
                id,
                input: retry ? undefined : input,
                base64: bytes.toString("base64"),
                fileName: retry ? current.row.file_name : input.fileName,
              });
              const pub = result.publication;
              // Network errors can contain signed URLs or authentication headers.
              if (
                pub.reason &&
                /https?:|cookie|authorization|bearer|token=|password/i.test(
                  pub.reason,
                )
              )
                pub.reason = "[redacted]";
              const error = publicationError(pub, ref);
              if (error) result.error = error;
            }
          }
        } catch (error) {
          result.error = error.cliCode
            ? error.message
            : "asset operation failed";
        }
        record({ ...result, done: !result.error });
        results.push(result);
      }
      if (results.some((r) => r.error)) process.exitCode = 2;
      return { runId, ref, apply: options.apply, results };
    },
  );
}
async function main() {
  if (["template", "restore"].includes(argv[0])) {
    const options = templateArgs(argv);
    const input = await prepare(options);
    const settings = config(options);
    if (!settings) return execute(options, input);
    return run(settings, async (call, account) => {
      check(account.admin, "admin role required", 3);
      if (!options.apply) return execute(options, input, call, account.ref);
      console.error(account.origin, account.ref, account.email);
      return withJournal(options, account.ref, [], async (journal) => {
        try {
          const report = await execute(options, input, call, account.ref, journal);
          if (report.results.some(item=>item.error)) process.exitCode=2;
          return report;
        } catch(error) {
          process.exitCode=error?.cliCode??2;
          return {runId:journal.runId,ref:account.ref,command:options.command,apply:true,
            error:error?.cliCode?error.message:"template operation failed"};
        }
      });
    });
  }
  const options = args(argv);
  let items;
  if (options.command === "visibility")
    items = options.ids.map(id => ({ id, input: { enabled: !!options.public } }));
  if (options.command === "import")
    items = await manifest(options.input, options.only);
  if (options.command === "republish") {
    const key = options.input;
    const id = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key)
      ? key
      : uuid(key);
    items = [{ key, id }];
  }
  const settings = config(options);
  if (!settings) return processItems(options, items, "offline");
  return run(settings, async (call, account) => {
    if (options.command === "whoami") return account;
    check(account.admin, "admin role required", 3);
    if (options.command === "list") return call("list", options.kind);
    return processItems(options, items, account.ref, call);
  });
}
main()
  .then(print)
  .catch((error) => {
    process.exitCode = error.cliCode ?? 1;
    print({
      error: error.cliCode
        ? error.message
        : error.code === "EEXIST"
          ? "run or apply lock exists"
          : "check arguments, files and browser installation",
    });
  });
