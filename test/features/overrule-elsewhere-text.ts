// The text of a generated overrule elsewhere (review my6mm57i-qdhfyb F2,
// dogfood-56 ruling 16): the ruling `overrule` writes, `overruleText` of
// the finding as the review's last record or its handoff reported it,
// with the owner's note, so the property's logs are ones the command
// writes. Apart from overrule-elsewhere-history.ts so that module stays
// within its length.
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import { FindingsRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { overruleText } from "../../src/features/rulings.ts"
import type { History } from "./finding-ledger-history.ts"

/** The owner's note on every generated overrule elsewhere. */
export const elsewhereNote = "answered elsewhere"

/**
 * The text `overrule` writes after `events` of `history` for finding
 * `findingId` of review `reviewOpId`.
 */
export const overruleTextOf = (
  history: History,
  events: ReadonlyArray<ProjectEvent>,
  chosen: { readonly reviewOpId: OpId; readonly findingId: string },
): string => {
  const recorded = Arr.findLast(
    events.filter(Schema.is(FindingsRecorded)),
    (each) => each.reviewOpId === chosen.reviewOpId,
  )
  const findings = Option.match(recorded, {
    onSome: (each) => each.findings,
    onNone: () => history.handoffs.get(chosen.reviewOpId)?.findings ?? [],
  })
  return Option.match(
    Arr.findFirst(findings, (finding) => finding.id === chosen.findingId),
    {
      onNone: () => expect.unreachable("the ledger lists a read finding"),
      onSome: (finding) =>
        overruleText(chosen.reviewOpId, finding, elsewhereNote),
    },
  )
}
