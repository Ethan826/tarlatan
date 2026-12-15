// `tl account`'s git commands stop where the account stops (review
// mxml0ey0-tof2hb F2 and F3; new behavior). After the first read that
// stops it, a missing tree, a failed read, an undecodable read or a
// changed gitlink, no further git command runs, the base-to-final read
// among them. git's HOME is judged only when a link needs git: a walk that
// stops before any link prints without it, and an unusable HOME is a failed
// read of the first link, an incomplete account rather than a failure.
// Counterexamples: every link read and discarded afterwards; the whole
// account failed with `GitHomeRefused` and no rows.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { Unsupported } from "../../src/domain/account.ts"
import { GitHomeRefused } from "../../src/domain/git-home.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { account, type AccountCapabilities } from "../../src/program/account.ts"
import { accountArgs } from "../../src/program/account-git.ts"
import { base, closed, logOf, opened } from "../features/account-fixtures.ts"
import {
  blob,
  bytesOf,
  type Faults,
  fakeGit,
  file,
  type Tree,
} from "./account-fake-git.ts"
import { constructedFiles } from "./account-copy-fixtures.ts"
import { fakeStateFiles, stateDir } from "./account-state-files.ts"
import {
  at,
  constructed,
  repository,
  rowsOf,
  stopOf,
  trees,
} from "./account-trees.ts"

/** The implementer's link, as the fake git names it. */
const implementerLink = `${trees.open}..${trees.implemented}`

/** The account of `events`, with git prepared as `prepareGit` says. */
const accountWith = (
  events: ReadonlyArray<ProjectEvent>,
  prepareGit: AccountCapabilities<never>["prepareGit"],
) =>
  account(
    {
      capabilities: {
        log: { readFrom: () => Effect.succeed(logOf(events)) },
        prepareGit,
        stateFiles: fakeStateFiles(constructedFiles).files,
      },
      settings: { logPath: "/state/log.sqlite", stateDir },
    },
    Option.none(),
  )

/** The constructed session's account over `made` with `faults`, its calls. */
const callsOf = (madeUp: Readonly<Record<string, Tree>>, faults: Faults = {}) =>
  Effect.gen(function* () {
    const made = fakeGit(madeUp, faults)
    const built = yield* accountWith(
      constructed,
      Effect.succeed(() => made.git),
    )
    return { built, calls: made.calls }
  })

/** A failed read and an undecodable read of the implementer's link. */
const readFaults: ReadonlyArray<Faults> = [
  { exits: [implementerLink] },
  { outputs: { [implementerLink]: bytesOf("not a diff") } },
]

/** The commands of the links before the implementer's: base to open. */
const openLink = [
  accountArgs.present(base),
  accountArgs.present(trees.open),
  accountArgs.changes(base, trees.open),
]

/** git's HOME refused. */
const refused = new GitHomeRefused({
  path: "/state/git-home",
  reasons: ["absent"],
})

/** A judgment of git's HOME that refuses it, noted in `judged`. */
const judging = (judged: Array<string>) => () => {
  judged.push("home")
  return Effect.fail(refused)
}

/** A stop's detail. */
const detailOf = (stop: Unsupported) => stop.detail

/** Whether a made-up tree is not the implementer's. */
const notImplemented = ([id]: readonly [string, Tree]) =>
  id !== trees.implemented

/** The made-up repository without the implementer's tree. */
const withoutImplemented = Object.fromEntries(
  Object.entries(repository).filter(notImplemented),
)

describe("tl account's git commands", () => {
  it.effect("runs none after a failed or undecodable read", () =>
    Effect.gen(function* () {
      for (const faults of readFaults) {
        const { built, calls } = yield* callsOf(repository, faults)
        expect(calls).toEqual([
          ...openLink,
          accountArgs.present(trees.open),
          accountArgs.present(trees.implemented),
          accountArgs.changes(trees.open, trees.implemented),
        ])
        expect(built.selfCheck).toBe(SelfCheckResults.NotRun)
      }
    }),
  )

  it.effect("runs none after a missing tree", () =>
    Effect.gen(function* () {
      const { built, calls } = yield* callsOf(withoutImplemented)
      expect(calls).toEqual([
        ...openLink,
        accountArgs.present(trees.open),
        accountArgs.present(trees.implemented),
      ])
      expect(stopOf(built)).toEqual([UnsupportedReasons.TreeMissing, at(6, 1)])
    }),
  )

  it.effect("runs none after a changed gitlink", () =>
    Effect.gen(function* () {
      const linked: Readonly<Record<string, Tree>> = {
        ...repository,
        [trees.implemented]: {
          "a.txt": file("a"),
          "wip.txt": file("1"),
          sub: ["160000", blob("c")],
        },
      }
      const { built, calls } = yield* callsOf(linked)
      expect(calls.at(-1)).toEqual(
        accountArgs.changes(trees.open, trees.implemented),
      )
      expect(calls).toHaveLength(openLink.length + 3)
      expect(stopOf(built)).toEqual([
        UnsupportedReasons.GitlinkChanged,
        at(6, 1),
      ])
    }),
  )

  it.effect("prints a stop before any link without judging git's HOME", () =>
    Effect.gen(function* () {
      const judged: Array<string> = []
      const built = yield* accountWith(
        [opened(), closed()],
        Effect.suspend(judging(judged)),
      )
      expect(judged).toEqual([])
      expect(rowsOf(built)).toEqual([])
      expect(stopOf(built)).toEqual([UnsupportedReasons.OpenNotKept, at(1)])
      expect(built.complete).toBe(false)
    }),
  )

  it.effect("reads an unusable git HOME as the first link's failed read", () =>
    Effect.gen(function* () {
      const built = yield* accountWith(constructed, Effect.fail(refused))
      expect(rowsOf(built)).toEqual([])
      expect(stopOf(built)).toEqual([UnsupportedReasons.ReadFailed, at(2)])
      expect(Option.map(built.stop, detailOf)).toEqual(
        Option.some("git's HOME at /state/git-home is not usable: absent"),
      )
      expect(built.complete).toBe(false)
    }),
  )
})
