// Dogfood-36 ruling 6, on briefs captured from production-configured
// launches (correction F2): a configuration file is read by production's
// `readConfiguration` and made settings by `wiringOf` and `settingsOf`,
// and a session over those test commands is implemented, reviewed and
// corrected, once under Claude as editor and once under Codex, so each of
// the four editing briefs (Claude's and Codex's, implement and correct) is
// the one the fake client received. With a mixed list (a package-form
// command with an example and a files-form command) each brief holds the
// exact line of each, and the package note once. With only files-form
// commands (one without the key, one naming `"files"`) each brief holds
// 0.3.5's test paragraphs, byte for byte, ending where "What to do" ends,
// and nothing else in it names tl-test; and (review F1 of the
// correction, owner ruling R2) the whole brief, its run-specific values
// written as placeholders, equals byte for byte the committed golden of
// v0.3.5's renderer (brief-035-golden.ts), which needs no git tag or
// history. This file records each render by wrapping
// `src/format/brief.ts`'s two editing renderers; with TL_BRIEF_035_SRC
// set it writes the golden from v0.3.5's renderer and those inputs
// (brief-035-golden.ts names the command). As in
// test-launch-writes.test.ts, every path must lie
// outside `/private/tmp/claude-`, so inside the agent's sandbox these are
// refused before admission; the owner's check runs them. Counterexamples:
// the form lost between the configuration and a correction's or a Codex
// launch's brief; the note on a files-form command; a changed all-files
// brief, in its test paragraphs or in any other section.
//
// The mixed cases are new behavior, no base stub: at the base the decoder
// refuses `passAs` as an unknown key. The all-files cases are a regression
// guard that needs the base stub of `passAs` for `scriptEntry`'s key.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { vi } from "vitest"
import type * as BriefModule from "../../src/format/brief.ts"
import { withIncompleteWork } from "../format/work-incomplete-brief.ts"
import { implement } from "../../src/program/implement.ts"
import {
  occurrences,
  packageNote,
  paragraphs035,
  searchingHeading,
} from "../format/test-brief-035.ts"
import {
  generatingFrom,
  goldenBrief,
  normalized,
  renderedBy,
  writeGoldenBrief,
} from "./brief-035-golden.ts"
import { correctedFrom, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { realStateDir, withTestCommands } from "./test-launch-fixtures.ts"
import {
  goEntry,
  goExample,
  productionCommands,
  scriptEntry,
  unitEntry,
} from "./test-launch-pass-as-fixtures.ts"
import {
  briefOf,
  type Editor,
  editors,
  ownerFindingsIn,
} from "./test-brief-launch-pass-as-fixtures.ts"

/** An editing brief's renderer, by its export's name. */
type Renderer = "implementBrief" | "correctBrief"

/** One render of an editing brief: the renderer, its input and its text. */
interface Render {
  readonly renderer: Renderer
  readonly input: unknown
  readonly text: string
}

// Built in `vi.hoisted`, which runs before the file's imports, so the
// mock's factory can note each render.
const recorder = vi.hoisted(() => {
  /** Every render since the last `forget`, in order. */
  const store: { renders: ReadonlyArray<Render> } = { renders: [] }
  /** Notes one render. */
  const note = (render: Render) => {
    store.renders = [...store.renders, render]
  }
  /** Forgets every render. */
  const forget = () => {
    store.renders = []
  }
  return { store, note, forget }
})

vi.mock("../../src/format/brief.ts", (importOriginal) =>
  importOriginal<typeof BriefModule>().then((module) => ({
    ...module,
    implementBrief: (input: Parameters<typeof module.implementBrief>[0]) => {
      const text = module.implementBrief(input)
      recorder.note({ renderer: "implementBrief", input, text })
      return text
    },
    correctBrief: (input: BriefModule.CorrectBriefInput) => {
      const text = module.correctBrief(input)
      recorder.note({ renderer: "correctBrief", input, text })
      return text
    },
  })),
)

/**
 * Implements, reviews and corrects under `editor` with production's test
 * commands for `entries`; returns the launcher and the implement and
 * correct briefs.
 */
const cycleBriefs = (
  harness: Harness,
  editor: Editor,
  entries: ReadonlyArray<unknown>,
) =>
  Effect.gen(function* () {
    recorder.forget()
    const commands = yield* productionCommands(harness, entries)
    const tested = withTestCommands(harness, { commands })
    yield* opened(tested)
    tested.client.enqueue(editor.implementer)
    yield* implement(tested.context, { waive: editor.waive })
    yield* reviewed(tested)
    const findings = yield* ownerFindingsIn(tested)
    yield* correctedFrom(tested, findings, editor.corrector, {
      waive: editor.waive,
    })
    const launches = harness.client.launches
    expect(launches).toHaveLength(3)
    return {
      launcher: `${realStateDir(harness)}/tl-test.sh`,
      briefs: [briefOf(launches[0]), briefOf(launches[2])],
      sessionId: yield* sessionIdOf(tested),
    }
  })

/** The mixed list's briefs hold each command's exact line and one note. */
const mixedLines = (editor: Editor) => (harness: Harness) =>
  Effect.gen(function* () {
    const { launcher, briefs } = yield* cycleBriefs(harness, editor, [
      goEntry,
      unitEntry,
    ])
    for (const brief of briefs) {
      const lines = brief.split("\n")
      expect(lines).toContain(
        "- `go`: files matching `app/**/*_test.sh`; time limit 60 s; at " +
          "most 2 files per run (maxFiles 2). " +
          `Call: \`${launcher} go <file>...\`; ` +
          `e.g. \`${launcher} go ${goExample}\`. ${packageNote}`,
      )
      expect(lines).toContain(
        "- `unit`: files matching `t/*.sh`; time limit 60 s; at most 1 " +
          `files per run (maxFiles 1). Call: \`${launcher} unit <file>...\``,
      )
      expect(occurrences(brief, packageNote)).toBe(1)
    }
  })

/**
 * When generating, writes as the golden under `key` the text v0.3.5's
 * `renderer` in `src035` writes from the input of this build's last
 * render that gave `brief`, normalized by `normalize`.
 */
const generated = (
  src035: string,
  key: string,
  brief: string,
  renderer: Renderer,
  normalize: (text: string) => string,
) =>
  Effect.gen(function* () {
    const base: unknown = yield* Effect.tryPromise(
      () => import(`${src035}/src/format/brief.ts`),
    )
    const text = Option.getOrElse(
      Option.flatMap(
        Arr.findLast(
          recorder.store.renders,
          (render) => render.renderer === renderer && render.text === brief,
        ),
        (render) => renderedBy(base, renderer, render.input),
      ),
      () => `no ${renderer} render gave this brief`,
    )
    writeGoldenBrief(key, normalize(text))
  })

/**
 * The all-files briefs hold 0.3.5's paragraphs and no other call of the
 * launcher (Codex's denial and waiting rules name `tl-test` as before),
 * and each, normalized, is the golden of v0.3.5's whole brief.
 */
const allFilesParagraphs = (editor: Editor) => (harness: Harness) =>
  Effect.gen(function* () {
    const cycle = yield* cycleBriefs(harness, editor, [unitEntry, scriptEntry])
    const { launcher, briefs, sessionId } = cycle
    const paragraphs = paragraphs035(editor.name, [
      "- `unit`: files matching `t/*.sh`; time limit 60 s; at most 1 " +
        `files per run (maxFiles 1). Call: \`${launcher} unit <file>...\``,
      "- `script`: files matching `s/*.sh`; time limit 30 s; at most 3 " +
        `files per run (maxFiles 3). Call: \`${launcher} script <file>...\``,
    ])
    const block = `\n\n${paragraphs}${searchingHeading}`
    for (const brief of briefs) {
      expect(occurrences(brief, block)).toBe(1)
      expect(brief.replace(block, searchingHeading)).not.toContain(launcher)
      expect(occurrences(brief, packageNote)).toBe(0)
    }
    const normalize = (text: string) => normalized(text, harness, sessionId)
    const [implemented = "", corrected = ""] = briefs
    const pairs = [
      [implemented, "implementBrief"],
      [corrected, "correctBrief"],
    ] as const
    for (const [brief, renderer] of pairs) {
      const key = `${editor.name}-${renderer}`
      if (Option.isSome(generatingFrom)) {
        yield* generated(generatingFrom.value, key, brief, renderer, normalize)
      }
      expect(normalize(brief)).toBe(withIncompleteWork(goldenBrief(key)))
    }
  })

describe("passAs in the briefs of production launches (owner's check)", () => {
  for (const editor of editors) {
    it.effect(
      `${editor.name}'s implement and correct briefs give a mixed list's ` +
        "exact lines",
      () => withHarness(editor.options, mixedLines(editor)),
      repositoryHarnessMillis,
    )
    it.effect(
      `${editor.name}'s implement and correct briefs with only files-form ` +
        "commands hold 0.3.5's test paragraphs and are 0.3.5's whole",
      () => withHarness(editor.options, allFilesParagraphs(editor)),
      repositoryHarnessMillis,
    )
  }
})
