
## PR 1 (#542): api, `/code-review high`

+---+--------------------------------------------------------------+---------------------------------------------------+
| # | Finding                                                      | Disposition                                       |
+===+==============================================================+===================================================+
| 1 | Without `R2_PUBLIC_URL` an upload saves the private storage  | Fixed: logo upload needs a public address         |
|   | address, so Slack and the preview cannot open it             | (`publicStorageConfigured`), otherwise 503 "not   |
|   |                                                              | set up"                                           |
+---+--------------------------------------------------------------+---------------------------------------------------+
| 2 | Picture route blamed the customer when the saved logo could  | Fixed: 502 "We could not read your saved logo.    |
|   | not be read                                                  | Try again."                                       |
+---+--------------------------------------------------------------+---------------------------------------------------+
| 3 | Whole upload read into memory before the 1 MB check          | Fixed: `bodyLimit` on the logo route              |
+---+--------------------------------------------------------------+---------------------------------------------------+
| 4 | File type trusted from the client                            | Fixed: first bytes must match PNG or JPG          |
+---+--------------------------------------------------------------+---------------------------------------------------+
| 5 | Orphaned stored file if saving the address fails, or when    | Fixed: new file deleted on failure;               |
|   | `PATCH logoUrl` changes it                                   | `dropReplacedLogo` after PATCH                    |
+---+--------------------------------------------------------------+---------------------------------------------------+
| 6 | Stale comments and dead code in the new route test           | Fixed: removed                                    |
+---+--------------------------------------------------------------+---------------------------------------------------+

Verified each in code before fixing. Tests added for 1 to 5.

## PR 2 (#543): web and PRD, `/code-review high`

+---+-------------------------------------------------------------+----------------------------------------------------+
| # | Finding                                                     | Disposition                                        |
+===+=============================================================+====================================================+
| 1 | Saving the Telegram bot name said "Saved" when Telegram was | Fixed: 409 "Connect Telegram first, then set the   |
|   | not connected                                               | bot name."                                         |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 2 | Logo and picture calls skipped the sign-in redirect and     | Fixed: they use the client's failure handling      |
|   | error handling of the API client                            |                                                    |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 3 | Name and About sent in parallel could leave Telegram half   | Fixed: sent one after the other, stopping at the   |
|   | changed                                                     | first refusal                                      |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 4 | One message for every Telegram failure, blaming the name    | Fixed: wording now covers the bot and its          |
|   |                                                             | connection                                         |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 5 | A failed load of the bot details wrongly told an own-bot    | Fixed: the picture note waits until the details    |
|   | customer they need their own bot                            | have loaded                                        |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 6 | JPG detected from the address                               | Accepted: addresses we store always end in         |
|   |                                                             | lowercase `.jpg` with no query string              |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 7 | Picture button shown to people who cannot edit branding     | Fixed: hidden without edit rights                  |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 8 | Broken saved logo shown with no explanation                 | Fixed: "We could not load your saved logo. Upload  |
|   |                                                             | it again."                                         |
+---+-------------------------------------------------------------+----------------------------------------------------+
| 9 | Hardcoded orange in the new link                            | Fixed: uses the accent variable (the moved Save    |
|   |                                                             | button keeps its existing colour)                  |
+---+-------------------------------------------------------------+----------------------------------------------------+

Verified each in code before acting. Tests added for 1, 3, 5, 7, 8.
