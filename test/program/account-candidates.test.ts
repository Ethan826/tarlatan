// Only regular files directly in the state directory are candidate copies
// (dogfood-40b2 ruling 1; task review F2; new behavior): a link and a FIFO
// whose names qualify are judged by lstat and never read, even when the
// link would lead to the approved bytes; a candidate whose lstat or read
// fails, and a directory that cannot be listed, are rows naming the path
// and the error, and the account is incomplete, exit 3; a name that does
// not qualify is not even judged. Base stub: `account` without
// justification. Counterexamples: following the link; reading the FIFO; a
// read failure ignored.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CandidateUnreadable } from "../../src/domain/account-justification.ts"
import type { Account } from "../../src/domain/account.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import {
  accountPrinted,
  incompleteAccountStatus,
} from "../../src/facade/cli-print.ts"
import {
  accountSession,
  atOpen,
  attempt,
  closed,
  opened,
} from "../features/account-fixtures.ts"
import { goneSinceListed } from "../../src/program/account-copies.ts"
import { finding, utf8 } from "./account-copy-fixtures.ts"
import { correction, review } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { inState, stateDir } from "./account-state-files.ts"
import { repository, trees } from "./account-trees.ts"

/** The copy the correction was approved with. */
const copy = utf8("Fix F1.\n")

/** The implementer, a review and a correction approved with `copy`. */
const session = [
  opened(),
  atOpen(trees.open),
  ...attempt(1, Roles.Implementer, trees.open, trees.implemented),
  ...review(2, trees.implemented, trees.implemented, [finding("F1", "major")]),
  ...correction(3, 2, trees.implemented, trees.reviewed, 1, copy),
  closed(),
]

/** `built` printed as Markdown, with its status. */
const printedOf = (built: Account) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json: false }),
    Effect.succeed(built),
  )

describe("tl account's candidate copies", () => {
  it.effect("judges a link and a FIFO by lstat, and reads neither", () =>
    Effect.gen(function* () {
      const { built, judged, reads } = yield* justifiedOver(
        session,
        repository,
        {
          "s-acct.op-2.findings.md": "link",
          "s-acct.findings-1.md": "fifo",
          "s-acct.round1-findings.md": copy,
          "s-acct.notes.md": "fifo",
        },
      )
      expect(judged).toEqual([
        inState("s-acct.findings-1.md"),
        inState("s-acct.op-2.findings.md"),
        inState("s-acct.round1-findings.md"),
      ])
      expect(reads).toEqual([inState("s-acct.round1-findings.md")])
      expect(built.complete).toBe(true)
    }),
  )

  it.effect("names a candidate it could not read, and is incomplete", () =>
    Effect.gen(function* () {
      const { built, reads } = yield* justifiedOver(session, repository, {
        "s-acct.findings-1.md": { readFails: "EACCES: permission denied" },
        "s-acct.findings-2.md": { lstatFails: "ELOOP: too many links" },
        "s-acct.round1-findings.md": copy,
      })
      expect(built.copyProblems).toEqual([
        new CandidateUnreadable({
          path: inState("s-acct.findings-1.md"),
          detail: "EACCES: permission denied",
        }),
        new CandidateUnreadable({
          path: inState("s-acct.findings-2.md"),
          detail: "ELOOP: too many links",
        }),
      ])
      expect(reads).toEqual([
        inState("s-acct.findings-1.md"),
        inState("s-acct.round1-findings.md"),
      ])
      expect(built.complete).toBe(false)
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        "- findings copy unreadable: `/state/s-acct.findings-1.md`: " +
          "EACCES: permission denied",
      )
    }),
  )

  // Review mxncve6r-hqjbjs F3 (new behavior): a candidate lstat found
  // regular that the open then finds gone is a row naming it, and the
  // account is incomplete, though another candidate holds the approved
  // digest. Counterexample: the vanished candidate skipped, exit 0.
  it.effect("names a candidate gone between lstat and open", () =>
    Effect.gen(function* () {
      const { built, reads } = yield* justifiedOver(session, repository, {
        "s-acct.findings-1.md": "gone",
        "s-acct.round1-findings.md": copy,
      })
      expect(built.copyProblems).toEqual([
        new CandidateUnreadable({
          path: inState("s-acct.findings-1.md"),
          detail: goneSinceListed,
        }),
      ])
      expect(reads).toEqual([
        inState("s-acct.findings-1.md"),
        inState("s-acct.round1-findings.md"),
      ])
      expect(built.complete).toBe(false)
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        "- findings copy unreadable: `/state/s-acct.findings-1.md`: " +
          goneSinceListed,
      )
    }),
  )

  it.effect("names a state directory it could not list", () =>
    Effect.gen(function* () {
      const { built, judged } = yield* justifiedOver(
        session,
        repository,
        { "s-acct.round1-findings.md": copy },
        { listingFails: "EACCES: permission denied" },
      )
      expect(built.copyProblems).toEqual([
        new CandidateUnreadable({
          path: stateDir,
          detail: "EACCES: permission denied",
        }),
      ])
      expect(judged).toEqual([])
      expect(built.complete).toBe(false)
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        "- findings copy unreadable: `/state`: EACCES: permission denied",
      )
    }),
  )
})
