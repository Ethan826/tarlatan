// Owner ruling R3 (dogfood-33), `status`: the incomplete review it shows
// names the file that keeps the findings the stopped review reported,
// `<stateDir>/<sessionId>.<opId>.incomplete-findings.md` beside the
// recorded handoff, when the handoff's findings block decodes with at
// least one finding, the case in which the launch wrote it; none for an
// empty block. Counterexamples: the path missing; a path named for `[]`.
// New behavior.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { TextEncoder } from "node:util"
import { Roles } from "../../src/domain/roles.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { BackUpToOpen } from "../../src/domain/session-commands.ts"
import { ReportRecorded } from "../../src/domain/session-events.ts"
import { sessionReviewRecovery } from "../../src/format/incomplete-notice.ts"
import {
  incompleteReviewFrom,
  type StoppedHandoff,
} from "../../src/program/status-incomplete-review.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { reported } from "../features/session-fixtures.ts"

/** The marker line every message here gives. */
const marker = "Review incomplete: the module cache was read-only"

/** A stopped review's message with two findings. */
const twoFindings =
  `Two problems.\n\n${marker}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** A stopped review's message with an empty block. */
const emptyBlock = `Nothing yet.\n\n${marker}\n` + "```json\n[]\n```\n"

const base = reported(2, Roles.Reviewer)
const target = new BackUpToOpen()

/** The stopped review whose recorded handoff is `message`, read intact. */
const stoppedWith = (message: string): StoppedHandoff => {
  const bytes = new TextEncoder().encode(message)
  const report = new ReportRecorded({
    sessionId: base.sessionId,
    opId: base.opId,
    role: base.role,
    rawPath: base.rawPath,
    rawSha256: base.rawSha256,
    handoffPath: "/state/dir/handoff.md",
    handoffSha256: Sha256.make(sha256Of(bytes)),
  })
  return {
    at: { opId: report.opId, target },
    report,
    read: Result.succeed(bytes),
  }
}

describe("status names the incomplete-findings file (ruling R3)", () => {
  it("names the file beside the handoff for a review with findings", () => {
    expect(incompleteReviewFrom(Option.some(stoppedWith(twoFindings)))).toEqual(
      Option.some({
        opId: base.opId,
        reason: "the module cache was read-only",
        recovery: sessionReviewRecovery(target),
        findingsFile: Option.some(
          `/state/dir/${base.sessionId}.${base.opId}.incomplete-findings.md`,
        ),
      }),
    )
  })

  it("names no file for a review with an empty block", () => {
    expect(incompleteReviewFrom(Option.some(stoppedWith(emptyBlock)))).toEqual(
      Option.some({
        opId: base.opId,
        reason: "the module cache was read-only",
        recovery: sessionReviewRecovery(target),
        findingsFile: Option.none(),
      }),
    )
  })
})
