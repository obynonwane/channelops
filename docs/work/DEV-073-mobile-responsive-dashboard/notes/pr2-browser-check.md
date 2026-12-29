# PR 2 browser check (approve and send back on a phone)

Chrome against a local dev web and api, signed in to the hosted test database. 375px and 390px were checked in
same-origin iframes (Chrome cannot narrow a window below about 750px). The announcement and delivery data came from a
patched `fetch` inside the iframe, because a real pending approval needs a connected channel and the Pro plan; the
approve and reject calls were recorded by the patch, not sent.

+----------------+-----------------------------------------------------------------------------------------------------+
| Check          | Result                                                                                              |
+================+=====================================================================================================+
| Pending        | The "Waiting for your approval" panel shows the message, an optional note box, and two full-width   |
| announcement   | 48px buttons. The header buttons are hidden below 768px. No sideways scroll (scrollWidth equals     |
| at 390px and   | clientWidth).                                                                                       |
| 375px          |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Buttons on     | At an 800px-high viewport both buttons end at about 776px. On a shorter phone (for example 667px)   |
| screen without | they are below the first screen.                                                                    |
| scrolling      |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Approve, one   | One `POST .../approve` with no body; the page then shows the scheduled state.                       |
| tap            |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Send back with | One `POST .../reject` with body `{"note":"Please fix the date"}`; status shows Draft. Without a     |
| a note, one    | note the call has no body (unit tests).                                                             |
| tap            |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Sent           | Rows wrap: channel name on its own line, then platform, time, status, error. Nothing overflows.     |
| announcement,  |                                                                                                     |
| delivery log   |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Announcements  | Title and Status columns only below 640px (Delivery and Created hidden); the discovery banner and   |
| list at 375px  | the page header wrap. No sideways scroll.                                                           |
+----------------+-----------------------------------------------------------------------------------------------------+
| Light mode     | The message text on the detail page used a pale grey meant for a dark background and was nearly     |
|                | unreadable in light mode; changed to the normal text colour. "Send back" red darkened for contrast  |
|                | on the cream panel.                                                                                 |
+----------------+-----------------------------------------------------------------------------------------------------+
| Desktop        | Header buttons and the original banner are shown from 768px; not re-checked at 1400px after the     |
|                | last edits.                                                                                         |
+----------------+-----------------------------------------------------------------------------------------------------+

Not fixed, noticed: the green "Your announcement was sent" banner and the yellow "Send correction" button also use
colours chosen for a dark background and are faint in light mode.
Not checked on a physical phone (step 9 of the plan).
