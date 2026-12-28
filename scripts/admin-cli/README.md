# talktheme-admin

Run from the repository root with Node and Playwright Chromium installed.

**Local origin warning** — Verify that your own trusted app and Supabase processes own ports 3000 and 54321 before logging in. The app receives session cookies and Supabase receives the login credentials. Use local test credentials only. The CLI clears DEBUG before loading Playwright to prevent credential logging.

```sh
node scripts/admin-cli/index.mjs whoami
node scripts/admin-cli/index.mjs asset list --kind bubble --json
node scripts/admin-cli/index.mjs asset import scripts/admin-cli/manifests/bubbles-v2.json
node scripts/admin-cli/index.mjs asset republish bubbles-v2.1_white-pure.me_01
```

Import validates files offline if both login fields are absent. Its upsert plan leaves remote state unknown. For a live comparison set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, and TALKTHEME_ADMIN_EMAIL and TALKTHEME_ADMIN_PASSWORD in .env.admin.local. Environment variables take precedence. The local pair uses http://127.0.0.1:54321 and http://127.0.0.1:3000. Hosted projects use https://talktheme.shop and must pass the app session check.

Writes require `--apply` and hosted writes also require `--confirm-prod <project-ref>`. Use `--only key1,key2` to narrow imports. A key owns its candidate metadata, including enabled state, empty tags and note, and one all-platform asset-kind target. Rename a key to create a different candidate. Avoid concurrent web edits. Republish submits the existing canonical PNG to the catalog endpoint, which reuses matching active bytes and checks missing previews.

The manifest uses plain @3x PNG artwork. The sample marker ranges came from contiguous black border runs in the sibling nine-patches, with exclusive ends. The domain conversion androidMarkersToBubbleGeometry supplies insets and stretch. Optional geometry is keyed by android or ios.

Runs and pre-write backups (including original bytes) stay in `%LOCALAPPDATA%/talktheme-admin/runs`. Keep backups private. Repeat the same apply command with `--resume <runId>` to retry unfinished items with matching inputs. After a crash check the PID in apply.lock before manually clearing a stale lock. Exit codes are 0 for success, 1 for invalid input or setup, 2 for item failures and 3 for authentication or target mismatch.

## System templates

### Preview and patch

Use an existing bundle ID or unique title with Android and iOS basic variants. Both commands read the authenticated admin snapshot. Preview and dry-run never write DB rows or Storage objects.

```sh
node scripts/admin-cli/index.mjs template preview <bundle> --out ./out
node scripts/admin-cli/index.mjs template preview <bundle> --file patch.json --out ./out
node scripts/admin-cli/index.mjs template patch <bundle> --role main_background --image bg.png
node scripts/admin-cli/index.mjs template patch <bundle> --role main_title_color --color "#2B2B2B"
node scripts/admin-cli/index.mjs template patch <bundle> --role main_title_color --platform ios --color auto
node scripts/admin-cli/index.mjs template patch <bundle> --file patch.json --preview ./out
node scripts/admin-cli/index.mjs template patch <bundle> --file patch.json --apply --plan <planHash> --confirm-prod <ref>
```

Paths in JSON are relative to the JSON file. Use PNG and canonical roles. A manual color accepts #RRGGBB or #AARRGGBB. Use auto for slots with a palette recipe.

```json
{
  "version": 1,
  "changes": [
    { "role": "main_background", "image": "./bg.png" },
    { "role": "main_title_color", "color": "#2B2B2B" },
    { "role": "bubble_me_1", "platform": "android", "image": "./me.9.png",
      "geometry": { "contentInsets": { "top": 4, "left": 8, "right": 8, "bottom": 4 }, "stretch": { "x": 15, "y": 10 } } }
  ]
}
```

Default changes target both platforms. Specify android or ios for a split value or platform-specific slot. Shared values reject single-platform changes. Bubbles require a platform and JSON geometry in artwork pixels (exclude the .9.png border), or all three markers, insets and stretch. Avoid duplicate targets and unchanged requests. A missing requested change in the materialized patch aborts the operation.

