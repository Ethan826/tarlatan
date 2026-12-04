// `checkWorktree` reports: a file at the path, a failed identity command, the
// directory with the listing's other failures, a path that is not listed, and
// an empty recorded path or branch refused with a typed failure.
import { describe, it, expect } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import {
  WorktreeConditions,
  IdentityPrinted,
} from "../../src/domain/worktree.ts"
import { WorktreeRecordInvalid } from "../../src/domain/worktree-errors.ts"
import { checkWorktree } from "../../src/features/worktree-check.ts"
import {
  check,
  directoryStat,
  entry,
  failedWith,
  gone,
  noRepository,
  owner,
  present,
  recorded,
} from "./worktree-check-fixtures.ts"

const fileStat = Option.some({ directory: false })

describe("checkWorktree (startup check)", () => {
  it(
    "reports a file at the path as no directory present, and not its " +
      "identity",
    () => {
      const file = { stat: fileStat, identity: Option.none() }
      expect(check([entry({})], file)).toEqual(
        failedWith(WorktreeConditions.Present),
      )
    },
  )

  it(
    "reports a directory whose " + "common-directory command exited non-zero",
    () => {
      const half = {
        stat: directoryStat,
        identity: Option.some({
          gitDir: new IdentityPrinted({ path: recorded.gitDir }),
          commonDir: noRepository,
        }),
      }
      expect(check([entry({})], half)).toEqual(
        failedWith(WorktreeConditions.Identity),
      )
    },
  )

  it(
    "reports the directory with the listing's other failures, in " +
      "vocabulary order",
    () => {
      expect(check([entry({ lock: Option.none() })], gone)).toEqual(
        failedWith(WorktreeConditions.Present, WorktreeConditions.Locked),
      )
    },
  )

  it(
    "reports only the listing when the path is not listed, whatever the " +
      "directory",
    () => {
      expect(check([owner], gone)).toEqual(
        failedWith(WorktreeConditions.Listed),
      )
    },
  )

  it(
    "refuses an empty recorded path with a typed failure, without " +
      "throwing",
    () => {
      const refused = checkWorktree(
        { ...recorded, path: "" },
        [entry({})],
        present,
      )
      expect(
        Option.map(
          Result.getFailure(refused),
          Schema.is(WorktreeRecordInvalid),
        ),
      ).toEqual(Option.some(true))
    },
  )
})

describe("checkWorktree (startup check)", () => {
  it(
    "refuses an empty recorded branch with a typed failure, without " +
      "throwing",
    () => {
      const refused = checkWorktree(
        { ...recorded, branch: "" },
        [entry({})],
        present,
      )
      expect(
        Option.map(
          Result.getFailure(refused),
          Schema.is(WorktreeRecordInvalid),
        ),
      ).toEqual(Option.some(true))
    },
  )
})
