declare module "node:fs" {
  /** Makes the fixture directory if it does not exist. */
  export function mkdirSync(
    path: string,
    options: { readonly recursive: true },
  ): string | undefined

  /** Copies the source tree into a disposable checkout. */
  export function cpSync(
    source: string,
    destination: string,
    options: { readonly recursive: true },
  ): void

  /** Changes timestamps to force git to refresh its stat cache. */
  export function utimesSync(path: string, atime: Date, mtime: Date): void
}