Review results[0].plan including automatic color changes, then repeat the command with results[0].planHash. The hash covers the project, snapshot, input file digests and resolved plan. Changed inputs require another dry-run. Published writes require --allow-published. The project ref protects against targeting mistakes. Obtain operator approval separately. Avoid concurrent web edits. Patch retains earlier Storage objects for the existing restore command and reports the backup path on apply. Check partial failures before retrying.

The output directory receives four PNGs per platform and side, plus a comparison with before on the left and after on the right. Rows show friends, chats, chatroom and profile. A 화면에서 확인 불가(unrendered_in_4screen) warning identifies changes outside these screens. The comparison appends those input images in plan order and saves their original PNGs separately.

### Other template commands

```sh
node scripts/admin-cli/index.mjs template list --json
node scripts/admin-cli/index.mjs template show "기본 템플릿"
node scripts/admin-cli/index.mjs template reset "기본 템플릿" --slots android-bubble-me-1,ios-bubble-me-1
node scripts/admin-cli/index.mjs template upsert scripts/admin-cli/manifests/basic-dark.json
node scripts/admin-cli/index.mjs template regenerate --all
node scripts/admin-cli/index.mjs template publish <bundle-id> --status published --visibility public
node scripts/admin-cli/index.mjs restore <backup.json>
```

Review the dry run first. The same apply and hosted confirmation flags apply here. Editing a published template or restoring a published backup requires `--allow-published`. Publishing uses the explicit publication command. Upsert replaces the selected platforms’ overrides and sets the bundle to draft/private even on reuse. Select duplicate titles with `--bundle <id>`. Retry a partial save with `--only android` or `--only ios`. Template operations span multiple requests and can partially succeed.

`reset --slots` takes image slot ids only, and also clears slots that reuse a removed upload (selection and bubble edits). An unknown id or a color slot id stops the command with exit 1 before anything changes; resetting color slots is not supported. Rerunning `reset` or `upsert` after a partial failure rebuilds a stale role draft and regenerates empty previews, even when there is nothing left to remove or save.

With `--apply`, a failed template does not stop the remaining ones. The report lists `runId` and, per template, `id`, `backup` and `error`, and the command exits 2. Use the listed backup with `restore` if needed; `restore` leaves `sort_order` as it is. A manifest without `tags` keeps the existing tags, and unknown color role or platform keys are rejected.

Upsert supports offline validation without login fields. The dark asset set has 28 Android and 16 iOS images. Android bubbles are uploaded as plain PNGs: a sibling nine-patch only supplies the markers, and export rebuilds the `.9.png`. Roles present on both platforms are uploaded as one file with one name and the same bubble values (square images of different sizes use the larger one), and the upsert plan reports what would still differ in `roleMerge`. For a standalone Android bubble PNG supply `platforms.android.markers[slotId]` with top, bottom, left and right ranges (one-based, exclusive end). All 44 Android and 42 iOS color slots are required for a two-platform import.

Template backups under `%LOCALAPPDATA%/talktheme-admin/backups` contain the bundle and variant rows. Restore only trusted backups for the same project and existing IDs. It restores metadata and references, so keep the referenced Storage files. Template saves and preview regeneration through this CLI retain previous files for recovery. Concurrent web changes can still conflict between requests.

### Recommendation visibility

On import, omitting `enabled` preserves the current visibility of existing assets, including when their files change. New assets default to public. Set `enabled` explicitly to a JSON boolean to override visibility.

Run with admin credentials, including for dry runs. Use comma-separated asset UUIDs and exactly one visibility flag.

```sh
node scripts/admin-cli/index.mjs asset visibility <id1,id2,...> --hidden --json
node scripts/admin-cli/index.mjs asset visibility <id1,id2,...> --hidden --apply --confirm-prod <ref>
node scripts/admin-cli/index.mjs asset visibility <id1,id2,...> --public --dry-run
```

Review each title and the before/after enabled values before applying. Matching rows are skipped. Only recommendation visibility changes. Existing template references, signed access and exports remain available. Cached picker results can persist until expiry. The usual apply lock, journal, resume and exit codes apply.
