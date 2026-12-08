// The owner's findings file for `correct`: its published copy, named by
// its own hash, and the text and digest the correction records.
import { Effect } from "effect"
import { Sha256 } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { strictText } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"
import { FindingsFileUnreadable } from "./session-errors.ts"

/**
 * Why a findings file whose bytes are not UTF-8 is unreadable (review finding
 * R04).
 */
const findingsNotUtf8 = "not valid UTF-8"

/** Why a findings file that is not there is unreadable. */
const findingsMissing = "no file at this path"

/**
 * The path of the published copy of findings whose bytes hash to `sha256`:
 * `<sessionId>.<reviewOpId>.<sha256>.findings.md`. Named by its own hash,
 * each distinct findings file given for a review keeps its own copy, so a
 * correction retried with other findings (dogfood-8b) never replaces the
 * bytes an earlier `HandoffApproved` recorded (task review finding F3).
 */
export const findingsCopyPath = (
  stateDir: string,
  sessionId: string,
  reviewOpId: string,
  sha256: string,
) => `${stateDir}/${sessionId}.${reviewOpId}.${sha256}.findings.md`

/**
 * The owner's findings file, read and decoded: its text, its SHA-256, and
 * the publication of its copy at {@link findingsCopyPath}, which the
 * caller runs once the brief is known to fit, so a refused correction
 * publishes nothing (dogfood-26 ruling 9). A missing file or bytes that
 * are not UTF-8 are `FindingsFileUnreadable`, a refusal; a read that fails
 * for any other reason keeps its own `StateFileFailed`, a failure (review
 * item R01).
 */
export const ownerFindings = (
  context: SessionContext,
  session: OpenSession,
  reviewOpId: string,
  path: string,
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const read = yield* stateFiles.readIfPresent(path)
    const bytes = yield* Effect.fromOption(
      read,
      () => new FindingsFileUnreadable({ path, reason: findingsMissing }),
    )
    const sha256 = Sha256.make(sha256Of(bytes))
    const copy = findingsCopyPath(
      context.settings.stateDir,
      session.opened.sessionId,
      reviewOpId,
      sha256,
    )
    const text = yield* Effect.mapError(
      strictText(path, bytes),
      () => new FindingsFileUnreadable({ path, reason: findingsNotUtf8 }),
    )
    return { text, sha256, publish: stateFiles.publish(copy, bytes) }
  })
