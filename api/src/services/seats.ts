import type { Db } from '../db/index.js';
import { countActiveUsers } from '../repositories/seats.js';

/** A seat is a person in the organisation with a login who is not deactivated. A pending invite is not a seat. */
export function countSeats(db: Db, orgId: string): Promise<number> {
  return countActiveUsers(db, orgId);
}
