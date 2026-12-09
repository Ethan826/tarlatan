// Whether Codex ended a run because it does not offer the configured
// model (dogfood-31 ruling 6): the launch then prints a line naming the
// model and the fix, after its result. The recorded outcome is unchanged
// (`Unclassified`, as classification gives it), so the log format is too;
// `ModelRefused` as an outcome is a v0.4 candidate. The signal is Format's
// reading of each failure message, never the model's prose or an item;
// which failure ended the run is decided here (review mxfj0i23 F2).
import { Array as Arr, Match, Option } from "effect"
import type { CodexFailure } from "../domain/codex-failure.ts"
import { codexRanCleanly } from "./codex-clean-run.ts"
import type {
  AttemptExit,
  ClaudeDecoded,
  CodexDecoded,
} from "./step-outcome.ts"

/**
 * Whether the run whose decoded stream is `client` and whose leader ended
 * with `exit` was ended by Codex refusing the model: a Codex stream whose
 * {@link terminalFailure} reports it, which did not end cleanly (a
 * matching `error` that Codex recovered from, with a completed turn and
 * exit 0, is not one), and which reports no usage limit (`RateLimited`
 * ranks first). A run ended by a signal is `Crashed`, not this. Claude's
 * run never is.
 */
export const modelRefused = (
  client: ClaudeDecoded | CodexDecoded,
  exit: AttemptExit,
): boolean =>
  Match.value(client).pipe(
    Match.tag("ClaudeDecoded", () => false),
    Match.tag("CodexDecoded", (codex) => codexModelRefused(codex, exit)),
    Match.exhaustive,
  )

/**
 * The failure that ended a Codex run, from its failures in stream order:
 * the last `turn.failed` that carries a message, else the last `error`.
 * A refusal in an earlier `error` is not why the run ended when a later
 * `turn.failed` names another cause (dogfood-31 task finding F1); a
 * `turn.failed` with no message, or a blank one (Format's
 * `carriesMessage`), names none, so the `error` before it decides (review
 * mxfj0i23 F1, review mxfjxt04 F1).
 */
export const terminalFailure = (
  failures: ReadonlyArray<CodexFailure>,
): Option.Option<CodexFailure> =>
  Option.orElse(Arr.findLast(failures, explainedTurnFailure), () =>
    Arr.findLast(failures, (failure) => !failure.endsTurn),
  )

/** A `turn.failed` that names its cause. */
const explainedTurnFailure = (failure: CodexFailure) =>
  failure.endsTurn && failure.carriesMessage

/** {@link modelRefused} for a Codex stream. */
const codexModelRefused = (codex: CodexDecoded, exit: AttemptExit) =>
  Option.isNone(exit.signal) &&
  Option.exists(terminalFailure(codex.failures), (end) => end.modelRefused) &&
  !codex.usageLimitReported &&
  !codexRanCleanly(codex, exit)
