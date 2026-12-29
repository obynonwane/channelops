# PR 3 browser check (reply on a phone)

Chrome against a local dev web and api, signed in to the hosted test database. 375px was checked in a same-origin iframe
(Chrome cannot narrow a window below about 750px). The conversations came from a patched `fetch` in the iframe; the reply
call was recorded by the patch, not sent.

+----------------+-----------------------------------------------------------------------------------------------------+
| Check          | Result                                                                                              |
+================+=====================================================================================================+
| Conversation   | Header wraps; priority and Resolve are 44px; partner message and replies at 85% width; no sideways  |
| detail at      | scroll.                                                                                             |
| 375px          |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Reply box      | Full-width textarea (16px text so iOS does not zoom) and a full-width 48px Send reply button,       |
|                | stacked. The reply box sticks to the bottom of the screen while the thread scrolls.                 |
+----------------+-----------------------------------------------------------------------------------------------------+
| Send a reply   | One `POST .../reply` with `{"message":"Sent it to your email just now."}`; the message appears in   |
|                | the thread.                                                                                         |
+----------------+-----------------------------------------------------------------------------------------------------+
| Enter key      | Sends only on a device with a precise pointer (mouse); on touch devices Enter makes a new line. The |
|                | "Press Enter to send" hint shows from 768px. This part was reasoned from the code, not tried on a   |
|                | touch device.                                                                                       |
+----------------+-----------------------------------------------------------------------------------------------------+
| Conversations  | Rows wrap onto two lines; Reply link is 44px tall; tabs and filters wrap; no sideways scroll.       |
| list at 375px  |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+

Desktop at 1400px, rechecked after the final edits: no sideways scroll, reply text 13px, Send reply button 39px (unchanged), the Enter hint shown, rows and header as before. Dark mode: these pages have no dark theme.

Not checked: the sticky reply box with a real on-screen keyboard open (iOS Safari and Chrome on Android handle this
differently); a physical phone is step 9 of the plan. 