// Client selection's three events (dogfood-23 owner ruling 3), as the tests
// of their format, their round trip and the log's raise use them.
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  ClientChosen,
  GateWaived,
  ReviewScoped,
} from "../../src/domain/client-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { SessionId } from "../../src/domain/session.ts"

export const sessionId = SessionId.make("s-1")
export const sinceTree = Revision.make("a".repeat(40))

/** A Claude review since the last one, where Codex whole was scheduled. */
export const clientChosen = new ClientChosen({
  sessionId,
  opId: OpId.make("op-8"),
  scheduled: {
    client: Clients.Codex,
    scope: Option.some(ReviewScopes.Whole),
  },
  chosen: {
    client: Clients.Claude,
    scope: Option.some(ReviewScopes.SinceLast),
  },
  reason: "Codex is near its window's end",
})

/** That review's scope: since the tree `sinceTree`. */
export const scopedSinceLast = new ReviewScoped({
  sessionId,
  opId: OpId.make("op-8"),
  scope: ReviewScopes.SinceLast,
  sinceTree: Option.some(sinceTree),
})

/** A whole-tree review's scope. */
export const scopedWhole = new ReviewScoped({
  sessionId,
  opId: OpId.make("op-9"),
  scope: ReviewScopes.Whole,
  sinceTree: Option.none(),
})

/** A close that waived the gate. */
export const gateWaived = new GateWaived({
  sessionId,
  note: "Codex is out of quota",
})
