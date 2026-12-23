
## PR 1 (#542): api, `/code-review high`

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Without `R2_PUBLIC_URL` an upload saves the private storage address, so Slack and the preview cannot open it | Fixed: logo upload needs a public address (`publicStorageConfigured`), otherwise 503 "not set up" |
| 2 | Picture route blamed the customer when the saved logo could not be read | Fixed: 502 "We could not read your saved logo. Try again." |
| 3 | Whole upload read into memory before the 1 MB check | Fixed: `bodyLimit` on the logo route |
| 4 | File type trusted from the client | Fixed: first bytes must match PNG or JPG |
| 5 | Orphaned stored file if saving the address fails, or when `PATCH logoUrl` changes it | Fixed: new file deleted on failure; `dropReplacedLogo` after PATCH |
| 6 | Stale comments and dead code in the new route test | Fixed: removed |

Verified each in code before fixing. Tests added for 1 to 5.
