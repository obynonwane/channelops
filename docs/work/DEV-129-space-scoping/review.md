# Review: DEV-129 Space scoping

Each pull request was reviewed with `/code-review high`; the findings table and a disposition for each are in that PR's comment.

## PR 1 (#447) replies and PR 2 (#450) analytics
See the comments on #447 and #450.

## PR 3 (#616) audiences
Findings fixed in the PR: an existing channel is not moved by an add; audience changes need access to the Space; the channels list shows visible Spaces' audiences; extra placement needs an audience. Nits tracked in #617.

## PR 4 (#618) templates
Fixed: a text edit keeps a template's Space; making a personal template visible cannot publish it to every Space; editing needs the right to draft in its Space. The share checkbox shown to every role is tracked in #619.

## PR 5 (#620) webhooks
+---+----------------------------------------------------------------+---------------------------------------------+
| # | Finding                                                        | Disposition                                 |
+===+================================================================+=============================================+
| 1 | A channel in no Space sends no `channel.disconnected`          | Accepted: it belongs to no Space's webhooks |
+---+----------------------------------------------------------------+---------------------------------------------+
| 2 | Webhooks page: late answer from the old Space                  | Fixed                                       |
+---+----------------------------------------------------------------+---------------------------------------------+
| 3 | Migration deleted webhooks of an org with only archived Spaces | Fixed                                       |
+---+----------------------------------------------------------------+---------------------------------------------+
| 4 | DOWN folded webhooks that differ in name or secret             | Fixed                                       |
+---+----------------------------------------------------------------+---------------------------------------------+
| 5 | List cap of 200, buttons shown to every role                   | Later: #621                                 |
+---+----------------------------------------------------------------+---------------------------------------------+
| 6 | Dispatch filters Space in JavaScript                           | Accepted: small per-org counts, unit-tested |
+---+----------------------------------------------------------------+---------------------------------------------+

## PR 6 (#622) endpoint monitors
+---+-------------------------------------------------------------+---------------------------------------------+
| # | Finding                                                     | Disposition                                 |
+===+=============================================================+=============================================+
| 1 | Retry button without a Space guard                          | Fixed                                       |
+---+-------------------------------------------------------------+---------------------------------------------+
| 2 | Non-admins get 403 on the list                              | Accepted: clarification 5                   |
+---+-------------------------------------------------------------+---------------------------------------------+
| 3 | Alert channels of another Space kept by the migration       | Fixed and tested                            |
+---+-------------------------------------------------------------+---------------------------------------------+
| 4 | Destination shapes beyond `partnerId`/`channelId` unchecked | Accepted: the worker reads only those today |
+---+-------------------------------------------------------------+---------------------------------------------+
| 5 | Stale list with no active Space; duplicated message mapping | Fixed                                       |
+---+-------------------------------------------------------------+---------------------------------------------+

## PR 7 (email sender and the record)
See the comment on the pull request.
