// When a Codex run ended cleanly (Codex editing design, D13), in one place
// so classification (step-outcome.ts) and the refused-model judgment
// (model-refused.ts) read the same rule.
import { Option } from "effect"

/** What the clean-run rule reads of a decoded Codex stream. */
export interface CodexTurns {
  readonly turnCompleted: boolean
  readonly turnFailed: boolean
}

/**
 * Whether a Codex run ended cleanly: a completed turn, no `turn.failed`,
 * and exit code 0, whatever `error` events the stream holds, as Codex's
 * own exit rule reads a retried error (D13).
 */
export const codexRanCleanly = (
  codex: CodexTurns,
  exit: { readonly code: Option.Option<number> },
): boolean =>
  codex.turnCompleted && !codex.turnFailed && Option.contains(exit.code, 0)
