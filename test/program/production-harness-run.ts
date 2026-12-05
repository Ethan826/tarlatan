// The CLI's `main` run over a layout exactly as the entry runs it, and the
// session opened through it.
// Split from production-harness.ts; its full header is in
// production-harness-clients.ts.
import { Console, Effect } from "effect"
import { existsSync } from "node:fs"
import { main } from "../../src/facade/cli.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { type Layout, type CliRun } from "./production-harness-layout.ts"

/**
 * Options of one CLI run: another configuration file, and extra environment for
 * the fakes.
 */
export interface CliOptions {
  readonly config?: string
  readonly env?: Record<string, string>
}

/** Does nothing: the console methods the CLI never calls. */
const ignored = () => undefined

/**
 * A console that keeps `log` lines in `out` and `error` lines in `err`,
 * calling `onError` with each `error` line once it is kept (dogfood-19: a
 * test that waits on a line reaching stderr).
 */
export const capturing = (
  out: Array<string>,
  err: Array<string>,
  onError: (line: string) => void = ignored,
): Console.Console => ({
  assert: ignored,
  clear: ignored,
  count: ignored,
  countReset: ignored,
  debug: ignored,
  dir: ignored,
  dirxml: ignored,
  group: ignored,
  groupCollapsed: ignored,
  groupEnd: ignored,
  info: ignored,
  table: ignored,
  time: ignored,
  timeEnd: ignored,
  timeLog: ignored,
  trace: ignored,
  warn: ignored,
  log: (...args: ReadonlyArray<unknown>) =>
    out.push(args.map(String).join(" ")),
  error: (...args: ReadonlyArray<unknown>) => {
    const line = args.map(String).join(" ")
    err.push(line)
    onError(line)
  },
})

/**
 * Runs `main` with `--config` and `words`, tarlatan's environment holding the
 * fakes' PATH.
 */
export const cli = (
  layout: Layout,
  words: ReadonlyArray<string>,
  options: CliOptions = {},
) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const console = capturing(out, err)
    const environment = {
      PATH: `${layout.bin}:/usr/bin:/bin`,
      FAKE_RECORD: layout.record,
      ...options.env,
    }
    const argv = ["--config", options.config ?? layout.configPath, ...words]
    const status = yield* Effect.provideService(
      main(argv, environment),
      Console.Console,
      console,
    )
    return { status, out, err } satisfies CliRun
  })

/** Runs `words` and fails the test unless the command exits 0. */
export const succeeded = (
  layout: Layout,
  words: ReadonlyArray<string>,
  options: CliOptions = {},
) =>
  Effect.flatMap(cli(layout, words, options), (run) =>
    run.status === 0
      ? Effect.succeed(run)
      : Effect.fail(
          `${words.join(" ")} exited ${String(run.status)}: ` +
            run.err.join("\n"),
        ),
  )

/**
 * Creates the supervisor worktree and opens a session on the task; makes no
 * Codex home.
 */
export const openedSessionWithoutHome = (
  layout: Layout,
  options: CliOptions = {},
) =>
  Effect.gen(function* () {
    yield* succeeded(layout, ["worktree", "create"], options)
    yield* succeeded(
      layout,
      ["session", "open", "--tranche", "t-1", "--task", layout.taskFile],
      options,
    )
  })

/**
 * Gives the layout's state directory the reviewer's Codex home with a
 * stand-in login, as the owner's one-time login leaves it, unless a home
 * is already there; then {@link openedSessionWithoutHome}.
 */
export const openedSession = (layout: Layout, options: CliOptions = {}) =>
  Effect.andThen(
    Effect.sync(() => {
      if (!existsSync(codexHomePaths(layout.state).root))
        plantedCodexLogin(layout.state)
    }),
    openedSessionWithoutHome(layout, options),
  )

/** The error tag a failed run printed: the `_tag` of the JSON on stderr. */
export const failureTag = (run: CliRun): string => {
  const text = run.err.join("\n")
  const match = /"_tag": "([A-Za-z0-9]+)"/.exec(text)
  return match?.[1] ?? text
}
