// The Node OS call Runtime uses to locate the release probe's temporary
// git HOME (issue 9).
declare module "node:os" {
  /** Returns the operating system's temporary directory path. */
  export function tmpdir(): string
}
