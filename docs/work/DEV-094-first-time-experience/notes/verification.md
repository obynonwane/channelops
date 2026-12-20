# Verification notes

Browser checks (light mode only; the app screens have no dark theme), on a local stack with a throwaway database:

- PR 1: a fresh sign-up shows no Space picker, no Spaces item, no Partners or Segments. Channels and Partners pages have equal 116 px margins at 1040 px (window 1512 px). After a channel was added, Partners and Segments appeared; after a second space was added, the picker and the Spaces item appeared; the Settings Spaces card shows the new line.
- PR 2: with the working space "Second" (no channel) the compose page showed the notice naming it and a disabled format button; in "Default" there was no notice.
- PR 3: a channel in no space showed the notice with the working space preselected; "Add to space" moved it and the notice cleared; the Slack and Discord install links carry the working space.

Not verified:

- A full sign-up to sent test message in under three minutes with a real platform: no real Slack, Discord or Telegram bot was used. The owner should run one real connect after the release.
- The owner's screen width (about 2,576 px): margins were measured equal at 1512 px.
- The compose page's 1440 px cap was not opened at a wide window.
