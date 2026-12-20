// `tl account`'s walk through the CLI (dogfood-40b1 rulings 2, 3 and 7;
// review mxml0ey0-tof2hb F6; new behavior): `main` over a real repository
// and a log written in the order production appends gives the constructed
// session's rows by kind, position and op, each link's trees and path
// changes, the self-check passed and exit 0; a change recorded from
// another tree stops at the change; every unsupported event, and a tree
// git lacks, a blob in a tree's place, a changed gitlink and a path that
// is not UTF-8, stops at its own event with the rows before it, "not run"
// and exit 3, on stdout with stderr empty, in JSON and in Markdown alike.
// What real git cannot print is in account-cli-injected.test.ts, through
// `main`, and in account-cli-printer.test.ts, through the printer.
// Counterexamples: exit 0 on a stop; a stop at another event; rows past
// the stop; each step's own trees used.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import {
  AccountRowKinds,
  SelfCheckResults,
  TransitionKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { LandingNotCompared } from "../../src/domain/account-landing.ts"
import { git } from "../runtime/git-repo.ts"
import { attempt, change, closed, op } from "../features/account-fixtures.ts"
import {
  constructedCopy,
  constructedCopyName,
} from "../program/account-copy-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import {
  at,
  constructedOver,
  implementedOver,
  linkTreesOf,
  rowsOf,
  stopOf,
  type Trees,
} from "../program/account-trees.ts"
import {
  beforeImplementer,
  eventCasesOver,
} from "../program/account-unsupported-cases.ts"
import { type AccountState, withAccountState } from "./account-cli-fixtures.ts"
import {
  changesOf,
  incompleteStreams,
  openedOver,
  stopLine,
  streamsOf,
  throughCli,
} from "./account-cli-runs.ts"
import {
  absentTree,
  blobFor,
  gitlinkTree,
  notUtf8Tree,
  realTrees,
} from "./account-cli-trees.ts"

const constructedThroughCli = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* realTrees(state.repo)
    writeFileSync(`${state.stateDir}/${constructedCopyName}`, constructedCopy)
    const run = yield* throughCli(
      state,
      constructedOver(openedOver(state), made),
    )
    expect(streamsOf(run)).toEqual([0, "", 0, ""])
    expect(rowsOf(run.account)).toEqual([
      [AccountRowKinds.PresentAtOpen, 2, null],
      [AccountRowKinds.Implementer, 6, op(1)],
      [AccountRowKinds.Review, 11, op(2)],
      [AccountRowKinds.Change, 13, op(3)],
      [AccountRowKinds.Correction, 18, op(4)],
      [AccountRowKinds.Unlogged, 20, op(5)],
    ])
    expect(linkTreesOf(run.account)).toEqual([
      [state.base, made.open],
      [made.open, made.implemented],
      [made.implemented, made.reviewed],
      [made.reviewed, made.changed],
      [made.changed, made.corrected],
      [made.corrected, made.gap],
    ])
    expect(changesOf(run.account)).toEqual([
      [
        [TransitionKinds.Added, "a.txt"],
        [TransitionKinds.Added, "wip.txt"],
      ],
      [[TransitionKinds.Modified, "a.txt"]],
      [[TransitionKinds.Added, "review.txt"]],
      [[TransitionKinds.Modified, "a.txt"]],
      [[TransitionKinds.Added, "b.txt"]],
      [[TransitionKinds.Added, "c.txt"]],
    ])
    expect(run.account.selfCheck).toBe(SelfCheckResults.Passed)
    expect(run.account.finalTree).toEqual(Option.some(made.gap))
    expect(run.markdown.out).toContain("- Self-check: passed")
  })

