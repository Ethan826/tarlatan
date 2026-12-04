// The Node calls Runtime uses to create and inspect git's private HOME
// (batch review B02) and to resolve a configured path (B05), beside
// node-child-process.d.ts, which declares the rest. The project has no
// Node type package.
declare module "node:fs" {
  /**
   * Creates one directory at `path` with permission bits `mode`, less the
   * process umask. The parent must exist; an existing entry at `path`
   * throws EEXIST.
   */
  export function mkdirSync(path: string, mode: number): void
  /**
   * Sets the permission bits of `path` to `mode`, following a symbolic link.
   * Throws on failure.
   */
  export function chmodSync(path: string, mode: number): void
  /**
   * The names in the directory at `path`, without `.` and `..`. Throws when it
   * cannot be read.
   */
  export function readdirSync(path: string): Array<string>
}

declare module "node:os" {
  /** The user the process runs as; `uid` is its numeric user id. */
  export function userInfo(): { readonly uid: number }
  /**
   * The platform's constants; `signals` maps each signal's name, such as
   * SIGXCPU, to its number on this platform, which `tl-test` names an exit
   * status above 128 by (dogfood-10, review finding F5 of correction 2).
   */
  export const constants: { readonly signals: Readonly<Record<string, number>> }
}

declare module "node:path" {
  /** The last segment of `path`: everything after its last `/`. */
  export function basename(path: string): string
  /**
   * `path` as an absolute path, a relative one taken from the process's
   * working directory. Only `resolve(".")` is used: tarlatan's working
   * directory, from which a relative `PATH` entry is resolved when Node is
   * looked for (dogfood-11 ruling 4; correction 3, finding F3).
   */
  export function resolve(path: string): string
}

declare module "node:fs" {
  /**
   * Checks that the process may use `path` as `mode` says (access(2)),
   * following links; throws when it may not or nothing is there. For
   * preflight's test that a configured program is executable (dogfood-11
   * ruling 7).
   */
  export function accessSync(path: string, mode: number): void
}

/**
 * `import.meta` in a Runtime module: its `dirname` locates the running
 * tarlatan's own files, `tl-test`'s script among them (dogfood-11 ruling
 * 4).
 */
interface ImportMeta {
  /** The directory of the current module's file. */
  readonly dirname: string
}

declare module "node:fs" {
  /**
   * Makes `newPath` a second name for the file at `existingPath` (link(2));
   * throws EEXIST when `newPath` exists.
   */
  export function linkSync(existingPath: string, newPath: string): void
  /** Removes the name `path` (unlink(2)). Throws on failure. */
  export function unlinkSync(path: string): void
}
