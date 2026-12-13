// Review mxmc2wsl-utz8dk F3 (owner ruling R6 F3): `correct` compares a
// findings file's headings with the headings the draft publishes, in their
// UTF-8 form. A finding whose id holds a lone surrogate (JSON may escape
// one) is written to the draft as U+FFFD, so its unedited draft passes; and
// a second finding whose id holds a literal U+FFFD there renders the same
// line on disk, which then heads neither finding.
// Counterexamples: headings compared before encoding, so the unedited
// draft fails its own finding, and the shared heading is taken as the
// literal U+FFFD finding's alone.
//
// New behavior: at the base `publishedHeadings` does not exist (stub: it
// gives an empty list). "passes the unedited draft" fails at its
// `toEqual(Option.none())`, and "refuses the heading both findings
// publish" at its first `toEqual` (the published headings).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import type { Finding } from "../../src/domain/findings.ts"
import { OpId } from "../../src/domain/ids.ts"
import * as judgedFile from "../../src/features/findings-file-judged.ts"
import { findingsFileParts } from "../../src/format/findings-file.ts"
import { renderFindingsDraft } from "../../src/format/findings.ts"
import { utf8Bytes } from "../../src/program/client-output.ts"
import { publishedHeadings } from "../../src/program/findings-file.ts"
import { lenientUtf8 } from "../../src/runtime/child-output.ts"

const reviewOpId = OpId.make("op-review-2")

/** A finding whose id ends in a lone high surrogate. */
const loneSurrogate: Finding = {
  id: "F\uD800",
  severity: "major",
  file: Option.none(),
  summary: "A lone surrogate.",
}

/** A finding whose id ends in U+FFFD itself. */
const replacement: Finding = { ...loneSurrogate, id: "F�" }

/** The heading both publish. */
const shared = "## op-review-2:F� (major)"

/** The draft of `findings` as published: its UTF-8 bytes, read back. */
const publishedDraft = (findings: ReadonlyArray<Finding>) =>
  Effect.map(utf8Bytes(renderFindingsDraft(reviewOpId, findings)), lenientUtf8)

/** The violation of `text` against the headings `findings` publish. */
const judged = (text: string, findings: ReadonlyArray<Finding>) =>
  Effect.map(
    publishedHeadings({ reviewOpId, answerable: findings }),
    (headings) =>
      judgedFile.findingsFileViolation(findingsFileParts(text), headings),
  )

describe("correct compares headings as the draft publishes them", () => {
  it.effect("passes the unedited draft of a lone-surrogate id", () =>
    Effect.gen(function* () {
      const draft = yield* publishedDraft([loneSurrogate])
      expect(draft).toContain(`\n${shared}\n`)
      expect(yield* judged(draft, [loneSurrogate])).toEqual(Option.none())
    }),
  )

  it.effect("refuses the heading both findings publish", () =>
    Effect.gen(function* () {
      const findings = [loneSurrogate, replacement]
      const answerable = { reviewOpId, answerable: findings }
      expect(yield* publishedHeadings(answerable)).toEqual([shared, shared])
      const text = `# Findings\n\n${shared}\n\nFix it.\n`
      expect(yield* judged(text, findings)).toEqual(
        Option.some({
          line: 3,
          reason:
            `line 3: \`${shared}\` heads more than one finding ` +
            "of the review corrected",
        }),
      )
    }),
  )
})
