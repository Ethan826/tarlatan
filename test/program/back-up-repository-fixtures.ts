// Shared steps of the real-repository `back-up` tests: the greeting
// file, the kept refs and the readers of the session.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  BackUpToAttempt,
  type BackUpTarget,
  BriefRecorded,
  Intended,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { type OpId, Revision } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-points.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import {
  AwaitingHandoff,
  type OpenSession,
} from "../../src/domain/session-state.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { git } from "../runtime/git-repo.ts"
import {
  afterFindings,
  corrected,
  editing,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { commandOf } from "./session-tracing.ts"

/** The ignore rules the worktree holds, untracked, before the session opens. */
export const ignoreRules = "*.log\n"

/** The text the implementer leaves in `greeting.txt`. */
export const implementedGreeting = "Hello, world.\n"

/** The text the first correction leaves in `greeting.txt`. */
export const correctedGreeting = "Hello, Ada.\n"

/**
 * The owner's `back-up` to `target`, with `--attest` and, when asked,
 * `--keep-count`.
 */
export const backedUpTo = (
  harness: Harness,
  target: BackUpTarget,
  keepCount = false,
) =>
  backUp(harness.context, {
    target,
    keepCount,
    note: "Back to a known point.",
    attest: true,
  })

/** The attempts launched in `role`, in log order. */
const launchedAs = (harness: Harness, role: Role) =>
  Effect.map(eventsWhere(harness, Schema.is(Intended)), (intents) =>
    Arr.filter(intents, (intent) => intent.step.role === role),
  )

/**
 * The `index`th attempt launched in `role`, from 0; the test fails when there
 * is none.
 */
export const launchedAt = (harness: Harness, role: Role, index: number) =>
  Effect.flatMap(launchedAs(harness, role), (intents) =>
    Effect.fromOption(Arr.get(intents, index)),
  )

/** The back-up target of the attempt `intent` launched. */
export const toAttemptOf = (intent: Intended) =>
  new BackUpToAttempt({ opId: intent.opId })

/** Whether two kept points are the same, read by the test itself. */
const isPoint = (
  point: KeptPoint,
  wanted: "open" | "start" | "end",
  opId: Option.Option<OpId>,
) =>
  wanted === "open"
    ? Schema.is(KeptAtOpen)(point)
    : wanted === "start"
      ? Schema.is(KeptAtStart)(point) && Option.contains(opId, point.opId)
      : Schema.is(KeptAtEnd)(point) && Option.contains(opId, point.opId)

/**
 * The `SnapshotKept` of `wanted` (of attempt `opId` for a start or an end) in
 * the log; the test fails when there is none.
 */
export const keptOf = (
  harness: Harness,
  wanted: "open" | "start" | "end",
  opId: Option.Option<OpId> = Option.none(),
) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(SnapshotKept)), (kept) =>
    Effect.fromOption(
      Arr.findLast(kept, (event) => isPoint(event.point, wanted, opId)),
    ),
  )

/** A fresh snapshot of the worktree's covered contents. */
export const snapshotNow = (harness: Harness) => {
  const { path, gitDir, commonDir } = harness.worktree
  return harness.context.capabilities
    .handoffGit({ path, gitDir, commonDir })
    .snapshot(harness.base)
}

/** The open session's facts now; the test fails when none is open. */
export const sessionNow = (harness: Harness) =>
  Effect.flatMap(
    eventsOf(harness),
    (events): Effect.Effect<OpenSession, unknown> =>
      Effect.fromOption(openSessionOf(foldSession(events).state)),
  )

/** The text of `greeting.txt` in the worktree. */
export const greeting = (harness: Harness) =>
  readFileSync(`${harness.worktree.path}/greeting.txt`, "utf8")

/** Writes `text` to `greeting.txt` in the worktree. */
export const writeGreeting = (harness: Harness, text: string) => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/**
 * The refs the real keeper's `update-ref` calls wrote, in order; deletions are
 * left out.
 */
export const refsWritten = (
  calls: ReadonlyArray<GitInvocation>,
): ReadonlyArray<string> =>
  Arr.getSomes(Arr.map(calls, (call) => refWrittenBy(commandOf(call))))

/**
 * The ref an `update-ref --no-deref <ref> ...` writes; none for any other
 * command or a deletion.
 */
const refWrittenBy = (args: ReadonlyArray<string>): Option.Option<string> =>
  Arr.contains(args, "update-ref") && !Arr.contains(args, "-d")
    ? Option.flatMap(
        Arr.findFirstIndex(args, (arg) => arg === "--no-deref"),
        (index) => Arr.get(args, index + 1),
      )
    : Option.none()

/** The refs under `refs/tarlatan/` in the worktree's repository. */
export const refsListed = (harness: Harness) =>
  Effect.map(
    git(
      harness.worktree.path,
      "for-each-ref",
      "--format=%(refname)",
      "refs/tarlatan/",
    ),
    (listing) => Arr.filter(Str.split("\n")(listing), Str.isNonEmpty),
  )

/** The text of the brief recorded for `intent`. */
export const briefOf = (harness: Harness, intent: Intended) =>
  Effect.map(
    Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
      Effect.fromOption(
        Arr.findFirst(briefs, (brief) => brief.opId === intent.opId),
      ),
    ),
    (brief) => readFileSync(brief.briefPath, "utf8"),
  )

/** The events of the log after the `count` first. */
export const eventsAfter = (
  events: ReadonlyArray<ProjectEvent>,
  count: number,
) => Arr.drop(events, count)

/** The line's position after `events`. */
export const positionAfter = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(lineOf(events), (line) => line.position)

export const restoresCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* atTheLimit(harness)
    expect(greeting(harness)).toBe("Hello, Grace.\n")
    const firstCorrection = yield* launchedAt(harness, Roles.Corrector, 0)
    const start = yield* keptOf(
      harness,
      "start",
      Option.some(firstCorrection.opId),
    )
    const end = yield* keptOf(harness, "end", Option.some(firstCorrection.opId))
    expect(end.tree).not.toBe(start.tree)
    const result = yield* backedUpTo(harness, toAttemptOf(firstCorrection))
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(firstCorrection),
    })
    expect(yield* snapshotNow(harness)).toBe(end.tree)
    expect(greeting(harness)).toBe(correctedGreeting)
    expect(
      Revision.make(yield* git(harness.worktree.path, "rev-parse", "HEAD")),
    ).toBe(harness.base)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({
      opId: firstCorrection.opId,
      usable: true,
      session: { corrections: 1 },
    })
  })

/**
 * Opens, implements, reviews (R1), corrects (C1), reviews again (R2) and
 * corrects again (C2) to `Hello, Grace.`: the session's corrections reach
 * the limit of two. Returns R2's `Intended`.
 */
export const atTheLimit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    expect((yield* sessionNow(harness)).corrections).toBe(2)
    return yield* launchedAt(harness, Roles.Reviewer, 1)
  })
