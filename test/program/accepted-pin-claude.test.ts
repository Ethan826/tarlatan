// Dogfood-29 ruling 3, regression controls: acceptance changes nothing for
// Claude, whose pin is checked only against the installed Claude. With the
// Codex entry `codex-cli 0.174.0` accepted, a Claude `implement` and a
// Claude review with an ordinary Claude pin are allowed as before, also
// with the Codex pin unaccepted; with the Claude pin string `codex-cli
// 0.174.0`, an installed Claude printing it passes and one printing
// anything else is refused with `PinMismatch`, each compared with the
// command run; status's `pinsMatch` for Claude is the installed
// comparison it was. (A `claude` entry is refused at decoding,
// accepted-pins-config.test.ts.) Counterexamples: a trust keyed by
// version alone, whatever the client; Codex trust applied to Claude runs.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { Implement, Review } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { status } from "../../src/program/status.ts"
import {
  accepting,
  acceptedEntry,
  acceptedVersion,
  installing,
  pinning,
  unaccepted,
} from "./accepted-pin-harness.ts"
import { afterFindings, corrected } from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { pins, repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A real repository with the default schedule: Claude reviews between. */
const defaultSchedule = { repository: true, clients: defaultSourcedPolicy }

/** The Codex entry accepted, the pins as configured. */
const entryOnly = (harness: Harness) => accepting(harness, [acceptedEntry])

/**
 * The Codex entry accepted, Claude pinned to the string `codex-cli
 * 0.174.0`, and the installed Claude printing `installed`.
 */
const claudeAt = (harness: Harness, installed: string) =>
  installing(
    pinning(entryOnly(harness), Clients.Claude, acceptedVersion),
    Clients.Claude,
    installed,
  )

/** `next`'s `implement` line against `implement` over `harness`. */
const implementAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Implement), (reached) =>
    implement(stoppedAtAdmission(harness.context, reached), { waive: false }),
  )

/** `next`'s `review` line against the flagless review over `harness`. */
const reviewAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Review), (reached) =>
    review(stoppedAtAdmission(harness.context, reached), {
      waive: true,
      attest: true,
    }),
  )

/** The Claude judgments every Claude line keeps, judged by `agrees`. */
const judgedAsBefore = (
  harness: Harness,
  agrees: (harness: Harness) => ReturnType<typeof implementAgrees>,
) =>
  Effect.gen(function* () {
    expect(yield* agrees(entryOnly(harness))).toEqual(allowed)
    expect(yield* agrees(unaccepted(harness))).toEqual(allowed)
    expect(yield* agrees(claudeAt(harness, acceptedVersion))).toEqual(allowed)
    expect(yield* agrees(claudeAt(harness, pins[Clients.Claude]))).toEqual(
      refused("PinMismatch"),
    )
  })

const claudeImplement = (harness: Harness) =>
  Effect.andThen(opened(harness), judgedAsBefore(harness, implementAgrees))

const claudeReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* judgedAsBefore(harness, reviewAgrees)
  })

const claudePinsMatch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const matching = yield* status(claudeAt(harness, acceptedVersion).status)
    expect(matching.pinsMatch).toEqual({
      [Clients.Claude]: true,
      [Clients.Codex]: true,
    })
    const other = yield* status(claudeAt(harness, pins[Clients.Claude]).status)
    expect(other.pinsMatch).toEqual({
      [Clients.Claude]: false,
      [Clients.Codex]: true,
    })
  })

describe("an accepted Codex pin leaves Claude as it was (ruling 3)", () => {
  it.effect("a Claude implement is judged on Claude's pin alone", () =>
    withHarness({}, claudeImplement),
  )
  it.effect(
    "a Claude review is judged on Claude's pin alone",
    () => withHarness(defaultSchedule, claudeReview),
    repositoryHarnessMillis,
  )
  it.effect("status's pinsMatch for Claude compares the installed Claude", () =>
    withHarness({}, claudePinsMatch),
  )
})
