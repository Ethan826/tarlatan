// Which findings a correction may answer under the findings file contract.
import { Array as Arr, Option } from "effect"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { recordedFindings } from "./rulings.ts"
import {
  type StoppedReviewFact,
  stoppedWithFindings,
} from "./stopped-review-fact.ts"

/**
 * The findings a correction of review `reviewOpId` may answer: after a
 * review its reviewer stopped with findings (dogfood-34), those its
 * handoff reported at its recorded digest, as the fact `stopped` holds
 * them, never the kept file's; otherwise those the review recorded in its
 * `FindingsRecorded`, none when it recorded none.
 */
export const answerableFindings = (
  session: OpenSession,
  reviewOpId: OpId,
  stopped: Option.Option<StoppedReviewFact>,
): Findings =>
  Option.match(Option.filter(stopped, stoppedWithFindings), {
    onNone: () =>
      Option.getOrElse(recordedFindings(session, reviewOpId), () =>
        Arr.empty(),
      ),
    onSome: (fact) => fact.findings,
  })
