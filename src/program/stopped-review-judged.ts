// The fact of a stopped review's handoff, judged from its bytes read
// intact (dogfood-34 rulings 1 and 4): the marker by `incompleteReason`
// and the findings by `reportedFindings`, as the notice judges them.
// Apart from stopped-review-observed.ts, which reads the bytes, so each
// stays short.
import { Option } from "effect"
import type { OpenSession } from "../domain/session-state.ts"
import { latestBackUpTarget } from "../features/review-stopped.ts"
import {
  NotStoppedReview,
  type StoppedReviewFact,
  StoppedWithFindings,
  StoppedWithoutFindings,
} from "../features/stopped-review-fact.ts"
import { sessionReviewRecovery } from "../format/incomplete-notice.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { reportedFindings } from "./review-incomplete-findings.ts"

/**
 * The fact of a stopped review's handoff `bytes` in `session`: no marker
 * outside fences and quotes (bytes that are not UTF-8 included) is
 * `NotStoppedReview`; the marker with at least one finding is
 * `StoppedWithFindings`; the marker without is `StoppedWithoutFindings`,
 * with the back-up to the latest of the session's back-up targets, the
 * step before the review, as `status` gives it.
 */
export const stoppedFactOfBytes = (
  session: OpenSession,
  bytes: Uint8Array,
): StoppedReviewFact =>
  Option.match(strictUtf8(bytes), {
    onNone: () => new NotStoppedReview(),
    onSome: (text) =>
      Option.match(incompleteReason(text), {
        onNone: () => new NotStoppedReview(),
        onSome: (reason) => stopFact(session, text, reason),
      }),
  })

/** The fact of a marked handoff `text` with the reviewer's `reason`. */
const stopFact = (
  session: OpenSession,
  text: string,
  reason: string,
): StoppedReviewFact =>
  Option.match(reportedFindings(text), {
    onNone: () =>
      new StoppedWithoutFindings({
        recovery: sessionReviewRecovery(
          latestBackUpTarget(session.backUpTargets),
        ),
      }),
    onSome: (findings) => new StoppedWithFindings({ reason, findings }),
  })
