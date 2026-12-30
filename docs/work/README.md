# Units of work

One folder per piece of multi-PR product work, named `DEV-NNN-<slug>` after its backlog issue, holding
`intent.md`, `spec.md`, `plan.md`, `review.md` and `notes/`. The procedure and templates are in
`.claude/skills/ai-sdlc/` (ADR 0015). A change that fits one PR does not get a folder.

A table with a long row is a grid table here: a long cell continues on the next lines under its own column, so the
file reads as raw text. To add one, write it as a pipe table and run `python3 tools/docs/grid-tables.py <file>`
(`--all` converts short tables too, so the columns line up). No grid table is wider than 120 characters: a long command
breaks at its spaces, and a word with no spaces breaks after a `,`, `.`, `/`, `=` or `]` where it can. `--rewrap`
re-renders a grid table that is already wider than that, and `--check` fails when one is. To change a table, edit the
cells and keep the borders aligned. `SAAS_PRD.md` and `docs/adr/` stay pipe tables.

Units:

- [DEV-073 Mobile-responsive dashboard](DEV-073-mobile-responsive-dashboard/): approve, view and reply on a phone (#117)
- [DEV-074 Enforce design principles](DEV-074-enforce-design-principles/): lint, cycles, ceilings, formatting (#119)
- [DEV-094 First-time experience](DEV-094-first-time-experience/): sign-up to a sent message without learning Spaces, Partners or Segments (#370)
- [DEV-096 Slack workspaces](DEV-096-slack-workspaces/): one Slack workspace is one connection, and the bot joins only the channels you pick (#376)
- [DEV-099 Shared channels](DEV-099-shared-channels/): Slack Connect channels and chats that two customers share (#383)
- [DEV-105 Welcome tour](DEV-105-welcome-tour/): a first sign-in welcome and guided tour, replayable from Help (#393)
- [DEV-114 Audiences](DEV-114-audiences/): name groups of channels, send to some or all, remind only those who got it (#411)
- [DEV-129 Space scoping](DEV-129-space-scoping/): replies, analytics, audiences, templates, webhooks, endpoint monitors and the email sender per Space (#445)
