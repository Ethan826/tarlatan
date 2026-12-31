// How the tests of an awaiting settlement's reason in the output (dogfood-57
// ruling 2, fact 4) read it: over a session harness's read-only context
// with the log replaced by the case's events (status-ledger-run.ts), the
// text and the JSON of `next`, the JSON of `status`, and `tl account` over
// the same log, as Markdown and as JSON. Each JSON is printed as the CLI
// prints it, then parsed, and the object that holds finding op-2:F1's
// awaiting settlement is taken from it; from the status JSON, also the
// state of each settlement in `state.session.settlements`.
import { Array as Arr, Effect, Option, Predicate, Schema } from "effect"
import { Account } from "../../src/domain/account.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted, printed } from "../../src/facade/cli-print.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { status } from "../../src/program/status.ts"
import { StatusReport } from "../../src/program/status-report.ts"
import { sessionId } from "../features/session-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import type { Harness } from "./session-harness-types.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"

/** The finding whose settlement every case shows. */
export const shownFinding = "op-2:F1"

/** Every output the tests read, each as printed. */
export interface ReasonOutputs {
  readonly nextText: string
  readonly nextJson: string
  readonly statusJson: string
  readonly accountText: string
  readonly accountJson: string
}

/** Every output of the log `events` (see the module comment). */
export const outputsOf = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.gen(function* () {
    const files = statusFiles({})
    const context = ledgerContext(harness, events, files)
    const built = (yield* justifiedOver(events, {}, {})).built
    const outputs: ReasonOutputs = {
      nextText: renderNext(yield* nextOver(context, files)),
      nextJson: yield* printed(NextReportJson, nextOver(context, files)),
      statusJson: yield* printed(StatusReport, status(context)),
      accountText: yield* accountOutput(built, false),
      accountJson: yield* printed(Account, Effect.succeed(built)),
    }
    return outputs
  })

/** `tl account`'s output of `built`, as Markdown or as JSON. */
const accountOutput = (built: Account, json: boolean) =>
  Effect.map(
    accountPrinted(
      new ShowAccount({ session: Option.some(sessionId), json }),
      Effect.succeed(built),
    ),
    (shown) => shown.text,
  )

/** Any JSON. */
const Json = Schema.fromJsonString(Schema.Unknown)

/**
 * Every object inside `value`, at any depth, `value` itself included, in
 * document order.
 */
const objectsIn = (value: unknown): ReadonlyArray<object> =>
  Array.isArray(value)
    ? value.flatMap(objectsIn)
    : Predicate.isObject(value)
      ? [value, ...Object.values(value).flatMap(objectsIn)]
      : []

/** The objects of the printed JSON `text`. */
const objectsOf = (text: string) =>
  Effect.map(Schema.decodeUnknownEffect(Json)(text), objectsIn)

/**
 * The `awaitingSettlement` of finding op-2:F1's ledger entry in the
 * printed JSON `text`; none when the entry has no such key.
 */
export const ledgerAwaitingIn = (text: string) =>
  Effect.map(objectsOf(text), (objects) =>
    Option.flatMap(Arr.findFirst(objects, isLedgerEntry), awaitingOf),
  )

/** Whether `each` is finding op-2:F1's ledger entry. */
const isLedgerEntry = (each: object): boolean =>
  Reflect.get(each, "qualifiedId") === shownFinding && "disposition" in each

/** An entry's `awaitingSettlement`; none without the key. */
const awaitingOf = (entry: object): Option.Option<unknown> =>
  Option.fromUndefinedOr(Reflect.get(entry, "awaitingSettlement"))

/**
 * The states of the settlements on finding op-2:F1's justification line
 * in the printed account JSON `text`, in order.
 */
export const justifiedStatesIn = (text: string) =>
  Effect.map(objectsOf(text), (objects) =>
    Arr.flatMap(Arr.filter(objects, isJustifiedLine), statesOf),
  )

/** The states of a justification line's settlements, in order. */
const statesOf = (shown: object): ReadonlyArray<unknown> =>
  Arr.map(marksOf(shown), stateOf)

/** Whether `each` is finding op-2:F1's justification line. */
const isJustifiedLine = (each: object): boolean =>
  Reflect.get(each, "qualifiedId") === shownFinding && "namedBy" in each

/** The settlements of a justification line's JSON; none without the key. */
const marksOf = (shown: object): ReadonlyArray<unknown> => {
  return listOf(Reflect.get(shown, "settlements"))
}

/** Where the status JSON holds the session's settlements. */
const sessionSettlementsPath = ["state", "session", "settlements"]

/**
 * The state of each settlement in `state.session.settlements` of the
 * printed status JSON `text`, in order; none when the path is missing.
 */
export const sessionStatesIn = (text: string) =>
  Effect.map(Schema.decodeUnknownEffect(Json)(text), (value) =>
    Arr.map(listOf(sessionSettlementsPath.reduce(keyOf, value)), stateOf),
  )

/** The value of `key` of `value`; undefined when it is no object. */
const keyOf = (value: unknown, key: string): unknown =>
  Predicate.isObject(value) ? Reflect.get(value, key) : undefined

/** `value` when it is an array; none otherwise. */
const listOf = (value: unknown): ReadonlyArray<unknown> =>
  Array.isArray(value) ? value : []

/** A settlement's state in JSON; undefined when it is no object. */
const stateOf = (mark: unknown): unknown =>
  Predicate.isObject(mark) ? Reflect.get(mark, "state") : undefined

/** The lines of `text` about finding op-2:F1. */
export const findingLines = (text: string): ReadonlyArray<string> =>
  text.split("\n").filter((line) => line.includes(shownFinding))
