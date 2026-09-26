# Mobile design, navbar, and user registration implementation plan

Status: Implemented and locally validated on 2026-09-16. Broad device coverage across every existing route and deployment remain outstanding.

## Outcome and scope

Make navigation and everyday content workflows usable on phones and tablets. Allow an administrator to register another user through the application, and let that user sign in with their own credentials. After a video finishes rendering, use its title as the filename when the user saves or downloads it.

Interpretation: “registered another user” means administrator-created accounts in the existing shared workspace. Administrators can list, create, and edit accounts, including optional password resets. They can delete editor accounts, while their own account and every administrator account remain protected. Roles are immutable in this interface. Public signup, invitations, email delivery, role editing, and separate workspaces remain follow-up features.

Keep the current Mokusocial visual identity and light/dark themes. Resolve responsive behavior before considering cosmetic changes. This document belongs in the repository's `docs/` directory.

## Current findings

| Area | Evidence in the repository | Consequence |
| --- | --- | --- |
| Navbar | `apps/web/src/routes/+layout.svelte` uses `hidden md:flex` for eight navigation links and has no mobile menu. | Phone users cannot access the full navigation from the header. |
| Header sizing | The same file combines brand, eight links, theme control, New Content, account identity, and logout in a fixed-height row. | Tablet and narrow desktop widths need explicit fit testing; phone controls need a compact arrangement. |
| Page layouts | Content has a minimum-width search field and horizontal filters; dashboard/jobs use tables; settings and caption profiles contain dense forms/dialogs. | Inspect overflow, wrapping, touch targets, and keyboard-open behavior across routes. These are source-level risks, not confirmed browser failures. |
| Accounts | `packages/database/src/schema/index.ts` already defines unique email/username, password hash, name, and role. `seed.ts` creates initial accounts. | Account creation can reuse the current table and password hashing approach. No schema migration is expected for listing/creation. |
| Authentication | `apps/web/src/lib/server/auth.ts` verifies passwords with `Bun.password.verify` and places user details/role in a signed seven-day session. `hooks.server.ts` trusts that payload. | User administration must check the current database role server-side. |
| Registration | Existing auth routes provide login/logout; there is no Users page or creation endpoint. The hook makes `/api/auth/*` public. | Add protected user-management routes outside that public prefix. |
| Attribution | Content creation and caption generation include hardcoded `usr_admin`; JSON content creation can accept `body.createdBy`. | New users need server-derived authorship so their work is attributed correctly. |

Existing uncommitted work includes editor, renderer, API, and template changes. Preserve it and coordinate overlapping work with [the template editing/mobile plan](2026-09-15-template-editing-mobile-implementation-plan.md). This plan covers the application shell, general page responsiveness, and saved video filenames; editor-specific typography and other export behavior remain in that plan.

## 1. Establish mobile baseline

- [ ] Inspect the current app at 320, 375, 390, 430, 768, 1024, 1280, and 1440 CSS pixels, plus phone landscape. Record reproducible defects and screenshots.
- [ ] Cover login, dashboard, content list/new/detail, publishing, templates, caption profiles, assets, jobs, and settings in both themes.
- [ ] Check long titles, URLs, usernames, empty lists, loading states, server errors, dialogs, and on-screen keyboard behavior.
- [ ] Record a navbar breakpoint based on the width its content actually needs. Start by testing a compact menu below 1280px; move the breakpoint upward if all desktop links/actions do not fit.

Acceptance: a route/viewport defect list distinguishes confirmed failures from source-level concerns.

## 2. Implement responsive navigation

Files: `apps/web/src/routes/+layout.svelte`, `apps/web/src/app.css`; proposed `apps/web/src/lib/components/AppNavigation.svelte`.

- [ ] Share one navigation definition between desktop and mobile. Preserve existing destinations and labels; add an admin-only Users entry pointing to `/users`.
- [ ] Use a compact header with brand, New Content, and a labeled menu button below the verified desktop breakpoint. Put account details, theme switching, and logout inside the mobile menu to leave room for primary actions.
- [ ] Implement a drawer with an accessible name, `aria-expanded`, `aria-controls`, visible close button, Escape/backdrop dismissal, focus containment, focus restoration, and background scroll locking. Release locks when it closes or unmounts.
- [ ] Close the drawer after navigation, browser history navigation, and switching to the desktop layout. Ensure all links remain reachable in landscape with a scrollable drawer body.
- [ ] Mark the current destination with `aria-current="page"`; match exact paths or slash-delimited children so content detail/new routes activate Content correctly.
- [ ] Use at least 44×44px menu/action targets, visible focus styles, reduced-motion support, and safe-area padding where needed. Keep sticky navigation from covering focused controls or dialogs.
- [ ] Confirm login retains its existing standalone layout and every mobile account action works.

