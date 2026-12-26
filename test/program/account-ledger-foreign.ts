// Events of another session that name the selected session's review op-2,
// for the tests that `tl account`'s section "Findings" reads only the
// selected session's events (dogfood-53, owner rulings R4 and R6).
import { Option } from "effect"
import {
  FindingOverruled,
  FindingsRecorded,
  HandoffApproved,
  ReportRecorded,
  RulingAdded,
} from "../../src/domain/events.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations, SessionId } from "../../src/domain/session.ts"
import { op } from "../features/account-fixtures.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import { f2 } from "./account-ledger-sessions.ts"
import { stateDir } from "./account-state-files.ts"
import { trees } from "./account-trees.ts"

/** Another session, which the selected one's events never name. */
const other = SessionId.make("s-other")

/** A ruling of the other session, and its overrule of op-2's F1. */
export const foreignOverrule = [
  new RulingAdded({
    sessionId: other,
    rulingId: RulingId.make("R9"),
    text: "not ours",
    supersedes: Option.none(),
  }),
  new FindingOverruled({
    sessionId: other,
    reviewOpId: op(2),
    findingId: "F1",
    rulingId: RulingId.make("R9"),
    note: "foreign",
  }),
]

/** A record of the other session naming op-2, with F2 alone. */
export const foreignFindings = new FindingsRecorded({
  sessionId: other,
  reviewOpId: op(2),
  findings: [f2],
})

/**
 * An approval of the other session naming op-2 and handing on `copy`, as
 * it would stand right before correction 3's intent.
 */
export const foreignApproval = (copy: Uint8Array) =>
  new HandoffApproved({
    sessionId: other,
    fromOpId: op(2),
    toRole: Roles.Corrector,
    tree: trees.implemented,
    findingsSha256: Option.some(digestOf(copy)),
    attests: Attestations.QuiescenceAndInspection,
  })

/** Where the other session's handoff for op-2 is kept. */
export const foreignHandoffName = "s-other.op-2.handoff.md"

/** A report of the other session naming op-2, its handoff `handoff`. */
export const foreignReport = (handoff: Uint8Array) =>
  new ReportRecorded({
    sessionId: other,
    opId: op(2),
    role: Roles.Reviewer,
    rawPath: `${stateDir}/s-other.op-2.raw.jsonl`,
    rawSha256: digestOf(utf8("")),
    handoffPath: `${stateDir}/${foreignHandoffName}`,
    handoffSha256: digestOf(handoff),
  })
