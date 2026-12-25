# PROJECT AGENTS

`kakaotalk-theme-maker` is a Next.js App Router + Tailwind editor for creating KakaoTalk Android/iOS themes from templates. Current product flow: `/template` starts work and `/edit` is the main project editor, including inline bubble/nine-patch adjustment.

## Key Paths

- `lib/theme/`: canonical theme model, templates, project state, preview/export resolution, Android/iOS packaging.
- `components/project/`: main `/edit` editor UI and export workflow.
- `components/preview/`: phone-like previews. Preview must resolve assets/colors through the same project state as export.
- `app/api/`: route handlers for export, billing/credits, auth/session, and signed theme assets.
- `supabase/migrations/`: forward-only DB migrations.
- `public/template-assets/`, `android-sample-theme/`, `samples/ios/`: source/reference assets for packaging.

## Core Rules

- Treat templates as `baseTemplateId + overrides`; do not mutate defaults or copy whole base templates for system templates.
- `ThemeResourceRole`, slot definitions, selected candidates, uploads, colors, and bubble edits are shared contracts. UI-only state is wrong when export needs the value.
- Shared project reads belong in `lib/theme/project`; platform quirks belong in `lib/theme/android` or `lib/theme/ios`; API routes should delegate domain and billing work to `lib`.
- Preserve admin/system template persistence separately from user-local template persistence.
- Keep focused changes focused. Avoid broad reformatting and large TSX rewrites unless the task requires it.
- During maintenance/development, preserve a short evidence-backed note for meaningful decisions, unexpected results, or user feedback in the relevant existing blog research or task document; skip routine edits. See `docs/blog/README.md` → `유지보수·개발 중 기록` when available. Record only known reasons/results, leave personal motivation to actual user input, and keep the note within the development task's scope.

## TalkTheme Blog Writing

- For blog research, drafting, revision, or editorial review, read the available `docs/blog/README.md` and use `talktheme-blog-writing` (shared local source: `~/.agents/skills/talktheme-blog-writing/SKILL.md`). For revisions, read the target pair; for new posts, start from source material. Claude reads these rules through `CLAUDE.md`'s existing `@AGENTS.md` import.
- Core fallback if docs/skill are absent: write concise Korean plain form (`했다`, `였다`, `한다`), a relevant title and short opening summary; answer the reader's question with concrete experience or implementation, decision reasons, and useful explanations/checks. Adapt to how-to, reflection, or implementation topics without inventing an incident. Title/intro-only edits do not fix missing substance. Distinguish source comments, actual implementation, historical/local/production checks, and measured outcomes; do not invent feelings or completion.
- Keep one research/draft pair per topic under `docs/blog/` and update its index when needed, unless the user specifies another output. Detailed editorial and completion criteria live in the skill. `docs/` is ignored and not automatically shared across worktrees; locate needed files without claiming missing sources were read, and never force-add them or publish externally as part of writing.
- Each post must include at least one of the author's own thoughts, feelings, or changes in judgment, grounded in attributable conversation, commits, comments, or documents. If none can be found, interview the user; do not invent a personal reflection or mark the post complete or publish it before that gap is filled.
- Use the Agent Control Layer handoff format below when delegating, including actual document/skill paths and writer or read-only ownership in `Scope`. Choose Claude/Codex and effort by task; small edits do not require orchestration. Follow the skill's delegation reference only when useful.
- For blog collaboration, choose persistent main sessions or independent workers autonomously based on continuity, context cost and review independence. User-designated main session identifiers and verified contact state live in `docs/blog/README.md`; a UI tab id alone is not proof of a live messaging address. Keep one writer per file and pass scoped evidence explicitly.

## Operational Evidence With Aside

