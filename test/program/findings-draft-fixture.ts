// The one shared helper for a findings file in the draft's shape
// (dogfood-40a ruling 5): the draft `tl` renders for the last review the
// log recorded findings for, read from the session harness's log or from a
// production layout's, with the owner's free text, when a test gives one,
// under `## Owner's notes` after the findings. A test that drove `correct`
// with a free-form file keeps its text and its assertions this way.
import { Array as Arr, Effect, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { FindingsRecorded } from "../../src/domain/events.ts"
import { ownerNotesHeading } from "../../src/domain/findings-file.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { renderFindingsDraft } from "../../src/format/findings.ts"
import type { Layout } from "./production-harness-layout.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import { eventsOf } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"

/** The last `FindingsRecorded` of `events`, rendered as the draft. */
export const draftOfEvents = (events: ReadonlyArray<ProjectEvent>) =>
  Effect.map(
    Effect.fromOption(Arr.findLast(events, Schema.is(FindingsRecorded))),
    (recorded) => renderFindingsDraft(recorded.reviewOpId, recorded.findings),
  )

/** `draft` with `notes` as its last section, `## Owner's notes`. */
export const withNotes = (draft: string, notes: string) =>
  `${draft}\n${ownerNotesHeading}\n\n${notes}`

/**
 * The owner's edit of the draft of a review with F2 then F1 (the
 * two-findings fixture): F2's section deleted, and the line
 * `Keep this one.` added to F1's. The scoped-review tests gave
 * `- F1: ... Keep this one.` before.
 */
export const onlyF1Of = (draft: string) =>
  `# Findings\n\n${draft.slice(startOfF1(draft))}Keep this one.\n`

/** The same draft with F1's section deleted: F2's alone. */
export const onlyF2Of = (draft: string) => draft.slice(0, startOfF1(draft))

/** Where F1's section begins in that draft, after F2's. */
const startOfF1 = (draft: string) =>
  draft.indexOf("\n## ", draft.indexOf(":F2")) + 1

/** The draft of the harness's last review that recorded findings. */
export const recordedDraft = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), draftOfEvents)

/**
 * Writes the harness's recorded draft, with `notes` as the owner's notes
 * when given, to `path`, and gives `path`.
 */
export const draftFileAt = (harness: Harness, path: string, notes?: string) =>
  Effect.map(recordedDraft(harness), (draft) => {
    writeFileSync(path, notes === undefined ? draft : withNotes(draft, notes))
    return path
  })

/**
 * Writes the draft of the production layout's last review that recorded
 * findings, with `notes` as the owner's notes when given, to `path`, and
 * gives `path`.
 */
export const productionDraftAt = (
  layout: Layout,
  path: string,
  notes?: string,
) =>
  Effect.map(Effect.flatMap(loggedEvents(layout), draftOfEvents), (draft) => {
    writeFileSync(path, notes === undefined ? draft : withNotes(draft, notes))
    return path
  })
