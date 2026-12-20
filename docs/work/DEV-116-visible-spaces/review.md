# Review: DEV-116 visible Spaces

## PR 1 (#416) api rules

7 findings: 2 fixed (test selection by role, raw error text), 5 accepted with reasons (see the PR comment).

## PR 2 (#417) web

Level: high. 9 findings, each checked against the code.

| # | Finding | Severity | Disposition |
|---|---|---|---|
| 1 | The switcher disappeared when there was no active Space | Important | **Fixed.** It always renders; with no Space it reads "Choose a Space" and keeps All Spaces and Create a Space. Test added. |
| 2 | "Create a Space" did nothing on `/spaces?new=1` after Cancel | Important | **Fixed.** The page clears `?new=1` once the form is open. Test added. |
| 3 | The phone drawer stayed open after a switcher link | Important | **Fixed.** `SpaceSwitcher` takes `onNavigate`; the sidebar passes its close. Test added. |
| 4 | "Leave this Space" offered for the only Space | Nit | **Fixed.** Hidden when there is one Space. Test added. |
| 5 | Menu does not close on an outside click; `menu` roles without arrow keys | Nit | **Later.** Escape, selection and the trigger close it; an outside-click and full menu keyboard pattern is a follow-up. |
| 6 | `useOrgRole` stays unset when `/me` fails; role fetched three times | Nit | **Accepted.** The API still enforces; a shared role source is a separate cleanup. |
| 7 | Hard-coded colours in the dark sidebar menu | Nit | **Accepted.** Matches the existing sidebar code, which has no tokens yet; sidebar tokens are a separate change. |
| 8 | Scroll arrows enabled with nothing to scroll; `scrollIntoView` can move the page | Nit | **Later.** Cosmetic; to revisit when a real many-Spaces check is done. |
| 9 | Sidebar group "Workspace" next to the Space switcher | Nit | **Fixed** (renamed "Main"). `showSpaces` in Channels stays: it only gates the Space choice when adding a channel, by design (spec 8). |
