// Attempt classification (plan "Outcomes and usable attempts", AC6;
// design E6 and "Classification"): an attempt's outcome comes from the
// leader's exit and the decoded client events, never from the client's
// prose, because exit codes alone do not tell the outcomes apart. A
// reviewer's verdict comes from its decoded findings block (decision P8).
//
// Features may not import Format, so the decoded input is named here by
// the fields classification reads. Claude's result has the shape of
// format/claude.ts `ClaudeResult`, which Program passes as it is. For
// Codex, Format answers whether the events report a completed turn or a
// failure, so no Codex wire tag is written here (review item M05). Every
// stream line that Format found malformed is carried here too: not JSON,
// not an event object, or an outcome-bearing event that did not decode
// (review item B13). One such line makes the attempt `Unclassified`.
//
// A Claude run cut off by the usage limit is `RateLimited` with the
// windows the last `rate_limit_event` before its result rejected; the
// rule is in usage-limit-cutoff.ts (dogfood-13). A Codex run whose
// failure reports its usage limit, as Format reads it, is `RateLimited`
// with no window (dogfood-25 owner ruling 11). No evidence yet shows how either
// client reports a failed login or a denied permission, so `AuthFailed`
// and `PermissionDenied` are never produced here; such an attempt is
// `Unclassified`. Each of these is unusable (decision P11): the session
// may not go on from it, and the owner closes the session or backs up
// past it (dogfood-8c).
import {
  Array as Arr,
  Data,
  Match,
  Option,
  pipe,
  Result,
  Schema,
  String,
} from "effect"
import type { CodexFailure } from "../domain/codex-failure.ts"
import type {
  Findings,
  MalformedFindings,
  NoFindingsBlock,
} from "../domain/findings.ts"
import {
  ChangesRequested,
  Crashed,
  MaxTurns,
  RateLimited,
  Success,
  Unclassified,
  type StepOutcome,
} from "../domain/outcomes.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { Window } from "../domain/window.ts"
import {
  type ClaudeResultFields,
  isUsageLimitCutoff,
} from "./usage-limit-cutoff.ts"
import { roleVerdict } from "./role-verdict.ts"
import { codexRanCleanly } from "./codex-clean-run.ts"

/**
 * How the leader process ended: its exit code, or the signal that ended
 * it. Both are absent when the runtime could read neither.
 */
export interface AttemptExit {
  readonly code: Option.Option<number>
  readonly signal: Option.Option<string>
}

/**
 * A Claude attempt's decoded stream-json output: its last `result`
 * event, absent when the stream held none, why each malformed line is
 * malformed, and the windows the last `rate_limit_event` before the last
 * `result` rejected (empty when none did).
 */
export class ClaudeDecoded extends Data.TaggedClass("ClaudeDecoded")<{
  readonly result: Option.Option<ClaudeResultFields>
  readonly malformed: ReadonlyArray<string>
  readonly rejectedWindows: ReadonlyArray<Window>
}> {}

/**
 * A Codex attempt's decoded `--json` output: whether any event reports a
 * completed turn, whether any reports a failed turn (`turn.failed`; an
 * `error` event does not, since Codex emits one for a retried error too:
 * owner, D13 of 2026-12-07), whether an `error` or a `turn.failed`
 * reports the usage limit, each failure event in order, for whether
 * Codex refused the model (dogfood-31 ruling 6; no outcome reads it), and
 * why each malformed line is malformed.
 */
export class CodexDecoded extends Data.TaggedClass("CodexDecoded")<{
  readonly turnCompleted: boolean
  readonly turnFailed: boolean
  readonly usageLimitReported: boolean
  readonly failures: ReadonlyArray<CodexFailure>
  readonly malformed: ReadonlyArray<string>
}> {}

/**
 * The findings block decoded from a final message, or why it did not decode.
 */
export type DecodedFindings = Result.Result<
  Findings,
  NoFindingsBlock | MalformedFindings
>

/**
 * What Program decoded from one attempt: the client's events and, for a
 * reviewer, `decodeFindingsBlock` of its final message (absent when there
 * was no final message to read), or `MalformedFindings` whatever its block
 * holds when the message holds the `Review incomplete:` marker outside a
 * fence or a quote (dogfood-26 ruling 11), so the review is
 * `Unclassified`. Other roles' findings are not read. Editing plans decode
 * whether the handoff holds `Work incomplete:` (dogfood-45); absence of
 * that fact means no marker was reported. It is never persisted.
 */
export interface DecodedAttempt {
  readonly client: ClaudeDecoded | CodexDecoded
  readonly findings: Option.Option<DecodedFindings>
  readonly workIncomplete?: boolean
}

/** The client's own verdict: it ran cleanly, or this outcome. */
type ClientVerdict = Option.Option<StepOutcome>

/** Claude's `result` subtype for a run that completed. */
const claudeSuccessSubtype = "success"

/** Claude's `result` subtype for a run stopped at its turn limit. */
const claudeMaxTurnsSubtype = "error_max_turns"

/** A clean run: classification goes on to the role's verdict. */
const clean: ClientVerdict = Option.none()

