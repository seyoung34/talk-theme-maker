# lib/theme

Core theme domain layer: slot vocabulary, templates, project state resolution, diagnostics, platform exports, and template/admin asset repositories.

## Key Files

- `types.ts`, `templates.ts`, `manifest/`: resource roles, slots, candidates, metadata, export mapping.
- `SLOT_EXPORT_KEYS.md`: generated table of every slot and the key it actually writes — the Android
  `colors.xml` entry or drawable path, the iOS CSS block and property. Regenerate with
  `npm run docs:slot-keys`; never edit it by hand.
- `project/state.ts`, `project/diagnostics.ts`, `project/export.ts`: shared project resolution and export readiness.
- `android/`, `ios/`: platform-specific packaging and validation.
- `systemTemplates/`, `adminAssets.ts`, `userTemplates.ts`: separate template/asset persistence paths.
- `role/persistence.ts` (role-model step 2b-1): autosave, recovery and user-template records also carry `schema: 2`, `roleDraft` and `mirrorSig` (additive; the legacy slot-keyed top-level fields and `version: 1` are still written). The read path (`resolveRecordDraft`, `readRoleDraftFromRecord`) is behind `NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1` (default off = legacy fields only). `role/ownedId.ts` owns the `<owner>:<kind>:…` candidate/upload id prefix; `role/projection.ts` rewrites that owner between slot id and role key. **Known limit:** an old app build rewrites whole records and drops `roleDraft`, so after a rollback + save the opposite platform's role-only values can be lost (A+B saved on Android → old build edits iOS and saves → new build with the flag on recovers without B; symmetric the other way). The guarantee is active-platform edits only; the flag defaults off and admin-first rollout limits exposure; mitigation candidate, not done: keep `roleDraft` under a separate IndexedDB record key the old build cannot overwrite. Do not build or test ids with inline ``startsWith(`${slot.id}:`)``.
- `role/editorState.ts` + `components/project/hooks/useRoleEditorState.ts` (role-model step 2b-2a, same read flag): the editor state holds the canonical `RoleDraft` (`roleDraft = lift(draft, platform, base = seed)`; `seed` is re-set only on load/new start/platform switch, so edits never re-seed). The slot-keyed `draft` stays the active-platform view for UI/preview/export; hidden roles never reach export input. `switchPlatform(next)` re-projects (no per-platform value copies), is refused for an unsaved system template, while saving/exporting, or while images materialize. Load paths seed through `prepareRestoredEditorState`/`createRoleDraftFromView` (default selections are filled for both platforms at load so switching never creates values or changes the signature). Autosave/recovery/my-template writers store the state's `RoleDraft` verbatim when given (no previous-record carry-over), and `createRoleDraftSignature` (`components/project/draftSignature.ts`) is platform-independent. `window.__editorDebug` exists only in builds with `NEXT_PUBLIC_E2E_EDITOR_DEBUG=1` (playwright config). The toggle UI (step 2b-2b) is `components/project/PlatformToggle.tsx`, shown only when `NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1` + the read flag + an admin session (`/api/session` `isAdmin`, `hooks/useAdminSession.ts`) + the regular user editor (not `mode="admin"`); the same condition turns on the device-frame preview (`PreviewPhoneFrame`, chatroom/main/tabs/more only). Any other case renders the editor exactly as before (gate: `components/project/platformToggleGate.ts`).
- `engineResult/`: read-only import adapter for the external AI engine (factory-v2) result manifest → `UserTemplateRecord` draft. Hand-written guards mirror the engine contract (no `zod`); nothing imports it yet. `engineResult/compose/` is a copy-port of factory-v2's bubble composition (placement, stretch solver, canvas fit, planned configs; no `zod`) — nothing calls it yet. Its `dom/` subfolder (canvas render, `generateBubbleSet`, `composeEngineBubbles`) is **browser-only**: never import it from server routes or the `services/*` builder graphs. `fixtures/README.md` there says how the factory golden is made; `node scripts/verify-compose-browser.mjs` (not in CI; needs the installed Playwright Chromium) replays it in headless Chromium. Engine calls, credits and DB are out of scope. `engineResult/toRoleDraft.ts` and `compose/roleDraftPatch.ts` lift both platforms of a result into one `role/` `RoleDraft` (role-model step 2a); same-content images (manifest sha256+bytes) merge into one upload per role, the larger square wins (`report.needsResize`), and bubbles keep one border-less artwork plus geometry (the Android marker border is added at export). Differing colours go to the colour-only `RoleDraft.shadow` via `mergePlatformRoleDrafts`. Nothing calls them yet; `engineResultToUserTemplate` is unchanged.

## Rules

- `ThemeResourceRole` is the stable contract across UI, preview, export, and DB metadata. Add or rename roles deliberately.
- Template defaults are immutable; user/system edits are overrides.
- Use `getResolvedAssetUrl`, `getResolvedColor`, `getSelectedUpload`, and related project-state helpers as the normal read path.
- Keep Android/iOS export quirks out of `components/project`; expose shared request/result types instead.
- Manifest checks are contract checks. Update verification scripts only when the contract intentionally changes.

## Relevant Checks

- Any `manifest/*.slots.json` change: `npm run check:slot-keys` (fails if `SLOT_EXPORT_KEYS.md` is stale).
- Slot or iOS mapping changes: `npm run check:ios-slots`.
- Android color mapping changes: `npm run check:android-colors`.
- Shared TypeScript contract changes: `npx tsc --noEmit`.
