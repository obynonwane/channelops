/**
 * The role-by-route matrix for the CSV import routes, which add partners and channels to a Space: each route is called by
 * a person who is not in the Space, a Viewer, a Drafter, an Operator and the Space Admin. The body is empty on purpose: an
 * allowed role gets past the Space check and is answered about the empty request (a 400), a refused one is turned away
 * first, and no partner or channel is created. The email contacts route is probed in role-route-matrix.test.ts. Requires
 * a live DATABASE_URL.
 */
import { roleMatrix } from './helpers/role-matrix.js';

roleMatrix({
  label: 'role-matrix-import',
  title: 'role and route matrix: imports',
  fill: (m) => {
    for (const tail of ['partners', 'email-channels', 'sms-channels', 'sms-contacts']) {
      m.add(`POST /import/:spaceId/${tail}`, 'operator', true, async () => ({
        method: 'POST',
        path: `/api/import/${m.spaceA}/${tail}`,
        body: {},
      }));
    }
  },
});
