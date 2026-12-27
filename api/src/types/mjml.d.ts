declare module 'mjml' {
  export type MjmlError = { line?: number; message: string; tagName?: string };
  export type MjmlOptions = { validationLevel?: 'strict' | 'soft' | 'skip'; minify?: boolean; keepComments?: boolean };
  export default function mjml2html(
    input: string,
    options?: MjmlOptions,
  ): Promise<{ html: string; errors: MjmlError[] }> | { html: string; errors: MjmlError[] };
}
