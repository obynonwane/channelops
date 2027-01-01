import { correctionLog } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function createCorrection(
  db: Db,
  data: {
    orgId: string;
    announcementId: string;
    correctedSource: string;
    correctedTitle?: string | undefined;
    correctionType: 'edit' | 'follow_up' | 'both';
    correctedBy: string;
  },
) {
  const [row] = await db
    .insert(correctionLog)
    .values({ ...data, correctedTitle: data.correctedTitle ?? null, status: 'pending' })
    .returning({ id: correctionLog.id, status: correctionLog.status });
  return row;
}
