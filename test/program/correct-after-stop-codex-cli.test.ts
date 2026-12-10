// Dogfood-34 ruling 8 through the CLI's `main` with the fake clients, for a
// Codex corrector (F3 of review mxgw1knp-etwsmu): Codex reviews and
// corrects; the review stops (`Unclassified`) with the marker, a
// 400-character, non-uniform reason holding a tab among its first 300
// characters, and two findings; `tl correct --findings <kept file> --waive
// --attest` launches the fake Codex, and the brief it received, the last
// word of its recorded argv, holds the stopped-review paragraph exactly
// once: the reason's first 300 characters, the tab escaped as
// `shownIncompleteReason` escapes it. Counterexamples: a Codex launch that
// drops the reason from the brief it passes on; the whole reason; the tab
// passed on raw.
//
// New behavior: at the base (v0.3.3) `correct` exits 1 with `WrongState`
// and Codex is not launched. It needs no stub.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { stoppedReviewParagraph } from "../../src/format/brief-stopped.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import {
  endToEndMillis,
  fakeCodex,
  script,
} from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  implemented,
  longReason,
  orderedCli,
  review,
} from "./review-incomplete-cli-fixtures.ts"

/** The long reason with a tab at its 100th character. */
const tabbedReason = `${longReason.slice(0, 99)}\t${longReason.slice(100)}`

/** A stopped review's final message with two findings. */
const twoFindings =
  `Two problems so far.\n\nReview incomplete: ${tabbedReason}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** The test's own HOME, which a Codex editing launch needs for scratch. */
const homeOf = (layout: Layout) => {
  const home = `${layout.root}/home`
  if (!existsSync(home)) mkdirSync(home)
  return home
}

/** The fake Codex's argv capture, which each launch rewrites. */
const argvCapture = (layout: Layout) => `${layout.record}/codex-argv`

const codexCorrected = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, {
          clients: { reviewer: Clients.Codex, corrector: Clients.Codex },
        }),
      )
      yield* implemented(layout)
      script(`${layout.bin}/${Clients.Codex}`, fakeCodex)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: twoFindings,
      })
      const stopped = yield* printedAttempt(run)
      expect(stopped.outcome).toEqual(new Unclassified())
      const kept = stopped.handoffPath.replace(
        ".handoff.md",
        ".incomplete-findings.md",
      )
      rmSync(argvCapture(layout), { recursive: false, force: true })
      const words = ["correct", "--findings", kept, "--waive", "--attest"]
      yield* succeeded(layout, words, { env: { HOME: homeOf(layout) } })
      const argv = readFileSync(argvCapture(layout), "utf8")
      const paragraph = stoppedReviewParagraph(tabbedReason)
      expect(paragraph).not.toContain("\t")
      expect(paragraph).not.toContain(longReason.slice(300, 310))
      expect(argv.split(paragraph)).toHaveLength(2)
      expect(argv).not.toContain(tabbedReason.slice(90, 110))
    }),
  )

describe("a Codex correction after a stopped review, through the CLI", () => {
  it.effect(
    "passes the stopped-review paragraph to Codex once, escaped",
    codexCorrected,
    endToEndMillis,
  )
})
