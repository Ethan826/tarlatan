// The landing's comparison (dogfood-40b2 ruling 4; new behavior): each
// path the landed commit changes is compared with the session's diff by
// content, mode and object id both, absent a state of its own. A path the
// session did not change, one it changed and restored (absent from its
// diff), one left in other content and one left with another mode are
// "landed, not in the session"; a path both changed alike, a deletion in
// both, and a rename both made alike are not. A commit read that failed is
// not compared, and leaves the account incomplete, as does a final tree
// that is not verified. Counterexamples: comparison by object id alone;
// absence treated as a difference; a comparison made on an unverified
// tree; whole trees compared.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  SelfCheckResults,
  TransitionKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import {
  LandingCompared,
  LandingNotCompared,
} from "../../src/domain/account-landing.ts"
import {
  Account,
  LinkReadFailed,
  type PathTransition,
} from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import {
  comparedLanding,
  landingComparable,
  withLanding,
} from "../../src/features/account-landing.ts"
import { accountSession, base, treeOf } from "./account-fixtures.ts"

/** The landed commit. */
const commit = Revision.make("e".repeat(40))

/** An object id of one hexadecimal digit. */
const id = (digit: string) => digit.repeat(40)

/** The mode of a regular file. */
const regular = "100644"

/** The mode of an executable file. */
const executable = "100755"

/** The mode of an absent side. */
const absentMode = "000000"

/** The id of an absent side. */
const zeros = id("0")

/** One change: its kind, and its two paths, modes and ids, from and to. */
const transition = (
  kind: PathTransition["kind"],
  [fromPath, toPath]: readonly [string, string],
  [fromMode, toMode]: readonly [string, string],
  [fromId, toId]: readonly [string, string],
): PathTransition => ({
  kind,
  fromPath,
  toPath,
  fromMode,
  toMode,
  fromId,
  toId,
})

/** `path` modified from id `from` to id `to`, a regular file. */
const modified = (path: string, from: string, to: string) =>
  transition(
    TransitionKinds.Modified,
    [path, path],
    [regular, regular],
    [id(from), id(to)],
  )

/** `path` added with id `to`. */
const added = (path: string, to: string) =>
  transition(
    TransitionKinds.Added,
    [path, path],
    [absentMode, regular],
    [zeros, id(to)],
  )

/** `path` deleted from id `from`. */
const deleted = (path: string, from: string) =>
  transition(
    TransitionKinds.Deleted,
    [path, path],
    [regular, absentMode],
    [id(from), zeros],
  )

/** `path` made executable, its contents `same`. */
const madeExecutable = (path: string, same: string) =>
  transition(
    TransitionKinds.ModeOnly,
    [path, path],
    [regular, executable],
    [id(same), id(same)],
  )

/** `from` renamed to `to`, its contents `same`. */
const renamed = (from: string, to: string, same: string) =>
  transition(
    TransitionKinds.Renamed,
    [from, to],
    [regular, regular],
    [id(same), id(same)],
  )

/** The session's base-to-final changes. */
const session = [
  modified("alike.txt", "1", "2"),
  deleted("gone.txt", "3"),
  modified("mode.txt", "4", "5"),
  modified("other.txt", "6", "7"),
  renamed("old.txt", "new.txt", "8"),
]

/** The landed commit's own changes, from its parent. */
const landed = [
  modified("alike.txt", "9", "2"),
  added("extra.txt", "a"),
  deleted("gone.txt", "3"),
  madeExecutable("mode.txt", "5"),
  modified("netzero.txt", "b", "c"),
  renamed("old.txt", "new.txt", "8"),
  modified("other.txt", "6", "d"),
]

/** A state as the comparison shows it. */
const state = (mode: string, digit: string) => ({ mode, id: id(digit) })

/** An account of a closed session, complete or not. */
const accountOf = (complete: boolean, finalTree: Option.Option<Revision>) =>
  new Account({
    sessionId: accountSession,
    sessionOpen: false,
    base,
    finalTree,
    selfCheck: complete ? SelfCheckResults.Passed : SelfCheckResults.NotRun,
    mismatches: [],
    complete,
    blindSpots: [],
    rows: [],
    stop: Option.none(),
    paths: [],
  })

/** A complete account with a verified final tree. */
const verified = accountOf(true, Option.some(treeOf("2")))

describe("tl account's landing comparison", () => {
  it("marks only what the commit changed outside the session", () => {
    expect(comparedLanding(commit, session, Result.succeed(landed))).toEqual(
      new LandingCompared({
        revision: commit,
        paths: [
          {
            path: "extra.txt",
            landed: state(regular, "a"),
            session: Option.none(),
          },
          {
            path: "mode.txt",
            landed: state(executable, "5"),
            session: Option.some(state(regular, "5")),
          },
          {
            path: "netzero.txt",
            landed: state(regular, "c"),
            session: Option.none(),
          },
          {
            path: "other.txt",
            landed: state(regular, "d"),
            session: Option.some(state(regular, "7")),
          },
        ],
      }),
    )
  })

  it("does not compare a commit read that failed, and is incomplete", () => {
    const failed = new LinkReadFailed({
      reason: UnsupportedReasons.TreeMissing,
      detail: `${commit} is not in the repository`,
    })
    const landing = comparedLanding(commit, session, Result.fail(failed))
    expect(landing).toEqual(
      new LandingNotCompared({ revision: commit, detail: failed.detail }),
    )
    const account = withLanding(verified, landing)
    expect([account.complete, account.landing]).toEqual([
      false,
      Option.some(landing),
    ])
    const compared = withLanding(
      verified,
      comparedLanding(commit, session, Result.succeed(landed)),
    )
    expect(compared.complete).toBe(true)
  })

  it("compares only on a verified final tree", () => {
    const stopped = accountOf(false, Option.none())
    const failedCheck = accountOf(false, Option.some(treeOf("2")))
    expect(landingComparable(verified)).toBe(true)
    expect(landingComparable(stopped)).toBe(false)
    expect(landingComparable(failedCheck)).toBe(false)
  })
})
