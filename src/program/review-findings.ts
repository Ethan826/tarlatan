// A review's findings: decoding the block of its final message, and
//  publishing them as the session's findings draft; apart from the plan
//  because a back-up republishes a recorded review's findings too.
import { Effect, Option, Result, String } from "effect"
import { type Findings, MalformedFindings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { decodeFindingsBlock, renderFindingsDraft } from "../format/findings.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { utf8Bytes } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"

/** Why the findings of a final message that is not UTF-8 are malformed. */
const notUtf8Reason = "the final message is not valid UTF-8"

/** What the findings of a review that said it stopped are malformed for. */
const incompleteLead = "the reviewer marked the review incomplete: "

/**
 * Publishes review `opId`'s findings draft when the final message's findings
 * decode.
 */
export const publishDraft = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
  handoff: string,
) =>
  Option.match(Option.flatMap(findingsOf(handoff), Result.getSuccess), {
    onNone: () => Effect.void,
    onSome: (findings) =>
      publishFindingsDraft(context, session, opId, findings),
  })

/**
 * Publishes `findings` of review `reviewOpId`, rendered for the owner to
 * edit with their qualified ids (dogfood-14 owner ruling 7), as the
 * session's draft at {@link findingsDraftPath}, replacing any draft there:
 * a review whose findings decode publishes its own, and a back-up to a
 * review puts that review's recorded findings back, under its own op
 * (v0.2.0 design, "Back-up").
 */
export const publishFindingsDraft = (
  context: SessionContext,
  session: OpenSession,
  reviewOpId: OpId,
  findings: Findings,
): Effect.Effect<void, StateFileFailed> =>
  Effect.flatMap(
    utf8Bytes(renderFindingsDraft(reviewOpId, findings)),
    (bytes) =>
      Effect.asVoid(
        context.capabilities.stateFiles.publish(
          findingsDraftPath(context.settings.stateDir, session),
          bytes,
        ),
      ),
  )

/**
 * The session's findings draft, which each review that decodes its
 * findings publishes: `<stateDir>/<sessionId>.findings-draft.md`.
 */
export const findingsDraftPath = (stateDir: string, session: OpenSession) =>
  `${stateDir}/${session.opened.sessionId}.findings-draft.md`

/**
 * The findings block of a final message that may not be UTF-8: a final
 * message whose bytes are not UTF-8 has malformed findings, which makes
 * the review `Unclassified` (review finding R04).
 */
export const findingsOfMessage = (handoff: Option.Option<string>) =>
  Option.match(handoff, { onNone: notUtf8Findings, onSome: findingsOf })

/**
 * The findings block of a final message; none when there was no message to
 * read. A message holding the marker `Review incomplete: <reason>` outside
 * a fence and a quote has malformed findings whatever its block holds, so
 * a stopped review is `Unclassified`, records no findings and publishes no
 * draft (dogfood-26 ruling 11; review-incomplete.ts).
 */
export const findingsOf = (handoff: string) =>
  String.isEmpty(handoff)
    ? Option.none()
    : Option.some(blockOrIncomplete(handoff))

/** A non-empty final message's block, or its marker's malformed findings. */
const blockOrIncomplete = (handoff: string) =>
  Option.match(incompleteReason(handoff), {
    onNone: () => decodeFindingsBlock(handoff),
    onSome: incompleteFindings,
  })

/** The findings of a review that said it stopped, for `reason`. */
const incompleteFindings = (reason: string) =>
  Result.fail(new MalformedFindings({ reason: `${incompleteLead}${reason}` }))

/** The findings of a final message that is not UTF-8. */
export const notUtf8Findings = () =>
  Option.some(Result.fail(new MalformedFindings({ reason: notUtf8Reason })))
