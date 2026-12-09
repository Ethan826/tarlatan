// Owner ruling R5 (dogfood-33), part 2: `status` names the incomplete
// review's findings file only when a regular file, not a link, is at that
// path; otherwise it names none and still shows the review. Through the
// CLI's `main`, a Codex session review stopped with two findings, its
// handoff intact: with the file there, `status` names it; with the file
// removed, none; with a link to a regular file in its place, none. And the
// step apart from its wiring, with the presence answered by a stand-in.
// Counterexamples: `status` naming a path where nothing is; a link
// followed. New behavior: before R5, `status` names the path from the
// handoff alone, so the removed and linked cases fail.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Formatter, Option, Schema } from "effect"
import { renameSync, symlinkSync, unlinkSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  type IncompleteReviewShown,
  presentFindingsFile,
} from "../../src/program/status-incomplete-review.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  implemented,
  orderedCli,
  review,
} from "./review-incomplete-cli-fixtures.ts"

/** A stopped review's final message with two findings. */
const twoFindings =
  "Two problems so far.\n\n" +
  "Review incomplete: the module cache was read-only\n" +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** `status`'s printed report with the incomplete review's op and file. */
const PrintedFile = Schema.Struct({
  report: Schema.Struct({
    incompleteReview: Schema.Struct({
      value: Schema.Struct({
        opId: Schema.String,
        findingsFile: Schema.Unknown,
      }),
    }),
  }),
})

/** `file` as `status` prints it, parsed. */
const printedFile = (file: Option.Option<string>) =>
  Effect.map(
    Schema.encodeEffect(Schema.Option(Schema.String))(file),
    (encoded): unknown => JSON.parse(Formatter.formatJson(encoded)),
  )

/** The op and the findings file a fresh `status` shows. */
const statusShows = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const printed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedFile),
    )(run.out.join("\n"))
    return printed.report.incompleteReview.value
  })

/** Runs a Codex session review that stops with two findings. */
const stoppedWithFindings = (layout: Layout) =>
  Effect.gen(function* () {
    writeConfig(
      layout,
      configOf(layout, { clients: { reviewer: Clients.Codex } }),
    )
    yield* implemented(layout)
    const run = yield* orderedCli(layout, review, {
      FAKE_MESSAGE: twoFindings,
    })
    const recorded = yield* printedAttempt(run)
    const path = recorded.handoffPath.replace(
      ".handoff.md",
      ".incomplete-findings.md",
    )
    return { opId: recorded.opId, path }
  })

/**
 * `status` after `change` to the file: it names the file when
 * `expectFile`, and none otherwise.
 */
const shownAfter =
  (change: (path: string) => void, expectFile: boolean) => () =>
    withLayout((layout) =>
      Effect.gen(function* () {
        const stopped = yield* stoppedWithFindings(layout)
        change(stopped.path)
        const shown = yield* statusShows(layout)
        const file = Option.liftPredicate(stopped.path, () => expectFile)
        expect(shown).toEqual({
          opId: stopped.opId,
          findingsFile: yield* printedFile(file),
        })
      }),
    )

/** Leaves the file as the launch wrote it. */
const unchanged = () => undefined

/** Puts a link to the moved file in its place. */
const linked = (path: string) => {
  renameSync(path, `${path}.moved`)
  symlinkSync(`${path}.moved`, path)
}

/** A shown incomplete review naming `file`, or none when `file` is none. */
const shownWith = (file: Option.Option<string>): IncompleteReviewShown =>
  Option.some({
    opId: OpId.make("op-1"),
    reason: "r",
    recovery: "tl back-up",
    findingsFile: file,
  })

/** A stand-in presence that answers `answer` and keeps each path asked. */
const presence = (answer: boolean, asked: Array<string>) => (path: string) =>
  Effect.sync(() => {
    asked.push(path)
    return answer
  })

describe("status names a findings file only when one is there (R5)", () => {
  it.effect(
    "names the file the launch wrote",
    shownAfter(unchanged, true),
    endToEndMillis,
  )
  it.effect(
    "names none with the file removed",
    shownAfter(unlinkSync, false),
    endToEndMillis,
  )
  it.effect(
    "names none with a link in the file's place",
    shownAfter(linked, false),
    endToEndMillis,
  )

  it.effect("keeps the file a regular file is at, asking once", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const shown = shownWith(Option.some("/s/f.md"))
      expect(yield* presentFindingsFile(presence(true, asked))(shown)).toEqual(
        shown,
      )
      expect(asked).toEqual(["/s/f.md"])
    }),
  )
  it.effect("names none when no regular file is there", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const shown = shownWith(Option.some("/s/f.md"))
      expect(yield* presentFindingsFile(presence(false, asked))(shown)).toEqual(
        shownWith(Option.none()),
      )
      expect(asked).toEqual(["/s/f.md"])
    }),
  )
  it.effect("asks nothing for no review or no file", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const none = shownWith(Option.none())
      expect(yield* presentFindingsFile(presence(true, asked))(none)).toEqual(
        none,
      )
      expect(
        yield* presentFindingsFile(presence(true, asked))(Option.none()),
      ).toEqual(Option.none())
      expect(asked).toEqual([])
    }),
  )
})
