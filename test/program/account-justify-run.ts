// How `tl account`'s justification tests run Program's account
// (dogfood-40b2): a log of the case's events, the made-up repository, and
// a made-up state directory whose lstats and reads are kept; with `--to`,
// through a made-up git that also answers `rev-parse` from a table.
import { Effect, Option } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { account } from "../../src/program/account.ts"
import type { AccountGit } from "../../src/program/account-git.ts"
import { logOf } from "../features/account-fixtures.ts"
import { bytesOf, fakeGit, type Tree } from "./account-fake-git.ts"
import {
  type FakeDirectory,
  fakeStateFiles,
  stateDir,
} from "./account-state-files.ts"

/** A made-up repository: each tree id and its tree. */
export type Trees = Readonly<Record<string, Tree>>

/**
 * What a run may change: git (the made-up git over the trees when not
 * given), the landing `to`, and why listing the state directory fails.
 */
export interface RunOptions {
  readonly git?: AccountGit
  readonly to?: string
  readonly listingFails?: string
}

/**
 * The account of `events` over `trees`, its state directory `entries`,
 * as `options` say; and the paths the account judged and read there.
 */
export const justifiedOver = (
  events: ReadonlyArray<ProjectEvent>,
  trees: Trees,
  entries: FakeDirectory,
  options: RunOptions = {},
) =>
  Effect.gen(function* () {
    const state = fakeStateFiles(entries, options.listingFails)
    const git = options.git ?? fakeGit(trees).git
    const built = yield* account(
      {
        capabilities: {
          log: { readFrom: () => Effect.succeed(logOf(events)) },
          prepareGit: Effect.succeed(() => git),
          stateFiles: state.files,
        },
        settings: { logPath: `${stateDir}/log.sqlite`, stateDir },
      },
      Option.none(),
      Option.fromNullishOr(options.to),
    )
    return { built, judged: state.judged, reads: state.reads }
  })

/**
 * The made-up git over `trees`, answering `rev-parse --verify --quiet
 * <spec>` with `revisions[spec]` and exit 0, or exit 1 when the table has
 * no such spec; every command it ran is kept, when it runs, never when
 * its effect is only built.
 */
export const landingGit = (
  trees: Trees,
  revisions: Readonly<Record<string, string>>,
) => {
  const made = fakeGit(trees)
  const calls: Array<ReadonlyArray<string>> = []
  const git: AccountGit = {
    run: (args) =>
      Effect.suspend(() => {
        calls.push(args)
        if (args[0] !== "rev-parse") return made.git.run(args)
        const named = revisions[String(args[3])]
        return Effect.succeed({
          exitCode: named === undefined ? 1 : 0,
          stdout: bytesOf(named === undefined ? "" : `${named}\n`),
          stderr: "",
        })
      }),
  }
  return { git, calls }
}