const changeFromAnotherTree = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* realTrees(state.repo)
    const run = yield* throughCli(state, [
      ...implementedOver(openedOver(state), made),
      ...attempt(2, Roles.Reviewer, made.implemented, made.reviewed),
      ...change(3, made.implemented, made.changed),
      closed(),
    ])
    expect(streamsOf(run)).toEqual(incompleteStreams)
    expect(rowsOf(run.account)).toEqual([
      [AccountRowKinds.PresentAtOpen, 2, null],
      [AccountRowKinds.Implementer, 6, op(1)],
      [AccountRowKinds.Review, 10, op(2)],
    ])
    expect(changesOf(run.account)[2]).toEqual([
      [TransitionKinds.Added, "review.txt"],
    ])
    expect(stopOf(run.account)).toEqual([
      UnsupportedReasons.ChangeFromAnotherTree,
      at(12, 3),
    ])
    expect(run.account.selfCheck).toBe(SelfCheckResults.NotRun)
    expect(run.markdown.out).toContain(
      stopLine(UnsupportedReasons.ChangeFromAnotherTree, at(12, 3)),
    )
    expect(run.markdown.out).toContain("- Self-check: not run")
  })

const everyEventCase = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* realTrees(state.repo)
    const landed = yield* git(
      state.repo,
      "commit-tree",
      made.implemented,
      "-p",
      state.base,
      "-m",
      "landing",
    )
    for (const testCase of eventCasesOver(openedOver(state), made)) {
      const run = yield* throughCli(state, testCase.events, "--to", landed)
      expect([testCase.name, ...streamsOf(run)]).toEqual([
        testCase.name,
        ...incompleteStreams,
      ])
      expect(rowsOf(run.account)).toEqual(testCase.rows)
      expect(stopOf(run.account)).toEqual([testCase.reason, testCase.where])
      expect(run.account.selfCheck).toBe(SelfCheckResults.NotRun)
      expect(run.account.finalTree).toEqual(Option.none())
      expect(
        Option.exists(run.account.landing, Schema.is(LandingNotCompared)),
      ).toBe(true)
      expect(run.markdown.out).toContain("landing not compared")
      expect(run.markdown.out).toContain(
        stopLine(testCase.reason, testCase.where),
      )
    }
  })

/** The trees with the implementer's end tree replaced by `implemented`. */
const endingOn = (made: Trees, implemented: Revision): Trees => ({
  ...made,
  implemented,
})

const everyGitCase = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* realTrees(state.repo)
    const gitCases: ReadonlyArray<readonly [UnsupportedReason, Revision]> = [
      [UnsupportedReasons.TreeMissing, absentTree],
      [UnsupportedReasons.ReadFailed, yield* blobFor(state.repo, made.open)],
      [UnsupportedReasons.GitlinkChanged, yield* gitlinkTree(state.repo)],
      [UnsupportedReasons.PathNotUtf8, yield* notUtf8Tree(state.repo)],
    ]
    for (const [reason, tree] of gitCases) {
      const events = implementedOver(openedOver(state), endingOn(made, tree))
      const run = yield* throughCli(state, events)
      expect([reason, ...streamsOf(run)]).toEqual([
        reason,
        ...incompleteStreams,
      ])
      expect(rowsOf(run.account)).toEqual(beforeImplementer)
      expect(stopOf(run.account)).toEqual([reason, at(6, 1)])
      expect(run.markdown.out).toContain(stopLine(reason, at(6, 1)))
    }
  })

describe("tl account's walk through the CLI", () => {
  it.live(
    "prints the constructed session in full and exits 0",
    () => withAccountState(constructedThroughCli),
    endToEndMillis,
  )

  it.live(
    "stops at a change recorded from another tree and exits 3",
    () => withAccountState(changeFromAnotherTree),
    endToEndMillis,
  )

  it.live(
    "stops at each unsupported event, with its own reason, and exits 3",
    () => withAccountState(everyEventCase),
    endToEndMillis,
  )

  it.live(
    "stops at each unsupported git read, with its own reason, and exits 3",
    () => withAccountState(everyGitCase),
    endToEndMillis,
  )
})
