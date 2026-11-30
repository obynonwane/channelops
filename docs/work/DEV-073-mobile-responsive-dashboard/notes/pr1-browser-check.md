# PR 1 browser check

Run in Chrome against a local dev web and api (hosted test database), signed in as a test user with a new empty org.
Chrome cannot narrow a window below about 750px, so 375px and 390px were checked by loading `/dashboard` in
same-origin iframes of those widths (the page's own viewport is the iframe's).

| Check | Result |
|---|---|
| Empty state at 390px and 375px | "Nothing needs you right now." No sideways scroll (scrollWidth equals clientWidth: 367 and 353, which are the iframe widths less the scrollbar). |
| With items at 390px and 375px | Four approvals oldest first, then the urgent conversation, then "See 1 more". Titles truncate with an ellipsis. No sideways scroll. |
| Desktop at 1400px | "Needs you" is `display: none`; layout as before; no sideways scroll. |
| Light and dark | The app has no dark theme for these pages (only light tokens), so only light was checked. |
| Quick actions at 353px | With two columns the card titles broke mid-word; changed to one column below 640px. |

Limits: the items in the "with items" run came from a patched `fetch` in the iframe, because creating a real
pending approval needs a connected channel and the Pro plan. Not checked on a physical phone (step 9 of the plan).
A draft announcement titled "Holiday hours update" was created in the test database while trying; there is no delete route.