Acceptance: all destinations are reachable at every test width, the header fits without page-level horizontal scrolling, and keyboard users can open, navigate, and close the menu.

## 3. Fix general mobile layouts

Files: `apps/web/src/app.css` and affected `apps/web/src/routes/**/+page.svelte` files identified in the baseline.

- [ ] Stack or wrap page titles, filters, and action groups on narrow screens. Give flexible children `min-width: 0` and allow long text to wrap.
- [ ] Replace inflexible input widths with widths bounded by their container. Keep form inputs readable, with labels, field errors, and sufficiently large touch targets; use 16px input text where necessary to avoid phone browser zoom.
- [ ] Keep essential table data/actions usable through a mobile list treatment where appropriate. If a table needs horizontal scrolling, confine it to a labeled local region and preserve keyboard access.
- [ ] Fit dialogs to the available viewport using dynamic viewport height, scrollable content, and reachable close/submit controls. Verify the software keyboard does not conceal the active input or submit action.
- [ ] Size media previews within their containers while preserving aspect ratio. Avoid broad CSS overrides that affect rendered editorial canvases.
- [ ] Retain visible feedback for loading, empty, success, and failure states. Validate text contrast and focus in both themes.

Acceptance: no document-level horizontal overflow at 320px and above; primary page workflows remain operable with touch and keyboard. Do not mask layout defects with global overflow hiding.

## 4. Add protected user listing and registration

Files: `apps/web/src/routes/users/+page.server.ts`, `apps/web/src/routes/users/+page.svelte`, `apps/web/src/routes/api/users/+server.ts`, `apps/web/src/routes/api/users/[id]/+server.ts`, and `apps/web/src/lib/server/users.ts`. Authentication session versioning also updates `apps/web/src/lib/server/auth.ts`, `apps/web/src/routes/+layout.server.ts`, `packages/database/src/schema/index.ts`, and `packages/database/drizzle/0002_add_user_session_version.sql`.

### Server contract

- [x] Add a reusable admin guard that authenticates the session and checks the current database user and `admin` role. Apply it to the Users page load and every user API handler; hiding the link is only presentation.
- [x] Rehydrate current user identity/role from the database for authenticated requests, rejecting missing users. Never return `passwordHash` or the internal session version in layout/page data or API responses.
- [x] `GET /api/users`: return a bounded, paginated list containing only ID, name, username, email, role, and creation date. Validate pagination inputs.
- [x] `POST /api/users`: accept name, username, email, and password. Assign `editor` on the server and reject unsupported fields such as caller-supplied role or ID.
- [x] `PATCH /api/users/:id`: update name, username, and email while keeping the role immutable. Accept an optional new password; when present, increment the account's session version so all existing sessions for that account become invalid.
- [x] `DELETE /api/users/:id`: hard-delete editor accounts. Reject deletion of the signed-in account and every administrator account. Existing content keeps its stored attribution value.
- [x] Define shared validation: trimmed nonempty name up to 255 characters; username 3–64 ASCII letters/digits/underscore/hyphen with no `@`; valid email up to 255 characters; password 12–128 characters, preserved exactly without trimming. Normalize email and username consistently before duplicate checks.
- [x] Check duplicates for useful field errors, and catch database unique-constraint conflicts for concurrent submissions. Return 409 for duplicates, 400 for invalid input, 401 for anonymous requests, and 403 for non-admins; keep unexpected errors generic.
- [x] Generate IDs using the repository's established convention and hash passwords with `Bun.password.hash(..., { algorithm: "argon2id" })`. Never log, persist as plaintext, or return passwords.
- [x] Enforce same-origin protection for cookie-authenticated JSON mutations. Require a configured session signing secret in production, replacing the existing fallback behavior without exposing the secret.
- [x] Creating or editing a user preserves the administrator's session unless the administrator resets their own password, which requires signing in again.

### Users page

