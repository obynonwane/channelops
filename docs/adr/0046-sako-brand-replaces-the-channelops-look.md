# 0046. The Sako brand replaces the ChannelOps look

- Status: Accepted
- Date: 2027-01-02
- Issue: #936

## Context

The product is now called Sako (getsako.app). `CLAUDE.md` locks the ChannelOps look: burnt orange `#C84000`, warm
off-white, Inter for the interface and Fraunces for display headings. Those values are spread through about a hundred
files as literals, so a palette change that is not recorded would be undone by the next person who follows `CLAUDE.md`.
The owner has supplied a logo kit and approved a direction board (see `docs/work/DEV-194-sako-rebrand/notes/direction.md`).

## Decision

- The product's visible name is Sako. Internal names (repository, packages, `CHANNELOPS_*` variables, Docker images,
  database, cookies) stay ChannelOps until a separate decision renames them.
- The palette is Ink `#141A33`, Paper `#F7F6F3` (unchanged), Signal coral `#FF5A3C` and Coral deep `#C42E14` for text on
  paper. Error red stays a separate deep red. Coral is never a text colour on paper and never carries white text.
- Type is Sora Bold for headings and the wordmark and Inter for everything else. Fraunces is retired. Sora is
  self-hosted from npm (`@fontsource-variable/sora`), as ADR 0009 requires.
- Colours reach screens only through the CSS variables in `globals.css`; a literal colour in a component is a defect.
  App screens stay light only, except the dark sidebar.
- The delivery status language is part of the brand: an open ring means waiting, a filled dot means arrived or confirmed.

## Consequences

- One source for colour makes the next brand change a variable edit, not a hundred-file change.
- `CLAUDE.md`, `SAAS_PRD.md` section 46.5 and the landing page spec change with this decision.
- Customers and partners with saved links, emails and bookmarks meet the new name first; links keep working because they
  are built from settings.
- The name stored in the `app_name` system setting needs a data change (a migration), and the TOTP issuer text changes.
- Two brands exist in the internals (ChannelOps in code, Sako on screen) until a later rename.

## Alternatives considered

- Rename everything at once, including packages, images and variables: cleaner in the end, but it touches the running
  server's configuration and every deploy file, so it is a separate, riskier unit.
- Change only the logo and name and keep orange and Fraunces: cheaper, but the logo's coral and ink would clash with the
  old orange on every screen.
