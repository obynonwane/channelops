/**
 * The role-by-route matrix for the CSV import routes, which add partners and channels to a Space: each route is called by
 * a person who is not in the Space, a Viewer, a Drafter, an Operator and the Space Admin. An allowed role reaches the
 * route and is answered about the missing file (a 400), a refused one is turned away first. Requires a live DATABASE_URL.
 */
import { roleMatrix } from './helpers/role-matrix.js';

roleMatrix({
  label: 'role-matrix-import',
  title: 'role and route matrix: imports',
  fill: (m) => {
    for (const tail of ['partners', 'email-channels', 'sms-channels', 'email-contacts', 'sms-contacts']) {
      m.add(`POST /import/:spaceId/${tail}`, 'operator', true, async () => ({
        method: 'POST',
        path: `/api/import/${m.spaceA}/${tail}`,
        body: {},
      }));
    }
  },
});
