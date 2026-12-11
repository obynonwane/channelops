/** A billing request that cannot go ahead, with a reason a customer can read. */
export class BillingError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 502 = 409,
    readonly payInstead = false,
  ) {
    super(message);
  }
}
