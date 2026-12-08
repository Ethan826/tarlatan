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
// not from production's policy constants. Since dogfood-25 (its ruling 8,
// carried F3) the whole encoded `report.state.session` of the session just
// opened is asserted as a literal before the policy fields are decoded, so
// a projection that drops a field fails.
// Counterexamples: a fixed default; the live configuration; the legacy
// gate; a projection dropping fields.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { SessionOpened } from "../../src/domain/events.ts"
import {
  defaultSourcedPolicy,
  PolicySources,
} from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { SessionOpen } from "../../src/domain/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterFindings,
  corrected,
  eventsWhere,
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
import { keptOf } from "./back-up-repository-fixtures.ts"
import {
  encodedLine,
  isReviewLine,
  jsonReviewLine,
  reconfigured,
  shownPolicy,
} from "./recorded-policy-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { tranche } from "./session-steps.ts"

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes
const { Default, Flag } = PolicySources

/**
 * The whole encoded session `status` shows right after the open (carried
 * F3): every field as a literal, the open's own values read from the log.
 */
const openedSessionShown = (harness: Harness) =>
  Effect.gen(function* () {
    const opens = yield* eventsWhere(harness, Schema.is(SessionOpened))
    const opened = yield* Effect.fromOption(Arr.last(opens))
    const open = yield* keptOf(harness, "open")
    expect(yield* encodedState(harness)).toEqual({
      _tag: "OpenNoAttempt",
      session: {
        opened: {
          _tag: "SessionOpened",
          sessionId: opened.sessionId,
          tranche: opened.tranche,
          taskPath: opened.taskPath,
          taskSha256: opened.taskSha256,
          baseRevision: opened.baseRevision,
          worktree: {
            path: opened.worktree.path,
            gitDir: opened.worktree.gitDir,
            commonDir: opened.worktree.commonDir,
          },
        },
        attempts: [],
        reports: [],
        corrections: 0,
        reviewedTree: { _tag: "None" },
        currentTree: { _tag: "Some", value: open.tree },
        rulings: [],
        findings: [],
        overrules: [],
        roundsGranted: [],
        heldRestore: { _tag: "None" },
        backUpTargets: [{ _tag: "BackUpToOpen" }],
        lastReview: { _tag: "None" },
        standingGate: { _tag: "None" },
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
        postReviewChanges: [],
        postReviewTrees: [],
        checks: {},
      },
    })
  })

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
    yield* openedSessionShown(changed)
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