- Prefer APIs and CLIs for operational checks. When they cannot expose a needed value or usable evidence, try Aside's logged-in browser through its CLI or MCP before leaving the item estimated or unverified. This applies to current plans, billing/credits, deployed settings, usage and performance dashboards; a dashboard observation is not a benchmark.
- Local CLI: `C:/Users/jupi4/AppData/Local/Aside/CLI/current/aside.exe`; MCP stdio entry: `aside mcp --host local`. Read `aside guide repl` and applicable built-in skills, inspect open tabs, reuse the relevant logged-in tab, and verify through snapshots. CLI/MCP connectivity does not imply every service is authenticated. If the current session lacks an Aside MCP tool, the CLI remains available; do not silently change global agent settings.
- Record observation time, selected account/project/resource, date range, filters, units and aggregation with the result in the relevant report. Distinguish current UI observations, local records, assumptions and actual measurements. If login/permissions/data prevent verification, record the attempted route and remaining gap. Do not export cookies/tokens or include secrets in evidence. Read-only inspection does not authorize paid benchmarks, plan upgrades, deployments or production mutations.

## Git Branching and Release

- Treat `main` as the service and deployment branch. Do not develop new application code, tests, migrations, or configuration changes directly on `main`.
- Start every change from an up-to-date `main` in a descriptive `feature/*`, `fix/*`, or `chore/*` branch. Confirm the current branch before editing, committing, merging, or pushing.
- Keep commits focused, include relevant tests with behavior changes, and run the smallest useful verification set before requesting review or merging.
- Merge work back into `main` only after review and CI (or the repository's documented equivalent) pass. Do not push unreviewed work directly to `main`.
- Direct commits to `main` are reserved for explicitly approved release or maintenance actions. Urgent hotfixes should still be developed on a branch and merged promptly.
- Never force-update or delete `main`.

### Orca worktrees

Parallel work is isolated by worktree, not by branch name — two agents sharing one folder
collide whatever the branches are called. Orca owns the worktree metadata (id, terminals,
agents, comments, linked PRs), so create and remove worktrees with the Orca CLI rather than
plain `git worktree`, and use the full `<repo-id>::<path>` id it returns.

- Preflight before editing anything: `orca worktree current` and `git branch --show-current`.
  Folder names are not reliable — sibling folders can hold different branches, and Orca's
  "primary worktree" means the default checkout folder, not the `main` branch.
- `orca worktree create --name <n> --base-branch main --setup skip` creates the branch as
  `<git-user>/<n>`, not `<n>`; there is no flag to set the branch name. Rename it immediately
  (`git branch -m chore/<n>`) to keep the `feature/*`, `fix/*`, `chore/*` convention, then
  confirm with `orca worktree list`. `orca worktree show` may briefly return the pre-rename ref.
- `orca worktree rm` deletes the git branch together with the worktree. Archive anything worth
  keeping first: `git tag -a archive/<name> <ref> -m "<why>"`. Archive tags stay local; do not push them.
- Keep the worktree comment current: `available`, or `working: <task> (PR #N)` with the branch.
  Comments are the shared signal between sessions — `docs/control/STATUS.md` is git-ignored and
  invisible to other worktrees.
- Before deleting a branch, list the candidates and check each one. A cherry-picked branch is
  not an ancestor of `main`, so `git merge-base --is-ancestor` reports it unmerged even when its
  content is already in `main`; confirm with `git cherry main <branch>`, which compares patch-ids.
  Never pass `-d`/`-D` to a list you have not read.

When more than one worktree is active:

- Serialize everything that touches the local database. `supabase/migrations` edits,
  `npx supabase db reset`, and integration tests against the local stack run one worktree at a
  time — the Docker stack is shared.
- Keep `.next`, `.open-next`, `.wrangler`, and E2E output per worktree. Do not symlink them.
- Fix ports so servers do not collide: dev `3000`/`3001`, E2E `E2E_PORT` `3210`/`3211`.
- Copy `.env.local` and `.env.supabase-local` into each new worktree. Both are gitignored, so a
  new worktree starts without them.

### Production deployment

- The normal production path is a task branch (`feature/*`, `fix/*`, `chore/*`) → PR → required
  `verify` → `main` merge → Cloudflare Workers Builds. Do not run a production deploy from an
  Orca worktree, local shell, or the local `main` worktree.
- Configure the Cloudflare Workers Builds production trigger to listen only to `main`, use
  `npm run cf:build:workers` as its build command, and use `npm run cf:deploy:production` as
  its production deploy command. `cf:build:workers` supports non-main preview builds but only
  allows production values when the branch is `main`; do not enable a second production deploy
  path in GitHub Actions or the dashboard.
- `npm run cf:build` is the local Cloudflare build/preview command. The `:production` build and
  deploy scripts intentionally fail unless Cloudflare Workers Builds provides `WORKERS_CI=1` and
  `WORKERS_CI_BRANCH=main`. These checks reduce mistakes but are not a security boundary; local
  production deploy credentials must be removed through Cloudflare IAM.
- Local validation may use `wrangler dev`, `wrangler types`, `npm run cf:build`, and
  `wrangler deploy --dry-run`. Local validation must not use `wrangler deploy`,
  `wrangler versions deploy`, `wrangler rollback`, or production Secret mutation commands.
- `NEXT_PUBLIC_*` values are build-time inputs and must be configured in the production Workers
  Builds trigger. Non-secret Worker variables stay in `wrangler.jsonc`; tokens and credentials
  stay in Cloudflare Worker Secrets. Do not use `--keep-vars` as a blanket fix for configuration
  drift.
- A manual production deploy is break-glass only: explicit user approval, clean `main` checkout,
  fresh production build, `--dry-run`, health check, version/rollback record, and short-lived
  credential removal are mandatory. Production deployment, IAM changes, and Secret changes remain
  approval-gated.

## System Theme Asset Production

- Visual planning, generation runs, prompts, provenance, and asset-level QA now live in the standalone `E:\TalkTheme-Factory` repository. Do not start or store factory runs in this application repository.
- Consume only explicitly approved clean assets from `E:\TalkTheme-자료\시스템 템플릿`.
- Keep Factory manifests and application role/slot mappings as a versioned handoff. Do not infer Android/iOS slots from factory filenames.
- The external Factory must not write `/admin/*`, Supabase, template overrides, exports, publication state, billing, or credits. The operator assembles and publishes system templates manually here.
- Generated review boards prove candidate consistency only. Android/iOS preview and export remain the final product checks.

## Windows And Encoding

- Source files stay UTF-8. Korean UI text is expected.
- Prefer `apply_patch` for manual edits.
- Do not rewrite `.ts`, `.tsx`, `.md`, `.json`, or `.css` with PowerShell `Set-Content`, `Out-File`, `>`, `>>`, or `echo`.
- Do not treat terminal mojibake as file corruption; re-read with UTF-8 before changing text.

## Waiting And Searching

Past sessions lost hours to blocked tool calls, not to the commands themselves. Do not hold a turn open just to wait.

- CI: run `gh pr checks <N> --watch --interval 20` as a background command when the agent supports one (Claude Code: `run_in_background`), then continue other work or end the turn; the completion notice resumes it. Do not write `sleep` loops around `gh pr checks`. Never merge or report success before reading the final result.
- Your own background commands: wait for the completion notice. Do not `sleep` and then `cat` the output file.
- Codex: poll a running command with one long wait (`yield_time_ms` 30000), not repeated 1-second polls.
- Search with `git grep` or `rg`. `grep -rn <text> . | grep -v node_modules` still reads all of `node_modules` first (13s vs 0.2s here, over a minute under load). For untracked files use `rg`, or `grep --exclude-dir=node_modules`. Do not run `du` on `node_modules`.

## Verification Budget

Choose the smallest useful check set for the files changed; do not run the full suite by default.
CI (`.github/workflows/ci.yml`) runs the full set on every PR, so local runs stay scoped to what you touched.

- One PC runs every worktree and agent. Run heavy commands (full `npm test`, `npm run build`, `npm run cf:build`, `npm run test:e2e`) through the shared queue: `npm run heavy -- npm test`. It waits until no other heavy command is running, so allow for the wait in the command timeout. Scoped test files, single contract checks, and CI do not need it.
- Within one session, run the full test suite, typecheck, lint, and build one after another. Overlapping them has repeatedly produced 5-second test timeouts unrelated to the change, followed by a second full run.
- While iterating, run `git fetch origin develop` then `npm run test:changed` to select tests by imports since `origin/develop`, including uncommitted changes. CI still runs the full suite.
  - Changes to `package.json` or `vitest.config.*` trigger the full suite. Use `npm run heavy -- npm run test:changed` in that case.
  - Run affected tests or checks explicitly for files read via `fs`, child processes (e.g. `scripts/verify-android-bundled-assets.mjs`), deleted dependencies or Git-quoted paths. Import matching can miss these even when other tests run.
  - Zero matches fail. For non-code changes, choose an applicable check such as `npm run check:static` or review docs-only edits directly.
- If a full run fails only with timeouts, rerun just the failed files alone before rerunning everything.
- The only exception to the serial rule above is parallelism inside `npm run check:static` (4 typechecks, lint, 7 contract checks, up to 4 processes at once). Use it for multiple static checks and run it separately from full tests and builds.
- Docs, comments, or AGENTS-only changes: no build required.
- Korean UI text changes: re-read touched lines as UTF-8 and run `npm run check:text`.
- Slot metadata or iOS export mapping changes: `npm run check:ios-slots`.
- Android color slot/export mapping changes: `npm run check:android-colors`.
- Android sample asset/removal-list changes: `npm run check:android-assets`. The removal list lives in `removeBundledOptionalDrawables()` in `lib/theme/android/buildCore.ts`; the script parses it by name, so moving or renaming that function breaks the check.
- iOS package validation or ZIP writer changes: `npm run check:ios-export`.
- `adminAssetDomain.ts` / `adminAssets.ts` contract changes: `npm run check:admin-asset-domain`.
- New or changed `supabase/migrations/*.sql`: `npx supabase db reset` against the local stack. See "Local Database".
- TypeScript logic/API changes: `npx tsc --noEmit`.
- Anything reachable from `services/android-builder/entrypoint.ts` or
  `services/ios-builder/entrypoint.ts` — which includes `lib/theme/android/buildCore.ts`,
  `lib/theme/export/catalogTransform.ts`, `lib/theme/export/inputArchive.ts`, and
  `services/shared/*`:

  ```powershell
  npx tsc -p services/android-builder/tsconfig.json --noEmit
  npx tsc -p services/ios-builder/tsconfig.json --noEmit
  ```

  Both builders compile with `moduleResolution: NodeNext` and `paths: {}`, so relative imports
  need explicit `.js` extensions and `@/` aliases do not resolve. The root check uses "bundler"
  resolution and catches neither. Keep browser-only code (DOM APIs, `templates.ts`) out of those
  import graphs; shared pure rules belong in modules like `lib/theme/android/rasterPlan.ts`.
  Resolve runtime-only globals such as `FixedLengthStream` through `globalThis` with a local
  structural type instead of a Workers type package, so the same source still compiles here.
- Production deployment guard changes: `npm test -- scripts/verify-workers-context.test.ts`,
  plus the local negative checks for `npm run cf:build:workers`,
  `npm run cf:build:production`, and
  `npm run cf:deploy:production`. Do not execute a real production deploy during local validation.
- Changes to `lib/theme` pure functions or other unit-tested logic: `npm test` (Vitest). Add/extend a `*.test.ts` beside the changed module when practical.
- Code quality / catching unused vars and hook-deps issues: `npm run lint` (ESLint flat config; `next/core-web-vitals` + `next/typescript`). CI gates on `--max-warnings 42`, the count when CI was introduced: `error` must stay 0 and warnings must not grow. Lower the baseline in `ci.yml` as warnings get cleaned up; never raise it.
- Broad route/config/export packaging changes or release confidence pass: `npm run build`.
- Low disk space (`ENOSPC`): `npm run clean:build-cache` previews regenerable output (`.next/cache`, `.open-next`, Playwright reports); add `-- --apply` to delete it. `--all-worktrees` also touches worktrees other sessions may be building in, so confirm they are idle before combining it with `--apply`.
- Editor bootstrap/autosave, `/account` export history, or cross-page navigation changes: `npm run test:e2e` (Playwright). It runs a fresh `next build` with Supabase disabled, so it takes a few minutes and overwrites `.next` — run it only when a change crosses component/API/browser-storage boundaries, and re-run `npm run build` before `npm run start`. See `e2e/AGENTS.md`.

Useful commands:

```powershell
npm run dev -- --host 127.0.0.1
npm run check:text
npm run check:ios-slots
npm run check:android-colors
npm run check:all      # all 7 contract checks, same set CI runs
npm run check:static   # typechecks + lint + check:all, in parallel
npx tsc --noEmit
npm test
npm run lint
npm run build
npm run test:e2e
```

## Local Database

Migrations are verified against a local Supabase stack, never by pushing to the linked project first.

```powershell
npx supabase start     # needs Docker Desktop running
npx supabase db reset  # replays every migration from an empty database
npx supabase stop
```

`db reset` replays the whole `supabase/migrations/` chain from scratch; `db push` only sends what is
not yet applied, so it cannot tell you a migration is broken from a clean slate. Run `db reset` for any
migration change before `npx supabase db push` sends it to the linked project.

- Local endpoints: API `127.0.0.1:54321`, Postgres `54322`, Studio `54323`, Mailpit `54324`.
- To point the app at it, swap `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
  `SUPABASE_SECRET_KEY` in `.env.local` for the `supabase start` output. Back up the production values first.
- `supabase/config.toml` is committed; `major_version` must match the linked project's Postgres major.
- Local data starts empty. `/admin/*` needs an account whose `user_id` is in `admin_profiles`.

New tables must grant `service_role` explicitly. It inherits only `REFERENCES`, `TRIGGER` and
`TRUNCATE` here, so anything reached through `createAdminClient()` fails with `42501 permission denied`
at the table grant — before RLS is consulted. Verify RLS by querying PostgREST directly rather than
through the UI, so "the screen hides it" is not mistaken for "the database blocks it".

Testing/lint setup: Vitest (`vitest.config.ts`; `*.test.tsx` runs in happy-dom and `*.test.ts`/`.mjs` in node — put `// @vitest-environment happy-dom` on the first line of a `.ts` test that needs the DOM or covers a `typeof window` branch; `@/` alias, setup in `vitest.setup.ts`) with `@testing-library/react`; Playwright (`playwright.config.ts`, specs in `e2e/`, `e2e/**` excluded from Vitest); ESLint 9 flat config (`eslint.config.mjs`). `scripts/**` are Node-only and excluded from lint. All are devDependencies (no bundle/edge impact).

Next 15 uses `./.next/types/routes.d.ts` for generated route types in this project; keep `next-env.d.ts` on that path.

`npm run build` may show existing Turbopack/NFT warnings around the Android sample project. Treat warnings as pre-existing unless the current change clearly introduced them.

## Agent Control Layer (MVP)

- `docs/control/STATUS.md` is a local-only operational snapshot. The `docs/` directory is intentionally ignored by Git; never force-add this file to the application repository. It is a convenience for the coordinator/operator, not the source of truth for code review or deployment state.
- Update `STATUS.md` only at meaningful checkpoints: when a Normal-or-larger task starts, when it completes, when it is blocked, or when a user Decision Gate is needed. Simple tasks do not require a status update.
- Keep the existing `docs/plans/` structure as the detailed plan queue. Do not create an Initiative, Decision database, or Review file for every task. Add those only when repeated work shows a real need.
- Use Orca messages for cross-agent handoff and review instead of copying full conversations or creating a per-task artifact by default. A handoff should contain only:

  ```text
  Task
  Goal
  Scope
  Changed
  Validation
  Risks / Open Questions
  Review Request
  ```

- A review response should state `Verdict` (`approve`, `changes_requested`, or `blocked`), list findings by severity, report validation performed, and identify any user Decision Gate. The reviewer reads the task, relevant scoped `AGENTS.md`, current code, Git diff, and handoff; it should not reread the full prior conversation.
- Default routing is adaptive: Simple = one agent; Normal = Builder then Reviewer; Complex = Coordinator with explicit Orca tasks and a reviewer; Strategy = Product/Growth analysis plus technical feasibility review when useful. Claude and Codex are not assigned permanent Builder/Reviewer identities.
- Use one writer per worktree and run review sequentially after the writer's changes are stable. Use separate worktrees when multiple agents must write concurrently.
- Agents may prepare branches, commits, PRs, and scoped verification. Explicit user approval is required before production deployment, data deletion, irreversible database migrations, high-cost actions, or security-risk changes. A passing CI check is not product approval.
- The Coordinator should surface only unresolved product/UX/behavior changes and the approval boundaries above. Technical disagreements should receive one evidence-based peer review attempt before becoming a user Decision Gate.
