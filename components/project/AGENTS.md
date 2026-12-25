# components/project

Main `/edit` editor UI. Key files: `ProjectImporterClient.tsx` orchestrates editing, `ProjectQuickEditPanel.tsx` owns slot controls, `ProjectPreviewPanel.tsx` wires previews, `projectModel.ts` centralizes labels/candidate shaping, and `exportClient.ts`/`hooks/useProjectExport.ts` handle export requests.

## Rules

- Persisted/exported theme values belong in `lib/theme/project` shapes, not component-only state.
- Build slot candidates through `buildSlotCandidates`; keep section/group labels in `projectModel.ts`.
- Export actions should go through the existing export client/model/hook boundary.
- Keep the editor dense and stable; this is a repeated-use tool.
- Large files should get narrow patches or small extractions, not whole-file rewrites.

- `PlatformToggle` and the `deviceFrame` preview are gated together by `platformToggleGate.ts` (toggle flag + read flag + admin session + not the system-template admin editor). Do not show the frame or toggle outside that gate, and keep the markup unchanged when the gate is closed (baseline snapshots under `__snapshots__/` were generated from the pre-toggle sources).
- With `NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1` the editor also holds a canonical `RoleDraft` (`hooks/useRoleEditorState.ts`); `draft` stays the active-platform slot view. Do not add per-platform value copies — switch with `switchPlatform` (re-projection). New persisted editor state must go through the `RoleDraft`, not only the slot view, or it is dropped on a platform switch.

- `readAutosaveDraft`/`readRecoveryDraft`/`getUserTemplate` may return a `sideRoleDraft` (role-model S2 side record, read flag on, only when the main record lacks a usable `roleDraft`). Pass it to `resolveRecordDraft` as `sideRoleDraft`; never persist it back.
- A system template opened with both variants merged (`activeSystemTemplate.roleMerge`, role-model 3a) may switch platform without saving only when `NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED=1` too; do not infer this from `activeSystemTemplate` alone, and never write the server variants from the editor state.
- Reloading a saved AI result goes through one `useAiJob` restore session (`beginRestore` → `onFile`/`done`/`fail`); hand the downloaded files to `done` so the panel never downloads them twice. Do not cancel it on `projectScope` changes: for my templates `loadReady`, the scope change and the restore start all land in the same tick.
- `templateStartHandoff.ts` is a single in-memory `/template` → `/edit` handoff, never a source of truth: the editor claims it only after the tab lock and autosave/recovery decisions, and anything unverifiable falls back to the repository path. Do not persist its files or put gallery preview WebPs in it, and keep `ready` unset for my templates until the final draft is applied (an early `ready` flashes the base theme).
- `/edit?aiJob=<id>` never reads the saved session copy: `takeTemplateStartPayload` starts from `basic`, the editor stays on the loading screen until the AI result is applied, and a failure shows the AI error panel instead of any other theme. The applied theme is new work (no user/system template identity), so never carry the previous template id into it. Build and clear that address only through `aiJobUrl.ts`.
- Recent work is asked about in one dialog (`AutosaveResumeDialog`), in the gallery before leaving it; the editor asks only for a direct `/edit?aiJob`. Reload and plain `/edit` restore it silently with a notice. "새 테마로 시작" must not clear the record: it is replaced when the first edit is saved (`deferredReplacement`).
- `PreviewPhoneFrame` is the one phone shell for both the gallery modal and the editor; size its bezel with `--phone-unit`, never fixed px, or the two phones stop overlapping. `hooks/usePreviewReady.ts` reports the first settled editor phone once per mount (assets decoded or failed, canvas drawn, rect stable); it is a transition signal, not a save/edit gate. It ends exactly once: ready, or `onUnsettled` (3s after mount, or unmounted first).
- `components/template/phoneTransition.ts` flies a visual clone of the gallery phone in the root layout (`PhoneTransitionHost`) the moment start is pressed, without waiting for `/edit`. Its destination is `[data-editor-skeleton-phone]` in a cloned `EditorSkeleton`, so that slot must keep the same geometry as the real editor phone: change `EditorDesktopLayout`/`EditorMobileLayout`/`MobileScaledPreview`/the `<main>` padding and `EditorSkeleton` together. The phone and skeleton are the loading screen (up to 12s; back to the modal after 3s if `/edit` never opens); when the editor is ready any offset is corrected, the skeleton fades, and only then is the phone swapped. `app/edit/loading.tsx` and `InitialTemplateLoadingPanel` show the same skeleton on direct visits. It is decoration: cancel it (`cancelPhoneTransition`) for anything the user must read or answer (including `app/error.tsx`), input to the covered page is swallowed until the skeleton starts clearing, never wait on it, and never touch history, autosave or the handoff from it. Entrance/size transitions are suppressed only through `html[data-phone-transition]` in `app/tool-ui.css`.
- Android app channel: any overlay or sheet that is not a Radix dialog must register `useAppBack` (`components/runtime/useAppBack.ts`), or the hardware back button leaves the editor instead of closing it. Storage wording comes from `getPersistenceNotice(channel)` and policy links inside a form use `PolicyLink`; never add file downloads, direct links or install steps to the app channel.

## Avoid

- Preview-only overrides that export cannot observe.
- Mixing admin asset candidates into user uploads without source metadata.
- Re-coupling the legacy `/project` flow; current direction favors `/template` and `/edit`.
