// `next`'s text and JSON (dogfood-14 owner ruling 5). The text is one item
// per line, in stable wording, with no color or escape codes: the
// session, the last attempt on the current line, the rounds, the awaited
// review and its findings, each with its disposition in the finding
// ledger, then the ledger's other findings that still need something,
// what its scan could not read and its count (dogfood-54), the handoff
// and the findings draft when they exist, the owed gate when it is owed
// (dogfood-23 owner ruling 12), the one statement of what the verdicts
// presume, then one line per command with its arguments and its verdict,
// the `review` line with the client and scope it is scheduled as
// (dogfood-24 owner ruling 14). `--json` is the report encoded through
// `NextReportJson`, so a script decodes it with the same schema.
// next-command-words.ts spells the commands as the parser reads
// them (`back-up open` through `openTargetWord`).
import { Array as Arr, Match, Option, Schema, String as Str } from "effect"
import type { Client } from "../domain/clients.ts"
import { memberName } from "../domain/member-name.ts"
import {
  type LastAttempt,
  type NextLine,
  NextReport,
  type NextRounds,
  type NextSession,
  type NextStateMissing,
  type NextSummary,
  type NextVerdict,
  type ScheduledReview,
} from "../domain/next.ts"
import { StepOutcome } from "../domain/outcomes.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { commandWords } from "./next-command-words.ts"
import { none, reviewLines } from "./next-findings.ts"

/**
 * The one statement of what every verdict presumes (dogfood-14 owner
 * ruling 2; the set named by dogfood-28 owner ruling 5): the steps `next`
 * cannot take without running the command, each presumed to pass: the
 * lock, `--attest`, setup (what a command opens before its lock),
 * settling (the ledger's settle step), file reads, preparation (a
 * client's, and the restorer's precheck) and admission (pacing and armed
 * waivers). It takes no snapshot, so every snapshot check (the raw
 * checks, the reviewed tree, drift) is left undecided, never presumed to
 * pass (dogfood-22 owner ruling 6, correction finding 9).
 */
export const presumption = Str.ReducerConcat.combineAll([
  "judged presuming the lock, --attest, setup, settling, file reads, ",
  "preparation and admission; the snapshot checks undecided",
])

/**
 * `next`'s report as JSON: {@link NextReport} through its JSON codec, which
 * decodes what it encodes.
 */
export const NextReportJson = Schema.toCodecJson(NextReport)

/**
 * `report` as the owner reads it: one item per line, the lines joined by
 * newlines with none after the last, which the printer adds (see the
 * module comment). Each line is `reversiblyPrintable` before the join
 * (dogfood-14 review 2 F1, review 3 F2): a finding id, a severity or a
 * path holding a line break, an escape or another control or format
 * character shows it as `\u{` its code point `}`, and a backslash shows
 * doubled, so a value can neither add a line nor reach the terminal as a
 * sequence, and two different finding ids never show alike. The report
 * itself, and so `--json`, keeps the values as they are.
 */
export const renderNext = (report: NextReport): string =>
  Arr.join(
    Arr.map(
      Match.valueTags(report, {
        NextStateMissing: missingLines,
        NextSummary: summaryLines,
      }),
      reversiblyPrintable,
    ),
    "\n",
  )

/**
 * The lines for a state directory with no log: what is missing, then the
 * statement of what the verdicts presume and each command judged without a
 * log, as the summary prints them (dogfood-19 owner ruling 6).
 */
const missingLines = (missing: NextStateMissing): ReadonlyArray<string> => [
  `state: missing; no project log at ${missing.logPath}`,
  `state directory: ${missing.stateDir}`,
  presumption,
  ...Arr.map(missing.lines, lineText),
]

/** The summary's lines, in the order of the module comment. */
const summaryLines = (summary: NextSummary): ReadonlyArray<string> => [
  `state: ${summary.state}`,
  `session: ${shown(summary.session, sessionText)}`,
  `last attempt: ${shown(summary.lastAttempt, attemptText)}`,
  `rounds: ${shown(summary.rounds, roundsText)}`,
  ...reviewLines(summary.awaitedReview, summary.findingLedger),
  ...Option.toArray(Option.map(summary.handoff, (path) => `handoff: ${path}`)),
  ...Option.toArray(
    Option.map(summary.findingsDraft, (path) => `findings draft: ${path}`),
  ),
  ...Option.toArray(Option.map(summary.gateOwed, gateLine)),
  presumption,
  ...Arr.map(summary.lines, lineText),
]

/** `value` rendered by `render`, or {@link none}. */
const shown = <A>(
  value: Option.Option<A>,
  render: (present: A) => string,
): string => Option.getOrElse(Option.map(value, render), () => none)

/**
 * The owed gate (dogfood-23 owner ruling 12): its client, and that the
 * `review` line below is the gate review.
 */
const gateLine = (gate: Client) =>
  `gate owed: ${gate}; the review below is the gate review`

/** The open session: its id and tranche. */
const sessionText = (session: NextSession) =>
  `${session.sessionId} tranche ${session.tranche}`

/** The last attempt: role, operation, outcome and whether it is usable. */
const attemptText = (attempt: LastAttempt) =>
  `${attempt.role} ${attempt.opId} ${outcomeName(attempt.outcome)} ${
    attempt.usable ? "usable" : "unusable"
  }`

/** The name of a step outcome as `next` prints it. */
const outcomeName = (outcome: StepOutcome) =>
  memberName(StepOutcome.members, outcome)

/** The rounds: used, limit and remaining. */
const roundsText = (rounds: NextRounds) =>
  Str.ReducerConcat.combineAll([
    `${String(rounds.used)} used of ${String(rounds.limit)}, `,
    `${String(rounds.remaining)} remaining`,
  ])

/**
 * One command line: its words and its verdict, or the step-ended line with no
 * incomplete attempt.
 */
const lineText = (line: NextLine): string =>
  Match.valueTags(line, {
    JudgedCommand: (judged) =>
      Str.ReducerConcat.combineAll([
        `${commandWords(judged.command)}${scheduledText(judged.scheduled)}`,
        `${editorText(judged.editor)}: ${verdictText(judged.verdict)}`,
      ]),
    NoIncompleteAttempt: () => "step-ended: no incomplete attempt",
  })

/**
 * The review a line is scheduled as, ` (<client>, <scope>)` after the
 * command words (dogfood-24 owner ruling 14); nothing for a line with none.
 */
const scheduledText = (scheduled: Option.Option<ScheduledReview>): string =>
  Option.match(scheduled, {
    onNone: () => Str.empty,
    onSome: (review) => ` (${review.client}, ${review.scope})`,
  })

/**
 * The editor a line is judged for, ` (<client>)` after the command words,
 * as a review line names its reviewer (review finding R4 of 2026-12-08);
 * nothing for a line with none.
 */
const editorText = (editor: Option.Option<Client>): string =>
  Option.match(editor, {
    onNone: () => Str.empty,
    onSome: (client) => ` (${client})`,
  })

/**
 * A verdict in words; a refusal lists its reasons' tags in the rules' order.
 */
const verdictText = (verdict: NextVerdict): string =>
  Match.valueTags(verdict, {
    NextAllowed: () => "allowed",
    NextAllowedWithWaive: () => "allowed with --waive",
    NextRefused: (refused) => `refused (${Arr.join(refused.refusals, ", ")})`,
  })
