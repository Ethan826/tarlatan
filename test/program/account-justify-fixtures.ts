// The records `tl account`'s justification reads (dogfood-40b2), for its
// tests: a review's findings, a correction's approval naming the digest of
// its copy, a stopped review's report and handoff, an overrule with its
// ruling, a logged change with a note. The findings and the copies are in
// account-copy-fixtures.ts.
import { Option } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import {
  FindingOverruled,
  FindingsRecorded,
  HandoffApproved,
  ReportRecorded,
  RulingAdded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import { type Revision, RulingId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations, Sha256 } from "../../src/domain/session.ts"
import {
  accountSession,
  atChange,
  atEnd,
  atStart,
  attempt,
  finish,
  intent,
  op,
} from "../features/account-fixtures.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import { inState, stateDir } from "./account-state-files.ts"

/** Review n's recorded findings. */
export const findingsOf = (n: number, findings: ReadonlyArray<Finding>) =>
  new FindingsRecorded({
    sessionId: accountSession,
    reviewOpId: op(n),
    findings,
  })

/**
 * Review n from `start` to `end`, recording `findings`, in production's
 * order: `FindingsRecorded` in batch F, before the end's kept tree.
 */
export const review = (
  n: number,
  start: Revision,
  end: Revision,
  findings: ReadonlyArray<Finding>,
) => [
  intent(n, Roles.Reviewer),
  atStart(n, start),
  finish(n),
  findingsOf(n, findings),
  atEnd(n, end),
]

/** The handoff of review n's findings to a corrector, with `digest`. */
export const approved = (
  n: number,
  tree: Revision,
  digest: Option.Option<Sha256>,
) =>
  new HandoffApproved({
    sessionId: accountSession,
    fromOpId: op(n),
    toRole: Roles.Corrector,
    tree,
    findingsSha256: digest,
    attests: Attestations.QuiescenceAndInspection,
  })

/**
 * Correction n of review `reviewed`, in round `round`, from `start` to
 * `end`, approved with the copy whose bytes are `copy`: its approval right
 * before its intent, as batch I appends them.
 */
export const correction = (
  n: number,
  reviewed: number,
  start: Revision,
  end: Revision,
  round: number,
  copy: Uint8Array,
) => [
  approved(reviewed, start, Option.some(digestOf(copy))),
  ...attempt(n, Roles.Corrector, start, end, round),
]

/** Where review n's handoff is kept. */
export const handoffName = (n: number) => `s-acct.op-${String(n)}.handoff.md`

/**
 * Review n's report, its handoff holding `handoff`, kept in `dir` (the
 * made-up state directory unless given).
 */
export const reportOf = (n: number, handoff: Uint8Array, dir = stateDir) =>
  new ReportRecorded({
    sessionId: accountSession,
    opId: op(n),
    role: Roles.Reviewer,
    rawPath: `${dir}/s-acct.op-${String(n)}.raw.jsonl`,
    rawSha256: digestOf(utf8("")),
    handoffPath: `${dir}/${handoffName(n)}`,
    handoffSha256: digestOf(handoff),
  })

/**
 * Review n from `start` to `end` that its reviewer stopped: its report in
 * batch F, its handoff in `dir`, and no `FindingsRecorded`.
 */
export const stoppedReview = (
  n: number,
  start: Revision,
  end: Revision,
  handoff: Uint8Array,
  dir = stateDir,
) => [
  intent(n, Roles.Reviewer),
  atStart(n, start),
  finish(n),
  reportOf(n, handoff, dir),
  atEnd(n, end),
]

/** A finding as a reviewer's findings block writes it. */
const encodedFinding = (each: Finding) => ({
  id: each.id,
  severity: each.severity,
  ...Option.match(each.file, {
    onNone: () => ({}),
    onSome: (file) => ({ file }),
  }),
  summary: each.summary,
})

/**
 * A stopped review's final message, reporting `findings`, its line before
 * the block `marker` (the incomplete marker unless given).
 */
export const stoppedHandoff = (
  findings: ReadonlyArray<Finding>,
  marker = "Review incomplete: ran out of turns",
) =>
  utf8(
    `I could not finish.\n\n${marker}\n\n` +
      `\`\`\`json\n${JSON.stringify(findings.map(encodedFinding))}\n\`\`\`\n`,
  )

/** The owner's overrule of finding `findingId` of review n, as R`ruling`. */
export const overruled = (
  n: number,
  findingId: string,
  ruling: number,
  text: string,
) => [
  new RulingAdded({
    sessionId: accountSession,
    rulingId: RulingId.make(`R${String(ruling)}`),
    text,
    supersedes: Option.none(),
  }),
  new FindingOverruled({
    sessionId: accountSession,
    reviewOpId: op(n),
    findingId,
    rulingId: RulingId.make(`R${String(ruling)}`),
    note: `note on ${findingId}`,
  }),
]

/** A logged change n from `from` to `to`, its note `note`. */
export const notedChange = (
  n: number,
  from: Revision,
  to: Revision,
  note: string,
) => [
  atChange(n, to),
  new ChangeRecorded({
    sessionId: accountSession,
    opId: op(n),
    by: ChangeAuthors.Owner,
    note,
    from,
    to,
    paths: [],
    patchFile: inState("change.patch"),
    patchDigest: Sha256.make("c".repeat(64)),
  }),
]
