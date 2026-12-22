# Route map: which guard each Space route uses (DEV-142, second plan)

| Route | Before DEV-142 | After | Requirement |
|-------|----------------|-------|-------------|
| `PATCH /api/spaces/:id` name, description, openToJoin | manager | manager | 4 |
| `PATCH /api/spaces/:id` approvalMode | manager | manager | 4 |
| `PATCH /api/spaces/:id` status (archive) | Org Admin | Org Admin | 5 |
| `PATCH /api/spaces/:id/email-sender` | manager | manager | 4 |
| `GET /api/spaces/:id/member-candidates` | manager | runner (Operator and above) | 3 |
| `POST /api/spaces/:id/members` | manager | runner; Space Admin role needs manager | 3 |
| `PATCH /api/spaces/:id/members/:userId` (role) | manager | manager | 4 |
| `DELETE /api/spaces/:id/members/:userId` | manager | manager | 4 |
| `PATCH /api/spaces/:id/approval-settings` | manager | manager | 4 |
| join requests list, approve, decline | manager | runner; Space Admin role needs manager | 3 |
| `POST /api/channels/:channelId/assign`, `GET /api/channels/unplaced` | manager / `space_admin` | runner; no taking a channel from a team the caller does not run | 3 |
| `connectors/telegram.ts` invite with a Space | manager | runner | 3 |
| `POST /api/announcements/:id/approve`, `/reject` (no named approvers) | Space Admin and above | Operator and above; never the author | 1 |
| `POST /api/announcements/:id/submit` with `forApproval` | not available | Operator, when approval is off | 2 |
| Delete a Space | no route | no route (PRD: archived, never deleted) | 5 |
