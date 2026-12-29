# Review: DEV-116 visible Spaces

## PR 1 (#416) api rules

7 findings: 2 fixed (test selection by role, raw error text), 5 accepted with reasons (see the PR comment).

## PR 2 (#417) web

Level: high. 9 findings, each checked against the code.

+---+------------------------+-----------+-----------------------------------------------------------------------------+
| # | Finding                | Severity  | Disposition                                                                 |
+===+========================+===========+=============================================================================+
| 1 | The switcher           | Important | **Fixed.** It always renders; with no Space it reads "Choose a Space" and   |
|   | disappeared when there |           | keeps All Spaces and Create a Space. Test added.                            |
|   | was no active Space    |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 2 | "Create a Space" did   | Important | **Fixed.** The page clears `?new=1` once the form is open. Test added.      |
|   | nothing on             |           |                                                                             |
|   | `/spaces?new=1` after  |           |                                                                             |
|   | Cancel                 |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 3 | The phone drawer       | Important | **Fixed.** `SpaceSwitcher` takes `onNavigate`; the sidebar passes its       |
|   | stayed open after a    |           | close. Test added.                                                          |
|   | switcher link          |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 4 | "Leave this Space"     | Nit       | **Fixed.** Hidden when there is one Space. Test added.                      |
|   | offered for the only   |           |                                                                             |
|   | Space                  |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 5 | Menu does not close on | Nit       | **Later.** Escape, selection and the trigger close it; an outside-click and |
|   | an outside click;      |           | full menu keyboard pattern is a follow-up.                                  |
|   | `menu` roles without   |           |                                                                             |
|   | arrow keys             |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 6 | `useOrgRole` stays     | Nit       | **Accepted.** The API still enforces; a shared role source is a separate    |
|   | unset when `/me`       |           | cleanup.                                                                    |
|   | fails; role fetched    |           |                                                                             |
|   | three times            |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 7 | Hard-coded colours in  | Nit       | **Accepted.** Matches the existing sidebar code, which has no tokens yet;   |
|   | the dark sidebar menu  |           | sidebar tokens are a separate change.                                       |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 8 | Scroll arrows enabled  | Nit       | **Later.** Cosmetic; to revisit when a real many-Spaces check is done.      |
|   | with nothing to        |           |                                                                             |
|   | scroll;                |           |                                                                             |
|   | `scrollIntoView` can   |           |                                                                             |
|   | move the page          |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
| 9 | Sidebar group          | Nit       | **Fixed** (renamed "Main"). `showSpaces` in Channels stays: it only gates   |
|   | "Workspace" next to    |           | the Space choice when adding a channel, by design (spec 8).                 |
|   | the Space switcher     |           |                                                                             |
+---+------------------------+-----------+-----------------------------------------------------------------------------+
