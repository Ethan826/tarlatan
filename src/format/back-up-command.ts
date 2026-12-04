// The owner's `back-up` command as the command line spells it (dogfood-8c
// owner ruling 3, dogfood-13 owner ruling 4): its target is `open` or an
// operation id. The facade's parser reads the same word for the open, so
// the spelling status writes and the spelling the parser reads are one.
import { Match } from "effect"
import type {
  RateLimitedAttempt,
  RateLimitedReport,
} from "../domain/rate-limited-attempt.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"

/**
 * The word that names the session's open as a back-up's target on the command
 * line; it never names an attempt.
 */
export const openTargetWord = "open"

/**
 * The owner's command that backs up to `target`, with the note left for
 * the owner to write: `back-up <open | opId> --note <reason> --attest`.
 */
export const backUpCommand = (target: BackUpTarget): string =>
  `back-up ${targetWord(target)} --note <reason> --attest`

/**
 * A rate-limited attempt as status shows it: its target rendered as the
 * {@link backUpCommand} to it.
 */
export const rateLimitedReport = (
  attempt: RateLimitedAttempt,
): RateLimitedReport => ({
  opId: attempt.opId,
  role: attempt.role,
  windows: attempt.windows,
  backUp: backUpCommand(attempt.target),
})

/**
 * How the command line names `target`: the open's word, or the attempt's
 * operation id.
 */
const targetWord = (target: BackUpTarget): string =>
  Match.value(target).pipe(
    Match.tag("BackUpToOpen", () => openTargetWord),
    Match.tag("BackUpToAttempt", (attempt) => attempt.opId),
    Match.exhaustive,
  )
