import { callInternalJob, hasNumbers } from '../lib/internal-job.js';

export type AllowanceResetResult = { reset: number; created: number; errors: number };

export async function processAllowanceReset(): Promise<AllowanceResetResult> {
  const body = await callInternalJob('/internal/credits/reset', 'allowance reset');
  if (!hasNumbers(body, ['reset', 'created', 'errors'])) {
    throw new Error('The allowance reset answered with something unexpected');
  }
  return body as AllowanceResetResult;
}
