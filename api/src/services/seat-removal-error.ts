/** A removal that cannot go ahead, with a plain reason. */
export class RemovalError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

export type RemovalAnswer = {
  kind: 'announcement' | 'reminder';
  id: string;
  action: 'reassign' | 'cancel';
  toUserId?: string | undefined;
};
