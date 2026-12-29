# PR 4: reminder progress and the degraded-page sweep

Chrome against a local dev web and api (hosted test database), pages loaded in a 375px iframe.

## Sweep findings (plan step 7)

+--------------------------------+--------------------------------+----------------------------------------------------+
| Page                           | Before the fix                 | After                                              |
+================================+================================+====================================================+
| Every `/settings/*` page       | A 200px settings menu sat      | The menu is one 44px bar, "Settings: <page>", that |
| (Auto-pilot is                 | beside the content, leaving a  | opens the list; the content uses the full width.   |
| `/settings/agent-triggers`,    | column of about 100px:         | Agent triggers shows its heading and Add trigger   |
| Developer API is               | headings wrapped one word per  | button; API keys shows Create API key.             |
| `/settings/api-keys`, API      | line and the primary button    |                                                    |
| health is                      | was cut off. No page crashed.  |                                                    |
| `/settings/endpoint-monitors`) |                                |                                                    |
+--------------------------------+--------------------------------+----------------------------------------------------+
| `/channels`                    | Opened, heading shown, no      | unchanged                                          |
|                                | sideways scroll.               |                                                    |
+--------------------------------+--------------------------------+----------------------------------------------------+
| `/settings/endpoint-monitors`  | Opened, heading shown, no      | no sideways scroll                                 |
|                                | sideways scroll.               |                                                    |
+--------------------------------+--------------------------------+----------------------------------------------------+

No page showed an error screen, and none scrolled sideways at 375px once loaded.

## Reminder progress (plan step 7)

`reminders/[id]`: padding, header, the three summary tiles, the message and the target rows use the same classes as the
announcement page (PR 2). Opened in the browser with a stubbed reminder after `/code-review` flagged it: at 375px the title wraps,
the three tiles stay in one row, the message is readable (normal text colour), target rows wrap with the channel name on its own
line, no sideways scroll; at a 700px iframe (below the 768px breakpoint, so still the phone layout) the same page lays out
cleanly with no sideways scroll. At 768px and above the page keeps its previous padding and row layout by construction (`md:` classes);
not re-measured at 1400px. The Pause button is faint in light mode (existing slate colour, not changed).

## Not checked

- `/settings/webhooks` and `/settings/integrations` (the sweep was bounced to sign-in before reaching them).
- The reminder page and the new settings menu on a physical phone (plan step 9).
- Desktop width after the final edits: the settings menu and layout use `md:` classes that keep the 200px menu and the
  previous padding from 768px; not re-measured at 1400px.
- First loads in dev took 10 to 30 seconds per page (Next compiles on demand); the spinner at that moment is not a defect.
