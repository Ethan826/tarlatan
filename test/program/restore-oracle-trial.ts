// The restore oracle's trial (`oracleTrial`: restore one generated state onto
// another and check the outcome) and its bounds: the runs, seed, shrinks,
// concurrency and time a generated trial gets.
import { expect } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { mkdirSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import {
  Restored,
  RestoreIncomplete,
  RestoreUnverified,
} from "../../src/domain/restore.ts"
import { git, withRepo } from "../runtime/git-repo.ts"
import { type Setting, snapshot } from "./snapshot-setting.ts"
import {
  precheck,
  apply,
  siteOf,
  targetNow,
  fingerprint,
} from "./restore-fixtures.ts"
import {
  GrammarState,
  writeState,
  ignoredFiles,
  keptUnder,
  keptOrReported,
} from "./restore-oracle-fixtures.ts"

/**
 * The repository at `<dir>/owner` itself as the worktree, with its base
 * committed from `base`.
 */
const oracleSetting = (dir: string, owner: string, base: GrammarState) =>
  Effect.gen(function* () {
    writeState(owner, base, false)
    yield* git(owner, "add", "-A")
    yield* git(owner, "commit", "--quiet", "--allow-empty", "-m", "base")
    mkdirSync(`${dir}/state`)
    const identity = {
      path: yield* git(owner, "rev-parse", "--show-toplevel"),
      gitDir: yield* git(owner, "rev-parse", "--absolute-git-dir"),
      commonDir: yield* git(
        owner,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ),
    }
    return {
      identity,
      base: Revision.make(yield* git(owner, "rev-parse", "HEAD")),
      state: `${dir}/state`,
    } satisfies Setting
  })

/**
 * One oracle trial: the restore of S1's snapshot onto S2 is `Restored`,
 * `RestoreRefused` or `RestoreIncomplete`; a refusal touched nothing; a
 * `Restored` result leaves a fresh snapshot equal to the target and every
 * ignored file of S2 with its contents; a `RestoreIncomplete` result
 * leaves every ignored file of S2 with its contents or names its path;
 * HEAD never moves.
 */
export const oracleTrial = ({
  base,
  s1,
  s2,
}: {
  readonly base: GrammarState
  readonly s1: GrammarState
  readonly s2: GrammarState
}) =>
  withRepo((dir, owner) =>
    Effect.gen(function* () {
      const setting = yield* oracleSetting(dir, owner, base)
      writeState(owner, s1, true)
      const target = yield* targetNow(setting)
      writeState(owner, s2, true)
      const ignored = yield* ignoredFiles(setting)
      const before = yield* fingerprint(setting)
      const refused = yield* precheck(siteOf(setting), target)
      if (Option.isSome(refused)) {
        expect(yield* fingerprint(setting)).toEqual(before)
        return
      }
      const result = yield* apply(siteOf(setting), target)
      expect(Schema.is(RestoreUnverified)(result)).toBe(false)
      expect(yield* git(owner, "rev-parse", "HEAD")).toBe(setting.base)
      if (Schema.is(Restored)(result)) {
        expect(yield* snapshot(setting)).toBe(target.tree)
        keptUnder(owner, ignored)
      }
      if (Schema.is(RestoreIncomplete)(result))
        keptOrReported(owner, ignored, result.paths)
    }),
  )

/** The oracle port's runs, seed and the most shrinks a failure may take. */
export const oracleRuns = 40

export const oracleSeed = 20261125

export const oracleShrinks = 10

/** Trials run at once, each in its own repository. */
export const oracleConcurrency = 4

/**
 * The oracle port's time budget, in milliseconds: the ceiling every test
 * budget shares (`endToEndMillis`, production-harness-clients.ts). What it
 * bounds, counted from the code: 40 trials, four at a time, each with about 51
 * git starts: the repository (4), the base (5: `add`, `commit` and three
 * identity `rev-parse`), the target's snapshot (7), the ignored listing,
 * HEAD and `for-each-ref` twice (5), the pre-checks (20: `rev-parse
 * HEAD`, `config core.ignorecase`, the attribute checks and snapshot, 13,
 * two `ls-tree`, `ls-files`, `config core.excludesFile`, `ls-tree -t`),
 * the steps (3), their snapshot (13) and the check's snapshot (7), about
 * 2,040 starts, 510 in a row.
 * Not yet measured: the owner's run gives its duration.
 */
export const oracleMillis = 60_000
