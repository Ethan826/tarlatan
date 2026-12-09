// Dogfood-28 ruling 4: close's HEAD reader wired in production status and
// `next` (production-status.ts). Over a real layout awaiting close,
// `productionNextWith` reads HEAD once, in the session worktree, through
// the git it is given, and writes nothing: the log's events and the
// ledger's rows are unchanged. Once HEAD moves, the line is refused with
// `HeadMoved` after one more read. With git's home refused, status skips
// its worktree check, so `next` reads nothing and judges the line with no
// HEAD, the command's setup presumed (ruling 5). Counterexamples: a read
// on every `next` whatever status ran; a write.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { chmodSync } from "node:fs"
import { NextAllowed, NextRefused, NextSummary } from "../../src/domain/next.ts"
import {
  CloseKinds,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import { gitHomePath } from "../../src/program/git-home.ts"
import { productionNextWith } from "../../src/program/production-status.ts"
import { startGit } from "../../src/runtime/git.ts"
import type { GitInvocation, StartGit } from "../../src/runtime/git-runners.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { emptyCommit } from "../runtime/git-repo.ts"
import { lineOf } from "./next-order-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  ledgerPath,
  ledgerRowsAt,
  loggedEvents,
} from "./production-harness-ledger.ts"
import { openedSession, succeeded } from "./production-harness-run.ts"

/** A mode wider than 0700, which git's home judgment refuses. */
const widerMode = 0o755

/** Whether a command is `close --finished`. */
const isFinishedClose = (command: SessionCommand) =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/** Production's git, each invocation kept in `calls`. */
const countingGit = (calls: Array<GitInvocation>): StartGit => {
  const counting: StartGit = (invocation) =>
    Effect.suspend(() => {
      calls.push(invocation)
      return startGit(invocation)
    })
  return counting
}

/**
 * The verdict of `next`'s close line in production over `layout`, its HEAD
 * read through git kept in `calls`.
 */
const closeVerdictOver = (layout: Layout, calls: Array<GitInvocation>) =>
  Effect.gen(function* () {
    const environment = { PATH: `${layout.bin}:/usr/bin:/bin` }
    const report = yield* Effect.scoped(
      productionNextWith(readProcesses, countingGit(calls))(
        layout.configPath,
        environment,
      ),
    )
    const summary = yield* Effect.fromOption(
      Option.liftPredicate(report, Schema.is(NextSummary)),
    )
    return Option.map(lineOf(summary, isFinishedClose), (line) => line.verdict)
  })

/** The log's events and the ledger's rows. */
const stored = (layout: Layout) =>
  Effect.all({
    events: loggedEvents(layout),
    ledger: ledgerRowsAt(ledgerPath(layout)),
  })

/** Where each kept invocation ran. */
const placesOf = (calls: ReadonlyArray<GitInvocation>) =>
  Arr.map(calls, (call) => call.cwd)

const readsOnceWritesNothing = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      const before = yield* stored(layout)
      const calls: Array<GitInvocation> = []
      expect(yield* closeVerdictOver(layout, calls)).toEqual(
        Option.some(new NextAllowed()),
      )
      expect(placesOf(calls)).toEqual([layout.supervisor])
      expect(yield* stored(layout)).toEqual(before)
      yield* emptyCommit(layout.supervisor, "moved by the agent")
      expect(yield* closeVerdictOver(layout, calls)).toEqual(
        Option.some(new NextRefused({ refusals: ["HeadMoved"] })),
      )
      expect(placesOf(calls)).toEqual([layout.supervisor, layout.supervisor])
      expect(yield* stored(layout)).toEqual(before)
      chmodSync(gitHomePath(layout.state), widerMode)
      expect(yield* closeVerdictOver(layout, calls)).toEqual(
        Option.some(new NextAllowed()),
      )
      expect(calls).toHaveLength(2)
      expect(yield* stored(layout)).toEqual(before)
    }),
  )

describe("close's HEAD reader in production (ruling 4)", () => {
  it.effect(
    "reads once where status runs its check, and writes nothing",
    readsOnceWritesNothing,
    endToEndMillis,
  )
})
