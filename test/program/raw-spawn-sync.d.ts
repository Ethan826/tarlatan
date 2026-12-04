// The project has no Node type package; this declares the one call the
// dirty-worktree test (dogfood-18a, review mx8dflux-faovhs F2) runs its
// own `git diff` with: Node's `spawnSync` given no `encoding`, so stdout
// comes back as the raw bytes git wrote, never decoded.
declare module "node:child_process" {
  /**
   * Runs `command` with `args` (no shell) in `cwd` with exactly `env`,
   * blocks until it ends or `timeout` milliseconds pass, and returns its
   * stdout and stderr as raw bytes, undecoded. `status` is the exit code,
   * or null when a signal ended the child; `error` is set when the child
   * could not be started.
   */
  export function spawnSync(
    command: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly timeout: number
    },
  ): {
    readonly status: number | null
    readonly stdout: Uint8Array
    readonly stderr: Uint8Array
    readonly error?: Error
  }
}
