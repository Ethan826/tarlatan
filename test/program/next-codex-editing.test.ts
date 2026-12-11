// `next` judges a Codex editing step by the Codex editor's own checks
// (Codex editing design, "The pin" and "Lifting the refusal"): under a
// Codex policy, `implement`'s line is judged by Codex's pin and holds, and
// refused with `CodexPinUnverified` when the configured Codex pin is not
// the verified editing version, and with `CodexLoginMissing` when the
// Codex home holds no login; with both in order it carries neither. With a
// test command naming `writablePaths`, `implement` and `correct` are both
// refused with `WritablePathsNeedClaude`, as the launches are (review
// finding R3 of 2026-12-08). Both lines name the scheduled editor, as the
// review line names its reviewer, in the text and as `editor` in the JSON
// (review finding R4).
// Counterexample: a Codex `implement` shown allowed that the command would
// refuse.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { rmSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextRefused } from "../../src/domain/next.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import {
  Correct,
  Implement,
  type SessionCommand,
} from "../../src/domain/session.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { renderNext } from "../../src/format/next.ts"
import { codexOnlyClients } from "./codex-editing-fixtures.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { encodedLine, isReviewLine } from "./recorded-policy-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/**
 * The refusal tags of the line of the command `isCommand` picks, none when
 * it is allowed.
 */
const lineRefusals = (
  harness: Harness,
  context: StatusContext,
  isCommand: (command: SessionCommand) => boolean,
) =>
  Effect.map(summaryOver(harness, context), (summary) =>
    Option.getOrElse(
      Option.flatMap(
        Arr.findFirst(
          Arr.filter(summary.lines, Schema.is(JudgedCommand)),
          (line) => isCommand(line.command),
        ),
        (line) =>
          Schema.is(NextRefused)(line.verdict)
            ? Option.some(line.verdict.refusals)
            : Option.some<ReadonlyArray<string>>([]),
      ),
      (): ReadonlyArray<string> => ["no such line"],
    ),
  )

/** The refusal tags of `implement`'s line, none when it is allowed. */
const implementRefusals = (harness: Harness, context: StatusContext) =>
  lineRefusals(harness, context, Schema.is(Implement))

/** `harness.status` with a test command that names `writablePaths`. */
const writing = (harness: Harness): StatusContext => ({
  ...harness.status,
  settings: {
    ...harness.status.settings,
    testCommands: [
      {
        name: "unit",
        command: ["bun", "test"],
        files: ["test/**/*.test.ts"],
        env: {},
        timeLimitSeconds: 300,
        maxFiles: 4,
        passAs: TestArgumentForms.Files,
        writablePaths: ["/home/owner/.cache/x"],
      },
    ],
  },
})

const judgesWritablePaths = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const tag = "WritablePathsNeedClaude"
    expect(yield* implementRefusals(harness, harness.status)).not.toContain(tag)
    expect(yield* implementRefusals(harness, writing(harness))).toEqual([tag])
    expect(
      yield* lineRefusals(harness, writing(harness), Schema.is(Correct)),
    ).toContain(tag)
  })

/** `harness.status` with the Codex pin `codex`. */
const pinned = (harness: Harness, codex: string): StatusContext => ({
  ...harness.status,
  settings: {
    ...harness.status.settings,
    pins: { ...harness.status.settings.pins, [Clients.Codex]: codex },
  },
})

const judgesCodexChecks = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const ready = yield* implementRefusals(harness, harness.status)
    expect(ready).not.toContain("CodexPinUnverified")
    expect(ready).not.toContain("CodexLoginMissing")
    const unverified = yield* implementRefusals(
      harness,
      pinned(harness, "codex-cli 0.171.0"),
    )
    expect(unverified).toContain("CodexPinUnverified")
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
    expect(yield* implementRefusals(harness, harness.status)).toContain(
      "CodexLoginMissing",
    )
  })

/** The lines of `next`'s text that start with `word` and a space. */
const linesOf = (text: string, word: string) =>
  Arr.filter(text.split("\n"), (line) => line.startsWith(`${word} `))

const labelsEditors = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const summary = yield* summaryOver(harness, harness.status)
    const text = renderNext(summary)
    expect(linesOf(text, "implement")).toEqual(["implement (codex): allowed"])
    expect(linesOf(text, "correct")).toEqual([
      "correct (codex): refused (WrongState)",
    ])
    const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
    const editing = Arr.filter(
      judged,
      (line) =>
        Schema.is(Implement)(line.command) || Schema.is(Correct)(line.command),
    )
    expect(Arr.map(editing, encodedLine)).toEqual([
      expect.objectContaining({ editor: Clients.Codex }),
      expect.objectContaining({ editor: Clients.Codex }),
    ])
    const review = Arr.map(Arr.filter(judged, isReviewLine), encodedLine)
    expect(review).toHaveLength(1)
    expect(review[0]).not.toHaveProperty("editor")
  })

describe("next for a Codex editor", () => {
  it.effect("labels the implement and correct lines with the editor", () =>
    withHarness({ clients: codexOnlyClients }, labelsEditors),
  )
  it.effect("judges implement by the Codex editor's checks", () =>
    withHarness({ clients: codexOnlyClients }, judgesCodexChecks),
  )
  it.effect(
    "refuses implement and correct when a test command names " +
      "writablePaths (D5)",
    () => withHarness({ clients: codexOnlyClients }, judgesWritablePaths),
  )
})