/**
 * Classifies one attempt of `role`. A leader ended by a signal is
 * `Crashed` with that signal (an empty signal name is `Unclassified`).
 * Otherwise a malformed stream line makes it `Unclassified`, and then
 * the client's events decide: a Claude result that reports the usage
 * limit is `RateLimited` with the rejected windows, whatever its subtype
 * and the exit code, as is a Codex failure that reports it, with none;
 * Claude's `error_max_turns` result
 * is `MaxTurns`; a run is clean only with exit code 0 and, for Claude, a
 * `success` result with `is_error` false, or for Codex, a completed turn
 * and no `turn.failed`, whatever `error` events it holds (D13); anything
 * else is `Unclassified`.
 * A clean run is `Success`, except for a reviewer, whose findings decide:
 * an empty list is `Success`, a non-empty one `ChangesRequested`, and an
 * absent or malformed block `Unclassified`. For editors this is the
 * verdict before the protected-path check and incomplete-work decision.
 */
export const classifyAttempt = (
  role: Role,
  exit: AttemptExit,
  decoded: DecodedAttempt,
): StepOutcome =>
  Option.match(exit.signal, {
    onSome: crashedBy,
    onNone: () =>
      pipe(
        clientVerdict(decoded.client, exit),
        Option.getOrElse(() => roleVerdict(role, decoded.findings)),
      ),
  })

/**
 * Whether `outcome` lets the session go on after an attempt of `role`
 * (plan "Outcomes and usable attempts"): `Success` for an implementer or
 * corrector; `Success` or `ChangesRequested` for a reviewer. Every other
 * outcome allows only `ruling add`, `rounds grant`, `back-up` and
 * `close --abandoned` (decision P11; `ruling add` since v0.2.0,
 * dogfood-6b; `rounds grant` since dogfood-7; `back-up` since
 * dogfood-8c, to `open` or another target among the session's back-up
 * targets, never the unusable attempt itself).
 */
export const usable = (role: Role, outcome: StepOutcome): boolean =>
  Schema.is(Success)(outcome) ||
  (role === Roles.Reviewer && Schema.is(ChangesRequested)(outcome))

/** A run that ended with `outcome`, whatever the role. */
const endedWith = (outcome: StepOutcome): ClientVerdict => Option.some(outcome)

/**
 * A signal ends the run as `Crashed`; a signal with no name is unclassified.
 */
const crashedBy = (signal: string): StepOutcome =>
  String.isEmpty(signal) ? new Unclassified() : new Crashed({ signal })

/**
 * The client's verdict from its decoded events and the exit code; any malformed
 * line is unclassified.
 */
const clientVerdict = (
  client: ClaudeDecoded | CodexDecoded,
  exit: AttemptExit,
): ClientVerdict =>
  Arr.isReadonlyArrayNonEmpty(client.malformed)
    ? endedWith(new Unclassified())
    : Match.value(client).pipe(
        Match.tag("ClaudeDecoded", (claude) => claudeVerdict(claude, exit)),
        Match.tag("CodexDecoded", (codex) => codexVerdict(codex, exit)),
        Match.exhaustive,
      )

/**
 * Claude: a usage-limit cutoff is `RateLimited` with the rejected windows,
 * whatever the subtype and exit code; then max turns; then a clean
 * success result with exit 0; else unclassified.
 */
const claudeVerdict = (
  claude: ClaudeDecoded,
  exit: AttemptExit,
): ClientVerdict =>
  Option.match(claude.result, {
    onNone: () => endedWith(new Unclassified()),
    onSome: (result) =>
      isUsageLimitCutoff(result)
        ? endedWith(new RateLimited({ windows: claude.rejectedWindows }))
        : claudeResultVerdict(result, exit),
  })

/** Claude's verdict from a result that is not a usage-limit cutoff. */
const claudeResultVerdict = (
  result: ClaudeResultFields,
  exit: AttemptExit,
): ClientVerdict =>
  result.subtype === claudeMaxTurnsSubtype
    ? endedWith(new MaxTurns())
    : cleanIf(isClaudeSuccess(result) && exitedZero(exit))

/**
 * Codex: a failure that reports the usage limit is `RateLimited` with no
 * window, since the event names none (dogfood-25 owner ruling 11); then a
 * completed turn, no failed turn and exit 0, as Codex's own exit rule
 * reads a retried `error` (D13); else unclassified.
 */
const codexVerdict = (codex: CodexDecoded, exit: AttemptExit): ClientVerdict =>
  codex.usageLimitReported
    ? endedWith(new RateLimited({ windows: Arr.empty() }))
    : cleanIf(codexRanCleanly(codex, exit))

/** Clean when `ranCleanly`, otherwise `Unclassified`. */
const cleanIf = (ranCleanly: boolean): ClientVerdict =>
  ranCleanly ? clean : endedWith(new Unclassified())

/** A `success` result that says it is not an error. */
const isClaudeSuccess = (result: ClaudeResultFields): boolean =>
  result.subtype === claudeSuccessSubtype && result.is_error === false

/** Whether the leader exited with code 0. */
const exitedZero = (exit: AttemptExit): boolean => Option.contains(exit.code, 0)
