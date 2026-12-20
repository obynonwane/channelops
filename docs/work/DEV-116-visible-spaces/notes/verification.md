# Verification: DEV-116 visible Spaces

## PR 1 (api rules, merged as #416)
- api suite 238 files / 3038 tests, also with `TENANT_RLS=on`; lint 98; jscpd 0.47%.
- `spaces-create-and-leave.test.ts`: operator creates and is admin; drafter and viewer get 403 with the sentence; the only Space cannot be left (409); one of two can.

## PR 2 (web)
- web suite 41 files / 215 tests; typecheck clean; lint 211 (ceiling lowered from 212); format clean.
- Browser check on a throwaway local stack (new account, light mode, wide window):
  - the sidebar shows the Space name ("Default") for an account with one Space;
  - the Dashboard shows the strip: "Create a Space" first, the active Space highlighted;
  - the strip's create card opens `/spaces?new=1` with the form open;
  - creating "Marketing" made it active, with its own tile colour, and showed it in the strip and the list;
  - **found and fixed:** the form stayed open after creating (the `?new=1` reader re-opened it on every render); failing test first, then the fix;
  - the sidebar menu lists both Spaces, All Spaces, Create a Space, Leave this Space;
  - the Channels page says "Channels in: Marketing" and follows the active Space;
  - leaving Marketing (one of two) worked; leaving Default (the last) showed "You need to be in at least one Space. Join another first."

## Not verified
- A narrow (phone) window.
- The "Sending in" line on the compose page in the browser (covered by a component test only).
- A drafter or viewer signing in and not seeing the create controls (covered by component tests only).
- Many Spaces in the strip (scroll fades and arrows with real overflow).
