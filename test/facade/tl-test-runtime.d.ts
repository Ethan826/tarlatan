// The project has no Node or Bun type package; this declares the calls
// the `tl-test` tests (dogfood-10) use to run `tl-test` under Node: a
// blocking run with its own directory, environment and time bound, and
// Bun's `spawn` with stdout and stderr sent to open file descriptors, so a
// test can signal the `tl-test` it started while it runs.
declare module "node:child_process" {
  /**
   * Runs `command` with `args` (no shell) in `cwd` with exactly `env`,
   * blocks until it ends or `timeout` milliseconds pass (then it is sent
   * `killSignal`; SIGKILL, which no child can outlive, keeps the call
   * bounded), and returns its output decoded as UTF-8. A child that prints
   * more than `maxBuffer` bytes (1 MiB without it) is killed. `status` is
   * the exit code, or null when a signal ended the child.
   */
  export function spawnSync(
    command: string,
    args: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly encoding: "utf8"
      readonly timeout: number
      readonly killSignal?: "SIGKILL"
      readonly maxBuffer?: number
    },
  ): {
    readonly status: number | null
    readonly signal: string | null
    readonly stdout: string
    readonly stderr: string
  }
}

declare module "bun" {
  /**
   * Starts `cmd` (executable then arguments) in `cwd` with exactly `env`,
   * stdin from /dev/null and stdout and stderr written to the open file
   * descriptors given.
   */
  export function spawn(
    cmd: ReadonlyArray<string>,
    options: {
      readonly cwd: string
      readonly env: Readonly<Record<string, string>>
      readonly stdin: "ignore"
      readonly stdout: number
      readonly stderr: number
    },
  ): Subprocess
}
