// `next`'s `session close --finished` line as close judges it (dogfood-28
// owner ruling 4, an exception for this line to dogfood-14 owner ruling
// 1): the first check with no HEAD, as handoff.ts runs it, then, only
// when that passes, HEAD read as close reads it (`headRead`: the session
// worktree through the pinned runner, status's `readSessionHead`) and
// every rule judged again with it. The read is read-only, runs at most
// once per `next`, and never when an earlier step refused or status runs
// no worktree check (no reader: the command's setup, presumed). A read
// that fails is the line's reason, by the failure's tag.
import { Effect, Option, Schema } from "effect"
import { memberName } from "../domain/member-name.ts"
import {
  JudgedCommand,
  type NextLine,
  NextRefused,
  type NextVerdict,
} from "../domain/next.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../domain/worktree-errors.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import { nextVerdict } from "../features/next.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { isFinishedClose } from "./next-checks.ts"
import type { ReadSessionHead } from "./status-context.ts"

/** What close's HEAD step judges with. */
export interface CloseHeadReads {
  /** The session state status read. */
  readonly state: SessionState
  /** The checks of each command's first check, as `next` built them. */
  readonly checksOf: (command: SessionCommand) => CommandChecks
  /** Close's HEAD read; none where status runs no worktree check. */
  readonly readHead: Option.Option<ReadSessionHead>
}

/** A HEAD read waiting to be judged on the close line `judged`. */
interface PendingRead {
  readonly judged: JudgedCommand
  readonly read: ReturnType<ReadSessionHead>
}

/** The failures of a HEAD read, which the line names by tag. */
const headReadFailures = [GitCommandFailed, GitOutputUndecodable]

/**
 * `lines` with the `close --finished` line judged with close's HEAD (see
 * the module comment); every other line, and a close line its first
 * check refused, as it is.
 */
export const withCloseHead = (
  lines: ReadonlyArray<NextLine>,
  reads: CloseHeadReads,
): Effect.Effect<ReadonlyArray<NextLine>> =>
  Effect.forEach(lines, (line) =>
    Option.match(pendingRead(reads, line), {
      onNone: () => Effect.succeed(line),
      onSome: (pending) => judgedWithHead(reads, pending),
    }),
  )

/**
 * The HEAD read `line` waits on: a judged `close --finished` its first
 * check did not refuse, with a reader and an open session; none otherwise,
 * so nothing is read.
 */
const pendingRead = (
  reads: CloseHeadReads,
  line: NextLine,
): Option.Option<PendingRead> =>
  Option.flatMap(closeAwaitingHead(line), (judged) =>
    Option.map(
      Option.product(reads.readHead, openSessionOf(reads.state)),
      ([readHead, session]): PendingRead => ({
        judged,
        read: readHead(session.opened.worktree),
      }),
    ),
  )

/** `line` when it is `close --finished` and its first check passed. */
const closeAwaitingHead = (line: NextLine): Option.Option<JudgedCommand> =>
  Option.filter(judgedOf(line), awaitsHead)

/** `line` when it judged a command. */
const judgedOf = (line: NextLine): Option.Option<JudgedCommand> =>
  Option.liftPredicate(line, Schema.is(JudgedCommand))

/** Whether `judged` is `close --finished` and its first check passed. */
const awaitsHead = (judged: JudgedCommand): boolean =>
  isFinishedClose(judged.command) && !Schema.is(NextRefused)(judged.verdict)

/** The close line of `pending` judged again with the HEAD it reads. */
const judgedWithHead = (
  reads: CloseHeadReads,
  pending: PendingRead,
): Effect.Effect<NextLine> => {
  const { judged } = pending
  return Effect.map(
    Effect.match(pending.read, {
      onFailure: (failure): NextVerdict =>
        new NextRefused({ refusals: [memberName(headReadFailures, failure)] }),
      onSuccess: (head) =>
        nextVerdict(judged.command, reads.state, {
          ...reads.checksOf(judged.command),
          head: Option.some(head),
        }),
    }),
    (verdict) =>
      new JudgedCommand({
        command: judged.command,
        verdict,
        scheduled: judged.scheduled,
        editor: judged.editor,
      }),
  )
}
