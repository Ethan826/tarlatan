// A recorded policy drives every path (dogfood-24 owner rulings 2, 6, 13
// and 14; F7): a session opened with `--first-reviewer codex
// --gate-reviewer claude`, whose configuration then changes to `reviewer:
// codex`, shows the opened policy and its `flag` sources in `status`; after
// a passing Codex review `next` names `review (claude, whole)`, close is
// refused with `GateReviewOwed { gate: claude }`, and a flagless review
// launches Claude on the whole tree. Under the default, after a correction,
// `status` shows the policy, its sources and the review owed against a
// literal, and `next` names `review (claude, since-last)`, in text and in
// JSON against a literal line, then the gate on Codex after the Claude
// review passes. Each expected status is written out from the vocabularies,
// not from production's policy constants.
// Counterexamples: a fixed default; the live configuration; the legacy
// gate.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextLine } from "../../src/domain/next.ts"
import {
  defaultSourcedPolicy,
  PolicySources,
} from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review, SessionOpen } from "../../src/domain/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterFindings,
  corrected,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
import {
  encodedState,
  gateOwedAtClose,
  launchedAs,
  nextOf,
  nextShows,
} from "./schedule-steps.ts"
import { plainCodexClients } from "./session-harness-git.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { tranche } from "./session-steps.ts"

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes

/** The harness with its configuration's clients now `reviewer: codex`. */
const reconfigured = (harness: Harness): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: { ...harness.context.settings, clients: plainCodexClients },
  },
})

/** The part of `status`'s state these tests read, as it prints it. */
const ShownPolicy = Schema.Struct({
  session: Schema.Struct({
    policy: Schema.Unknown,
    policySources: Schema.Unknown,
    nextReview: Schema.Unknown,
  }),
})

/** `status`'s policy, its sources and the review owed, as printed. */
const shownPolicy = (harness: Harness) =>
  Effect.flatMap(encodedState(harness), (state) =>
    Effect.map(
      Schema.decodeUnknownEffect(ShownPolicy)(state),
      (shown) => shown.session,
    ),
  )

const { Default, Flag } = PolicySources

const nondefaultPolicy = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openSession(harness.context, {
      tranche,
      taskFile: harness.taskFile,
      command: new SessionOpen({
        firstReviewer: Option.some(Codex),
        gateReviewer: Option.some(Claude),
      }),
    })
    const changed = reconfigured(harness)
    expect(yield* shownPolicy(changed)).toEqual({
      policy: {
        implementer: Claude,
        corrector: Claude,
        review: {
          first: Codex,
          between: Claude,
          gate: Claude,
          betweenScope: SinceLast,
        },
      },
      policySources: {
        implementer: Default,
        corrector: Default,
        first: Flag,
        between: Default,
        gate: Flag,
        betweenScope: Default,
      },
      nextReview: {
        _tag: "ReviewDue",
        client: Codex,
        scope: Whole,
        gateOwed: false,
      },
    })
    yield* implemented(changed)
    const first = yield* reviewed(changed, codexReviewClean)
    expect(yield* launchedAs(changed, first.opId)).toMatchObject({
      client: Option.some(Codex),
      scope: Option.some(Whole),
    })
    expect(yield* nextShows(changed, "review (claude, whole): ")).toBe(true)
    yield* gateOwedAtClose(changed, Claude)
    const gate = yield* reviewed(changed, claudeReviewClean)
    expect(yield* launchedAs(changed, gate.opId)).toMatchObject({
      client: Option.some(Claude),
      scope: Option.some(Whole),
    })
  })

/** Whether a line of `next` is its `review` line. */
const isReviewLine = (line: NextLine) =>
  Schema.is(JudgedCommand)(line) && Schema.is(Review)(line.command)

/** A line as `next --json` prints it (`NextReportJson`'s line codec). */
const encodedLine = (line: NextLine) =>
  Result.getOrElse(
    Schema.encodeUnknownResult(Schema.toCodecJson(NextLine))(line),
    () => ({}),
  )

/** The review line of `next --json`, as a script reads it. */
const jsonReviewLine = {
  _tag: "JudgedCommand",
  command: {
    _tag: "Review",
    client: { _tag: "None" },
    scope: { _tag: "None" },
    reason: { _tag: "None" },
  },
  verdict: { _tag: "NextAllowed" },
  scheduled: { client: Claude, scope: SinceLast },
}

const defaultAfterCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    expect(yield* shownPolicy(harness)).toEqual({
      policy: {
        implementer: Claude,
        corrector: Claude,
        review: {
          first: Codex,
          between: Claude,
          gate: Codex,
          betweenScope: SinceLast,
        },
      },
      policySources: {
        implementer: Default,
        corrector: Default,
        first: Default,
        between: Default,
        gate: Default,
        betweenScope: Default,
      },
      nextReview: {
        _tag: "ReviewDue",
        client: Claude,
        scope: SinceLast,
        gateOwed: false,
      },
    })
    expect(yield* nextShows(harness, "review (claude, since-last): ")).toBe(
      true,
    )
    const report = yield* nextOf(harness)
    const line = Arr.findFirst(report.lines, isReviewLine)
    expect(Option.getOrUndefined(Option.map(line, encodedLine))).toEqual(
      jsonReviewLine,
    )
    yield* reviewed(harness, claudeReviewClean)
    expect(yield* nextShows(harness, "gate owed: codex")).toBe(true)
    expect(yield* nextShows(harness, "review (codex, whole): ")).toBe(true)
  })

/** The default configuration's clients. */
const clients = defaultSourcedPolicy

describe("a recorded policy through Program", () => {
  it.effect(
    "drives status, next, close and the launch, whatever the configuration",
    () => withHarness({ repository: true, clients }, nondefaultPolicy),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows the default policy, its sources and the review owed",
    () => withHarness({ repository: true, clients }, defaultAfterCorrection),
    repositoryHarnessMillis,
  )
})
