import { hostname } from 'node:os';

export interface SmokePingJob {
  sentAt: string;
}
export interface SmokePingResult {
  processedBy: string;
  processedAt: string;
  sentAt: string;
}

/** Deployment smoke test: answers a ping. No database, no network, no side effects. */
export async function processSmokePing(job: SmokePingJob): Promise<SmokePingResult> {
  return { processedBy: hostname(), processedAt: new Date().toISOString(), sentAt: job.sentAt };
}
