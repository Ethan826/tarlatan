// What `close --finished` prints and `status` shows of the changes logged
// since the review (dogfood-25 owner rulings 6 and 7). Close prints one JSON
// document: the `SessionClosed` encoding with one more key,
// `postReviewChanges`, each change's `opId`, `by`, `note`, `paths` and
// `patchDigest` in this order; a change logged before the review is left
// out; with none, as in every session from before this release, the list is
// empty. `status` lists the same changes in `report.state.session`, still
// after a back-up to the review, while `report.changes` keeps every change;
// encoded, the session ends with `postReviewChanges` and `postReviewTrees`
// (`{ opId, from, to }`), each field in order (owner ruling R4).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { FinishedClose } from "../../src/program/close-batch.ts"
import { status } from "../../src/program/status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  eventsWhere,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { changed, changeNote } from "./change-steps.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { encodedState } from "./schedule-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Writes `text` to the tracked `greeting.txt`, then logs it. */
const editLogged = (harness: Harness, text: string) =>
  Effect.suspend(() => {
    writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
    return changed(harness)
  })

/** One change as close prints it, indented as a list item. */
const shownJson = (change: ChangeRecorded) =>
  "    {\n" +
  `      "opId": "${change.opId}",\n` +
  `      "by": "${ChangeAuthors.Owner}",\n` +
  `      "note": "${changeNote}",\n` +
  '      "paths": [\n' +
  "        {\n" +
  '          "path": "greeting.txt",\n' +
  `          "status": "${PathChangeStatuses.Modified}"\n` +
  "        }\n" +
  "      ],\n" +
  `      "patchDigest": "${change.patchDigest}"\n` +
  "    }"

/** The close's document for `sessionId` and the changes `items` show. */
const closeJson = (sessionId: string, items: string) =>
  "{\n" +
  '  "_tag": "SessionClosed",\n' +
  `  "sessionId": "${sessionId}",\n` +
  `  "how": "${CloseKinds.Finished}",\n` +
  '  "note": "done",\n' +
  `  "attests": "${Attestations.QuiescenceAndInspection}",\n` +
  `  "postReviewChanges": ${items}\n` +
  "}"

/** The log's `ChangeRecorded` events in order. */
const changesLogged = (harness: Harness) =>
  eventsWhere(harness, Schema.is(ChangeRecorded))

const twoAfterOneBefore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* editLogged(harness, "Before the review.\n")
    yield* reviewed(harness, codexReviewClean)
    yield* editLogged(harness, "First after.\n")
    yield* editLogged(harness, "Second after.\n")
    const [, first, second] = yield* changesLogged(harness)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(
      closeJson(
        yield* sessionIdOf(harness),
        "[\n" +
          `${shownJson(first ?? expect.unreachable())},\n` +
          `${shownJson(second ?? expect.unreachable())}\n` +
          "  ]",
      ),
    )
  })

const noChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(closeJson(yield* sessionIdOf(harness), "[]"))
  })

/**
 * The end of the encoded session `status` prints for `change`, the one
 * post-review change, as compact JSON: `postReviewChanges` and then
 * `postReviewTrees`, each with its exact fields in order, then the
 * session's `checks`, here none, closing the session (owner ruling R4 of
 * dogfood-25; finding F2 of review mxdic9te-yoa92j; dogfood-26 ruling 8).
 */
const shownKeys = (change: ChangeRecorded) =>
  `"postReviewChanges":[{"opId":${JSON.stringify(change.opId)},` +
  `"by":${JSON.stringify(ChangeAuthors.Owner)},` +
  `"note":${JSON.stringify(changeNote)},` +
  `"paths":[{"path":"greeting.txt",` +
  `"status":${JSON.stringify(PathChangeStatuses.Modified)}}],` +
  `"patchDigest":${JSON.stringify(change.patchDigest)}}],` +
  `"postReviewTrees":[{"opId":${JSON.stringify(change.opId)},` +
  `"from":${JSON.stringify(change.from)},` +
  `"to":${JSON.stringify(change.to)}}],"checks":{}}`

const listedAfterBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const logged = yield* editLogged(harness, "Fixed by the owner.\n")
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* backedUpTo(harness, toAttemptOf(review))
    const report = yield* status(harness.status)
    const change = Option.getOrUndefined(
      Arr.last(yield* changesLogged(harness)),
    )
    expect(report.state).toMatchObject({
      session: {
        postReviewChanges: [
          {
            opId: logged.opId,
            by: ChangeAuthors.Owner,
            note: changeNote,
            paths: [
              { path: "greeting.txt", status: PathChangeStatuses.Modified },
            ],
            patchDigest: change?.patchDigest,
          },
        ],
      },
    })
    expect(report.changes).toEqual([{ change, patchIntact: true }])
    expect(JSON.stringify(yield* encodedState(harness))).toContain(
      shownKeys(change ?? expect.unreachable()),
    )
  })

describe("the changes since the review, shown (dogfood-25)", () => {
  it.effect(
    "close prints the two post-review changes, not the one before",
    () => withHarness({ repository: true }, twoAfterOneBefore),
    repositoryHarnessMillis,
  )
  it.effect(
    "close prints an empty list with no change",
    () => withHarness({ repository: true }, noChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "status still lists the change and its trees after a back-up to the review",
    () => withHarness({ repository: true }, listedAfterBackUp),
    repositoryHarnessMillis,
  )
})
