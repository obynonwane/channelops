/**
 * A stand-in for a Drizzle query builder. Any method call returns the same builder, awaiting it yields `result`, and every
 * call is recorded so a test can assert what was asked for without a database.
 */
export type ChainCall = [method: string, args: unknown[]];
export type Chain = { [method: string]: (...args: unknown[]) => Chain } & PromiseLike<unknown>;

export function chain(result: unknown): { builder: Chain; calls: ChainCall[] } {
  const calls: ChainCall[] = [];
  const builder: Chain = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
            Promise.resolve(result).then(resolve, reject);
        }
        return (...args: unknown[]) => {
          calls.push([String(prop), args]);
          return builder;
        };
      },
    },
  ) as unknown as Chain;
  return { builder, calls };
}
