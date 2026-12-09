// One failure event of a Codex `--json` stream, as Format reads it and
// Features judges it (dogfood-31 ruling 6; review mxfj0i23 F2): Format
// answers what the event is and what its message says, in stream order,
// and Features decides which failure ended the run.

/**
 * A Codex failure event: whether it is a `turn.failed` (otherwise an
 * `error` event), whether it carries a failure message (an `error`'s
 * `message`, a `turn.failed`'s `error.message`, not empty or blank), and
 * whether that message
 * reports that Codex does not offer the model to this login.
 */
export interface CodexFailure {
  readonly endsTurn: boolean
  readonly carriesMessage: boolean
  readonly modelRefused: boolean
}
