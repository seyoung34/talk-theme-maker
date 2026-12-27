# talktheme-admin

Run from the repository root with Node and Playwright Chromium installed.

**Local origin warning** — Verify that your own trusted app and Supabase processes own ports 3000 and 54321 before logging in. The app receives session cookies and Supabase receives the login credentials. Use local test credentials only. Disable Playwright debug logging before running the CLI because protocol logs can expose credentials.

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
