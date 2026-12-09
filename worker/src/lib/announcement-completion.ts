/** Only a live send that is not a manual retry of one channel announces that the whole send finished. */
export function completesAnnouncement(job: { env: string; manual?: boolean | undefined }): boolean {
  return job.env === 'live' && !job.manual;
}
