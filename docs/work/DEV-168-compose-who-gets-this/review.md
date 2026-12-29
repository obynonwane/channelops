# Review: DEV-168

## PR #718 (`/code-review high`)

+---+--------------------------------------------------------+---------------------------------------------------------+
| # | Finding                                                | Disposition                                             |
+===+========================================================+=========================================================+
| 1 | Summary read "Sending to everyone" beside "Connect a   | Fixed: the summary is hidden when there are no live     |
|   | channel first" when the Space has no live channel      | channels                                                |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 2 | `SendThrough` drew its own divider and margin, so the  | Fixed: `divided` prop, used only by the card            |
|   | reminder form got a stray rule                         |                                                         |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 3 | Blank line between JSX attributes on the Format button | Fixed                                                   |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 4 | Reason not tied to the button for screen readers;      | Fixed: `aria-describedby` on the button,                |
|   | summary not announced                                  | `aria-live="polite"` on the summary                     |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 5 | Disabled-reason logic and `rows={10}` untested         | Fixed for the reason (pure `formatBlockReason` with     |
|   |                                                        | tests); `rows={10}` accepted, checked in the browser    |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 6 | Audiences mode has no separate one-line summary (spec  | Accepted: the summary beside the button carries it;     |
|   | 5)                                                     | logged in the plan's Deviations log                     |
+---+--------------------------------------------------------+---------------------------------------------------------+
| 7 | Hardcoded `#94A3B8` and `#fff`                         | Fixed: CSS variables                                    |
+---+--------------------------------------------------------+---------------------------------------------------------+

Owner feedback during review: the reminder form still looked clumsy and needed clearer delineation. Fixed with section cards and the shared card.
