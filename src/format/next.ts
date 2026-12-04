// `next`'s text and JSON (dogfood-14 owner ruling 5). The text is one item
// per line, in stable wording, with no colour or escape codes: the
// session, the last attempt on the current line, the rounds, the awaited
// review and its findings, the handoff and the findings draft when they
// exist, the one statement of what the verdicts presume, then one line per
// command with its arguments and its verdict. `--json` is the report
// encoded through `NextReportJson`, so a script decodes it with the same
// schema. The command words are the parser's spelling (`back-up open`
// through `openTargetWord`).
import { Array as Arr, Match, Option, Schema } from "effect"
import { findingReference, qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { memberName } from "../domain/member-name.ts"
import {
  type AwaitedFinding,
  type AwaitedReview,
  type LastAttempt,
  type NextLine,
  NextReport,
  type NextRounds,
  type NextSession,
  type NextStateMissing,
  type NextSummary,
  type NextVerdict,
  placeholderFindingId,
} from "../domain/next.ts"
import { StepOutcome } from "../domain/outcomes.ts"
import { copyableArgument, reversiblyPrintable } from "../domain/printable.ts"
import type { SessionCommand } from "../domain/session.ts"
import { openTargetWord } from "./back-up-command.ts"

/**
 * The one statement of what every verdict presumes (dogfood-14 owner
 * ruling 2): the checks `next` cannot make without running the command.
 */
export const presumption =
  "judged presuming the lock, --attest and a passing snapshot"

/** `next`'s report as JSON: {@link NextReport} through its JSON codec, which decodes what it encodes. */
export const NextReportJson = Schema.toCodecJson(NextReport)

/** What a line says when the report has nothing to show there. */
const none = "none"

/**
 * The argument `task review` and `task ruling add --task` are shown with:
 * the owner names the task file (dogfood-17 owner ruling 6; dogfood-18
 * owner ruling 8).
 */
const placeholderTaskFile = "<task file>"

/**
 * What follows a finding whose id is not made only of A-Z a-z 0-9 . _ -
 * (Domain's `copyableArgument`), or stands in for such an id as an
 * `overrule` argument: the id as shown is for reading only, since typed
 * or pasted back through a shell it could name a different id
 * (dogfood-14 review 4 F1, review 5 F1 and F2, the owner's rulings R7 and
 * R8).
 */
export const unprintableMark =
  "(id has unprintable characters; no argument offered: take it from the findings file)"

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

/** The lines for a state directory with no log: what is missing, and that nothing was judged. */
const missingLines = (missing: NextStateMissing): ReadonlyArray<string> => [
  `state: missing; no project log at ${missing.logPath}`,
  `state directory: ${missing.stateDir}`,
  "commands: none judged without a project log",
]

/** The summary's lines, in the order of the module comment. */
const summaryLines = (summary: NextSummary): ReadonlyArray<string> => [
  `state: ${summary.state}`,
  `session: ${shown(summary.session, sessionText)}`,
  `last attempt: ${shown(summary.lastAttempt, attemptText)}`,
  `rounds: ${shown(summary.rounds, roundsText)}`,
  ...reviewLines(summary.awaitedReview),
  ...Option.toArray(Option.map(summary.handoff, (path) => `handoff: ${path}`)),
  ...Option.toArray(
    Option.map(summary.findingsDraft, (path) => `findings draft: ${path}`),
  ),
  presumption,
  ...Arr.map(summary.lines, lineText),
]

/** `value` rendered by `render`, or {@link none}. */
const shown = <A>(
  value: Option.Option<A>,
  render: (present: A) => string,
): string => Option.getOrElse(Option.map(value, render), () => none)

/** The open session: its id and tranche. */
const sessionText = (session: NextSession) =>
  `${session.sessionId} tranche ${session.tranche}`

/** The last attempt: role, operation, outcome and whether it is usable. */
const attemptText = (attempt: LastAttempt) =>
  `${attempt.role} ${attempt.opId} ${memberName(StepOutcome.members, attempt.outcome)} ${
    attempt.usable ? "usable" : "unusable"
  }`

/** The rounds: used, limit and remaining. */
const roundsText = (rounds: NextRounds) =>
  `${String(rounds.used)} used of ${String(rounds.limit)}, ${String(rounds.remaining)} remaining`

/** The awaited review's line, then one line per finding; one line saying none with no review. */
const reviewLines = (
  review: Option.Option<AwaitedReview>,
): ReadonlyArray<string> =>
  Option.match(review, {
    onNone: () => [`awaited review: ${none}`],
    onSome: (awaited) => [
      `awaited review: ${awaited.opId}`,
      ...Arr.map(awaited.findings, findingText),
    ],
  })

/**
 * One finding: its qualified id, severity and whether it is overruled.
 * An id not made only of A-Z a-z 0-9 . _ - is shown escaped for reading
 * and marked with {@link unprintableMark}: no argument is offered for it
 * (the owner's rulings R7 and R8).
 */
const findingText = (finding: AwaitedFinding) =>
  `finding ${finding.qualifiedId} ${finding.severity} ${finding.overruled ? "overruled" : "open"}${
    copyableQualifiedId(finding.qualifiedId) ? "" : ` ${unprintableMark}`
  }`

/**
 * Whether qualified id `word` may be offered as an argument: it names a
 * review's op and a finding id that {@link copyableArgument} allows. The op
 * id is of that alphabet already, so only the finding id can fail.
 */
const copyableQualifiedId = (word: string): boolean => {
  const reference = findingReference(word)
  return (
    Option.isSome(reference.reviewOpId) && copyableArgument(reference.findingId)
  )
}

/** One command line: its words and its verdict, or the step-ended line with no incomplete attempt. */
const lineText = (line: NextLine): string =>
  Match.valueTags(line, {
    JudgedCommand: (judged) =>
      `${commandWords(judged.command)}: ${verdictText(judged.verdict)}`,
    NoIncompleteAttempt: () => "step-ended: no incomplete attempt",
  })

/** A verdict in words; a refusal lists its reasons' tags in the rules' order. */
const verdictText = (verdict: NextVerdict): string =>
  Match.valueTags(verdict, {
    NextAllowed: () => "allowed",
    NextAllowedWithWaive: () => "allowed with --waive",
    NextRefused: (refused) => `refused (${Arr.join(refused.refusals, ", ")})`,
  })

/**
 * A command as the owner types it, with the arguments `next` judged it
 * with; the note, `--attest`, `--waive` and the findings file are left
 * out, since no rule reads them as arguments.
 */
const commandWords = (command: SessionCommand): string =>
  Match.valueTags(command, {
    Status: () => "status",
    SessionOpen: () => "session open",
    Implement: () => "implement",
    Review: () => "review",
    Correct: () => "correct",
    Reject: () => "reject",
    StepEnded: (ended) => `step-ended ${ended.opId} --grant ${ended.grantId}`,
    SessionClose: (close) => `session close --${close.how}`,
    AddRuling: (add) =>
      `ruling add${Option.getOrElse(
        Option.map(add.supersedes, (id) => ` --supersedes ${id}`),
        () => "",
      )}`,
    Overrule: (overrule) =>
      `overrule ${overruleWord(overrule.reviewOpId, overrule.findingId)}`,
    GrantRounds: (grant) => `rounds grant ${String(grant.count)}`,
    Retry: () => "retry",
    BackUp: (backUp) =>
      `back-up ${Match.valueTags(backUp.target, {
        BackUpToOpen: () => openTargetWord,
        BackUpToAttempt: (to) => to.opId,
      })}${backUp.keepCount ? " --keep-count" : ""}`,
    TaskReview: () => `task review ${placeholderTaskFile}`,
    AddTaskRuling: () => `task ruling add --task ${placeholderTaskFile}`,
  })

/**
 * The finding word of `overrule`: qualified by the review's op when there
 * is one, the placeholder `<findingId>` as it is; {@link unprintableMark}
 * in its place when the finding id is not made only of A-Z a-z 0-9 . _ -,
 * so no word a shell could change is offered as an argument (the owner's
 * rulings R7 and R8). Features offers only such ids, so this guards a
 * report built elsewhere.
 */
const overruleWord = (
  reviewOpId: Option.Option<OpId>,
  findingId: string,
): string =>
  Option.match(reviewOpId, {
    onNone: () =>
      findingId === placeholderFindingId || copyableArgument(findingId)
        ? findingId
        : unprintableMark,
    onSome: (opId) =>
      copyableArgument(findingId)
        ? qualifiedFindingId(opId, findingId)
        : unprintableMark,
  })
