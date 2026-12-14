// The state `tl account` runs on through the CLI (dogfood-40b1): a real
// repository with real trees, a state directory holding git's private HOME
// and a project log of the sessions a test writes, and a configuration
// naming it; `main` run over it with its output kept.
import { Console, Effect } from "effect"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { LogPosition } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId } from "../../src/domain/session.ts"
import { main } from "../../src/facade/cli.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import {
  attempt,
  closed,
  emptyDigest,
  kept,
  openedIn,
} from "../features/account-fixtures.ts"
import { plain, treeOf } from "../program/account-git-fixtures.ts"
import { capturing } from "../program/production-harness-run.ts"
import { git, makeRepo } from "../runtime/git-repo.ts"
import { configIn } from "./status-read-only-fixtures.ts"

/** Owner read, write and search, and nothing for anyone else. */
const privateMode = 0o700

/** How long the log here waits for a lock, in milliseconds. */
const busyMillis = 50

/** Where a test's state lives, and the trees its sessions use. */
export interface AccountState {
  readonly dir: string
  readonly repo: string
  readonly stateDir: string
  readonly config: string
  readonly base: Revision
  readonly open: Revision
  readonly implemented: Revision
}

/** Session `name`'s id. */
export const sessionNamed = (name: string) => SessionId.make(`s-${name}`)

/**
 * Session `name` opened on the base, its open tree kept, and an
 * implementer from the open tree to the implemented one; closed unless
 * `open`.
 */
export const sessionEvents = (
  state: AccountState,
  name: string,
  open = false,
): ReadonlyArray<ProjectEvent> => [
  openedIn(`${state.repo}/.git`, state.base, sessionNamed(name)),
  kept(new KeptAtOpen(), state.open, emptyDigest, sessionNamed(name)),
  ...(open ? [] : [closed(sessionNamed(name))]),
]

/** The account session's events: open, kept at open, an implementer. */
export const implementedEvents = (state: AccountState) => [
  openedIn(`${state.repo}/.git`, state.base),
  kept(new KeptAtOpen(), state.open, emptyDigest),
  ...attempt(1, Roles.Implementer, state.open, state.implemented),
]

/** Appends `events` to the state's log at `from`, creating the log. */
export const logged = (
  state: AccountState,
  events: ReadonlyArray<ProjectEvent>,
  from = 0,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const log = yield* openProjectLog(
        `${state.stateDir}/log.sqlite`,
        busyMillis,
      )
      yield* log.append(LogPosition.make(from), events)
    }),
  )

/** A repository with two trees, a state directory and a configuration. */
const stateIn = (dir: string) =>
  Effect.gen(function* () {
    yield* makeRepo(dir, "repo")
    const repo = `${dir}/repo`
    const stateDir = `${dir}/state`
    mkdirSync(stateDir, privateMode)
    mkdirSync(`${stateDir}/git-home`, privateMode)
    const base = Revision.make(yield* git(repo, "rev-parse", "HEAD"))
    const open = yield* treeOf(repo, { "wip.txt": plain("w") })
    const implemented = yield* treeOf(repo, {
      "wip.txt": plain("w"),
      "a.txt": plain("a"),
    })
    return {
      dir,
      repo,
      stateDir,
      config: configIn(dir, stateDir),
      base,
      open: Revision.make(open),
      implemented: Revision.make(implemented),
    } satisfies AccountState
  })

/** Runs `use` on a fresh state, and removes it afterwards. */
export const withAccountState = <A, E>(
  use: (state: AccountState) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-account-`)),
    (dir) => Effect.flatMap(stateIn(dir), use),
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** `tl account` with `words` over the state, its output and exit kept. */
export const accountCli = (
  state: AccountState,
  ...words: ReadonlyArray<string>
) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", state.config, "account", ...words], {}),
      Console.Console,
      capturing(out, err),
    )
    return { status, out: out.join("\n"), err: err.join("\n") }
  })
