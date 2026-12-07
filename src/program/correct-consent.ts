// What a correction reads before its launch and the consent events of its
// batch I (correct.ts), apart so the corrector's plan stays within its
// length.
import { Option } from "effect"
import { HandoffApproved, ReviewChecked } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import { Attestations, type Sha256 } from "../domain/session.ts"
import type {
  AwaitingHandoff,
  OpenSession,
  SessionAttempt,
} from "../domain/session-state.ts"

/** What a correction reads before its launch is prepared. */
export interface CorrectionInputs {
  readonly tree: Revision
  readonly review: AwaitingHandoff
  readonly reviewedTree: Revision
  readonly findings: { readonly text: string; readonly sha256: Sha256 }
  readonly edit: SessionAttempt
}

/**
 * Batch I's consent events: the review checked and the handoff approved,
 * with the owner's findings file's hash.
 */
export const consentOf = (session: OpenSession, inputs: CorrectionInputs) => [
  new ReviewChecked({
    sessionId: session.opened.sessionId,
    reviewOpId: inputs.review.opId,
    reviewedTree: inputs.reviewedTree,
    currentTree: inputs.tree,
  }),
  new HandoffApproved({
    sessionId: session.opened.sessionId,
    fromOpId: inputs.review.opId,
    toRole: Roles.Corrector,
    tree: inputs.tree,
    findingsSha256: Option.some(inputs.findings.sha256),
    attests: Attestations.QuiescenceAndInspection,
  }),
]
