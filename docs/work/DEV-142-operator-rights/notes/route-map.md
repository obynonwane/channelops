# Route map: which guard each Space route uses (DEV-142)

| Route | Today | After | Requirement |
|-------|-------|-------|-------------|
| `PATCH /api/spaces/:id` name, description, openToJoin | manager | runner | 2 |
| `PATCH /api/spaces/:id` approvalMode | manager | manager only (refused for an Operator) | 5 |
| `PATCH /api/spaces/:id` status (archive) | Org Admin | Org Admin (unchanged) | 5 |
| `PATCH /api/spaces/:id/email-sender` | manager | runner | 2 |
| `GET /api/spaces/:id/member-candidates` | manager | runner | 3 |
| `POST /api/spaces/:id/members` | manager | runner; Space Admin role needs manager | 3 |
| `PATCH /api/spaces/:id/members/:userId` | manager | manager only | 5 |
| `DELETE /api/spaces/:id/members/:userId` | manager | manager only | 5 |
| `PATCH /api/spaces/:id/approval-settings` | manager | manager only | 5 |
| `GET /api/spaces/:id/join-requests`, `/join-requests` (all) | manager / Space Admin Spaces | runner | 4 |
| `POST /api/spaces/:id/join-requests/:requestId/approve`, `/decline` | manager | runner; Space Admin role needs manager | 4 |
| `POST /api/channels/:channelId/assign`, `GET /api/channels/unplaced` | manager / `space_admin` | runner | 2 |
| `connectors/telegram.ts` (place a connected chat), `connectors/home-space.ts` | manager | runner | 2 |
| Announcement approve and reject (`canApproveInSpace`) | Space Admin and above | unchanged | 5 |
| Monitoring settings | not gated by Space role (no `canManageSpace` use) | unchanged | 2 (nothing to change) |
