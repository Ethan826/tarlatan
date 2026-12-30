// The checks of the overrule elsewhere's property (dogfood-55 fact 4),
// apart from its test: what an inserted overrule elsewhere was made of and
// what followed it, what the departure rule said of a launch (coordinator
// ruling R10 on review my6l8y1u-5lgh21 F2), that every ruling takes the id
// the commands give it (ruling R5), and that every insertion falls between
// two of the history's steps (ruling R9).
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import {
  LedgerAnsweredNotReviewed,
  LedgerAnsweredReviewed,
  LedgerSuperseded,
} from "../../src/domain/account-ledger.ts"
import {
  BackedUp,
  FindingOverruledElsewhere,
  RulingAdded,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  Correct,
  Implement,
  Review,
  type SessionCommand,
} from "../../src/domain/session.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import {
  type allowed,
  DepartureNeedsReason,
  NoDeparture,
  Refused,
} from "../../src/features/command-rules.ts"
import {
  type ElsewhereHistory,
  type Inserted,
  rulingIdAfter,
} from "./overrule-elsewhere-history.ts"

/** A verdict of the rules. */
type Verdict = ReturnType<typeof allowed>

/** Whether `event` is a back-up to review `reviewOpId`. */
const isBackUpTo =
  (reviewOpId: string) =>
  (event: ProjectEvent): boolean =>
    Schema.is(BackedUp)(event) &&
    Schema.is(BackUpToAttempt)(event.target) &&
    event.target.opId === reviewOpId

/** Whether the overrule `each` was made of an answered finding. */
export const isAnswered = (each: Inserted) =>
  Schema.is(LedgerAnsweredReviewed)(each.disposition) ||
  Schema.is(LedgerAnsweredNotReviewed)(each.disposition)

/** Whether `event` is the overrule elsewhere `each`. */
const isOverruleOf =
  (each: Inserted) =>
  (event: ProjectEvent): boolean =>
    Schema.is(FindingOverruledElsewhere)(event) &&
    event.reviewOpId === each.reviewOpId &&
    event.findingId === each.findingId

/** Whether the overrule `each` is followed by a back-up to its review. */
export const backedUpAfter = (history: ElsewhereHistory, each: Inserted) => {
  const at = history.events.findIndex(isOverruleOf(each))
  return history.events.slice(at + 1).some(isBackUpTo(each.reviewOpId))
}

/** Whether the overrule `each` was made of a superseded review's finding. */
export const isSuperseded = (each: Inserted) =>
  Schema.is(LedgerSuperseded)(each.disposition)

/**
 * What the departure rule said of a launch with `--client`, named by the
 * command: with no reason, refused with `DepartureNeedsReason`; with a
 * reason, refused with `NoDeparture`, or neither, where the departure
 * passes (other rules may still refuse, since `good` gives no current
 * tree).
 */
export const departuresOf = (
  command: SessionCommand,
  verdict: Verdict,
): ReadonlyArray<string> =>
  Schema.is(Implement)(command)
    ? departureOf("Implement", command, verdict)
    : Schema.is(Correct)(command)
      ? departureOf("Correct", command, verdict)
      : Schema.is(Review)(command)
        ? departureOf("Review", command, verdict)
        : []

/** {@link departuresOf} of the launch `command`, named `name`. */
const departureOf = (
  name: string,
  command: Implement | Correct | Review,
  verdict: Verdict,
): ReadonlyArray<string> => {
  const named = Option.isSome(command.client)
  const reasoned = Option.isSome(command.reason)
  const needs = refusedWith(verdict, DepartureNeedsReason)
  const none = refusedWith(verdict, NoDeparture)
  return !named
    ? []
    : !reasoned && needs
      ? [`${name} needs a reason`]
      : reasoned && none
        ? [`${name} has a reason and no departure`]
        : reasoned && !needs && !none
          ? [`${name} departs with a reason`]
          : []
}

/** Whether `verdict` is a refusal with a reason `refusal` accepts. */
const refusedWith = (
  verdict: Verdict,
  refusal: typeof DepartureNeedsReason | typeof NoDeparture,
) => Schema.is(Refused)(verdict) && verdict.reasons.some(Schema.is(refusal))

/** Asserts that each `RulingAdded` takes the id the commands give it. */
export const rulingsWritable = (events: ReadonlyArray<ProjectEvent>) => {
  events.forEach((event, index) => {
    if (!Schema.is(RulingAdded)(event)) return
    expect(Option.some(event.rulingId)).toEqual(
      rulingIdAfter(events.slice(0, index)),
    )
  })
}

/** How many events the insertion `each` put in the log. */
const sizeOf = (each: Inserted) => (each.superseded ? 3 : 2)

/** Whether `event` is a `RulingAdded` that supersedes a ruling. */
const isSuperseding = (event: ProjectEvent | undefined) =>
  event !== undefined &&
  Schema.is(RulingAdded)(event) &&
  Option.isSome(event.supersedes)

/**
 * Asserts that each overrule elsewhere was put between two of the
 * history's steps, or at its end, and so between two complete command
 * batches: its `at` is where a step ends, and the log holds its batch
 * there, the history's own events and the earlier insertions before it,
 * followed by the superseding ruling when there is one (review
 * my6mm57i-qdhfyb F1), a batch of its own.
 */
export const insertedAtBoundaries = (elsewhere: ElsewhereHistory) => {
  const ends = Arr.scan(elsewhere.history.steps, 0, (n, s) => n + s.length)
  const sizes = elsewhere.inserted.map(sizeOf)
  const offsets = Arr.scan(sizes, 0, (n, size) => n + size)
  elsewhere.inserted.forEach((each, k) => {
    expect(ends.slice(1)).toContain(each.at)
    const [ruling, overrule, after] = elsewhere.events.slice(
      each.at + (offsets[k] ?? 0),
    )
    expect(Schema.is(RulingAdded)(ruling)).toBe(true)
    expect(overrule !== undefined && isOverruleOf(each)(overrule)).toBe(true)
    if (each.superseded) expect(isSuperseding(after)).toBe(true)
  })
  expect(elsewhere.events.length).toEqual(
    elsewhere.history.events.length + (offsets.at(-1) ?? 0),
  )
}
