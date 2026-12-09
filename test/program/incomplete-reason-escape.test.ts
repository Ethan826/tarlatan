// F1 of review mxg9f0ct-jywtmg, dogfood-32 ruling 4: the reviewer's
// reason reaches the terminal only escaped. A recognized marker whose
// reason holds a vertical tab, a terminal erase sequence or a backslash is
// shown with its first 300 code points kept, then each character that
// could move the cursor, start a line or reorder the text written as its
// `\u{..}` escape and each backslash doubled (Domain's
// `reversiblyPrintable`). The launch's notice line and `status`'s report
// show the same rendering. Counterexamples: the control characters printed
// verbatim; escaping before taking the 300 code points (an escape counted
// against the limit, or cut in half); status rendering the reason another
// way than the launch.
//
// New behavior, no base stub: at the base `shownIncompleteReason` and
// `incompleteReviewFrom` do not exist, so the file fails at its import.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { TextEncoder } from "node:util"
import { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { BackUpToOpen } from "../../src/domain/session-commands.ts"
import { ReportRecorded } from "../../src/domain/session-events.ts"
import {
  sessionReviewIncompleteLine,
  sessionReviewRecovery,
  shownIncompleteReason,
  taskReviewIncompleteLine,
} from "../../src/format/incomplete-notice.ts"
import {
  incompleteReviewFrom,
  type StoppedHandoff,
} from "../../src/program/status-incomplete-review.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { reported } from "../features/session-fixtures.ts"

/** A reason with a vertical tab, an erase-line sequence and a backslash. */
const hostileReason = "cache\u000bdenied\u001b[2K at C:\\go\u0085 end"

/** How every notice shows {@link hostileReason}. */
const escapedReason = "cache\\u{b}denied\\u{1b}[2K at C:\\\\go\\u{85} end"

/** Whether `text` holds a character a terminal acts on. */
const holdsControl = (text: string) => /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)

describe("the reason shown escaped (F1)", () => {
  it("escapes control characters and doubles backslashes", () => {
    expect(shownIncompleteReason(hostileReason)).toBe(escapedReason)
  })

  it("takes the first 300 code points before escaping", () => {
    const a299 = "a".repeat(299)
    expect(shownIncompleteReason(`${a299}\u001btail`)).toBe(`${a299}\\u{1b}`)
    expect(shownIncompleteReason(`${"a".repeat(300)}\u001b`)).toBe(
      "a".repeat(300),
    )
  })

  it("prints neither launch line with a control character", () => {
    const op = OpId.make("op-review")
    const session = sessionReviewIncompleteLine(
      op,
      hostileReason,
      new BackUpToOpen(),
      Option.none(),
    )
    const task = taskReviewIncompleteLine(
      op,
      hostileReason,
      "/owner/t.md",
      Option.none(),
    )
    const shown = `incomplete: ${escapedReason}. The review left no findings.`
    expect(session).toContain(`${shown} To complete`)
    expect(task).toContain(`${shown} To complete`)
    expect(holdsControl(session)).toBe(false)
    expect(holdsControl(task)).toBe(false)
  })
})

describe("status shows the same rendering (F1)", () => {
  it("escapes the reason it reads from the handoff", () => {
    const message =
      `Review incomplete: ${hostileReason}\n` + "```json\n[]\n```\n"
    const bytes = new TextEncoder().encode(message)
    const base = reported(2, Roles.Reviewer)
    const report = new ReportRecorded({
      sessionId: base.sessionId,
      opId: base.opId,
      role: base.role,
      rawPath: base.rawPath,
      rawSha256: base.rawSha256,
      handoffPath: base.handoffPath,
      handoffSha256: Sha256.make(sha256Of(bytes)),
    })
    const target = new BackUpToOpen()
    const stopped: StoppedHandoff = {
      at: { opId: report.opId, target },
      report,
      read: Result.succeed(bytes),
    }
    const shown = incompleteReviewFrom(Option.some(stopped))
    expect(shown).toEqual(
      Option.some({
        opId: report.opId,
        reason: escapedReason,
        recovery: sessionReviewRecovery(target),
        findingsFile: Option.none(),
      }),
    )
  })
})