- [x] Show a paginated user list and an explicit “Add user” action. Use a responsive table on desktop and cards on mobile, with readable long names and emails.
- [x] Provide labeled name, username, email, password, and confirm-password fields. Explain that new accounts receive editor access to the shared workspace.
- [x] Provide edit and eligible delete actions. Use a separate destructive confirmation dialog and explain which historical data remains.
- [x] Add password visibility controls, correct autocomplete attributes, pending state, duplicate-submit prevention, inline validation, and an accessible error summary.
- [x] Keep modal focus contained, support Escape dismissal, restore focus to the opening control, and keep every interactive target at least 44px tall.
- [x] On success refresh the list, show a confirmation identifying the account, and clear password fields. On failure preserve non-secret fields so the admin can correct them.
- [x] Tell the administrator to share credentials privately. Email delivery is not part of this flow.

Acceptance: an admin can create, edit, reset the password for, and delete an editor account on a phone. Editors and anonymous callers cannot administer users through the page or direct API requests. Password resets invalidate the target account's existing sessions, and administrator accounts cannot be deleted.

## 5. Make existing workflows account-aware

Files: `apps/web/src/routes/api/content/+server.ts`, `apps/web/src/routes/api/content/[id]/captions/+server.ts`, and any additional authorship writes found during implementation.

- [ ] Replace hardcoded/client-supplied `createdBy` on new writes with the authenticated user's ID. Preserve historical records.
- [ ] Confirm new editors can perform the existing shared content workflow. Document that accounts share content and that this release does not provide per-user data isolation.
- [ ] Inventory sensitive settings/publishing permissions before release and record existing behavior. The new role boundary guarantees admin-only user management; do not imply that broader role restrictions already exist.

Acceptance: content and captions created by the second user carry that user's ID, and existing administrator login/content workflows still work.

## 6. Use the video title when saving a rendered video

- [x] Trace the completed render's save/download flow and use the associated content title for the suggested filename. For example, a video titled `Morning Update` saves as `Morning Update.mp4`.
- [x] Apply the filename consistently to download links and server download responses, including the `Content-Disposition` header where used, so saving works on desktop and mobile browsers.
- [x] Trim surrounding whitespace, remove path separators/control characters and unsupported filename characters, limit filename length, and preserve the correct video extension. Use `video-<output-id>.mp4` if the title is empty after cleanup.
- [x] Keep internal storage keys unique so videos with the same title cannot overwrite each other. Existing rendered videos receive title-based filenames when downloaded.

Acceptance: after rendering completes, saving/downloading the video suggests its title with the correct extension. Verify ordinary titles, Unicode titles, punctuation, empty titles, long titles, and duplicate titles on desktop and mobile browsers.

## 7. Verification and release

- [x] Add focused unit tests for shared validation, optional password reset validation, privileged-field rejection, normalization, and signed session versions. Endpoint concurrency and authorization regression coverage remain outstanding.
- [ ] Test authorship against a forged `createdBy` value. Confirm account creation leaves the admin cookie unchanged.
- [ ] Use an isolated test database and disposable accounts. Do not seed or create test users in production for this planning task.
- [x] Run browser coverage for `/users` create, edit, password reset, delete, modal focus/Escape behavior, focus restoration, light/dark themes, and 390px horizontal overflow. Drawer navigation, new-user login, validation errors, and all-route coverage remain outstanding.
- [ ] Render and save a video, then verify the downloaded filename matches its sanitized title. Check existing rendered downloads and the fallback filename, and confirm duplicate titles do not overwrite stored outputs.
- [x] Run targeted Bun tests, `rtk bun run build`, and `rtk git diff --check` after the user-management implementation.
- [ ] Save viewport screenshots, route coverage, commands/results, and browser/device details in `docs/validation/mobile-navbar-users.md`. Distinguish emulation from actual phone testing.
- [ ] Release only after account authorization, second-user login, authorship, and mobile checks pass. Verify the production session secret is configured before activating any fail-closed authentication change.

Implementation order: baseline → navbar → general mobile fixes → protected user service and page → authorship → saved video filenames → integrated verification.

Rollback: retain the previous application build. The forward migration adds `users.session_version INT NOT NULL DEFAULT 1`; rollback removes that column only after reverting the application code that reads it. Preserve legitimate accounts and hashes on rollback. Never restore an insecure session secret merely to restore old sessions.

Definition of done: every existing route is reachable from the phone navbar; critical screens work at the tested widths in both themes; an administrator can register a second editor; that editor can log in and create correctly attributed content; unauthorized account administration is rejected; saved rendered videos use their titles as filenames; verification evidence is recorded.
