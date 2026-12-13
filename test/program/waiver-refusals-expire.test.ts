// The one-attempt waiver rule against every kind of stop (design
// "Waivers"; review items B15 and R01). A launch attempt that a
// deliberate refusal stops before `Intended` expires every armed waiver:
// a changed task file, a task that is not UTF-8, an unreadable or a
// malformed findings file (dogfood-40a ruling 2), an unsafe profile path,
// a refused check command, refused attribute sources and a snapshot
// preflight refusal, as well as the rules' own refusals. A storage
// failure or a crash expires nothing, so the retry after batch W still
// launches with its waiver.

// The one-attempt waiver rule against kinds of stop (design "Waivers";
// review items B15 and R01). A launch attempt that a deliberate refusal
// stops before `Intended` expires every armed waiver: a changed task file,
// a task that is not UTF-8, an unreadable findings file, `* text` attribute
// sources and a snapshot preflight refusal.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import { AttributeSourcesRefused } from "../../src/domain/attributes.ts"
import { Clients } from "../../src/domain/clients.ts"
import { SessionOpened } from "../../src/domain/events.ts"
import { FindingsFileMalformed } from "../../src/domain/findings-file.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import * as preflight from "../../src/domain/snapshot-preflight.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import {
  FileNotUtf8,
  FindingsFileUnreadable,
  TaskFileChanged,
} from "../../src/program/session-errors.ts"
import { afterFindings, afterImplement } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { armed, expiresWaiver } from "./waiver-refusals-fixtures.ts"

/** The open session's recorded task copy. */
const taskCopyOf = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events: ReadonlyArray<ProjectEvent>) =>
    Effect.fromOption(
      Option.map(
        Arr.findLast(events, Schema.is(SessionOpened)),
        (event) => event.taskPath,
      ),
    ),
  )

/** `review` without `--waive`, attested. */
const reviewNow = (harness: Harness) =>
  review(harness.context, { waive: false, attest: true })

/** Creates a FIFO at `path`. */
const makeFifo = (path: string) => {
  expect(
    spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" }).status,
  ).toBe(0)
}

const changedTask = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    writeFileSync(yield* taskCopyOf(harness), "Something else.\n")
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      implement(harness.context, { waive: false }),
      Schema.is(TaskFileChanged),
    )
  })

const taskNotUtf8 = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, new Uint8Array([0x41, 0xff, 0x0a]))
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      implement(harness.context, { waive: false }),
      Schema.is(FileNotUtf8),
    )
  })

const textAttributes = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* armed(harness, Clients.Codex)
    writeFileSync(`${harness.worktree.path}/.gitattributes`, "* text\n")
    yield* expiresWaiver(
      harness,
      Clients.Codex,
      reviewNow(harness),
      Schema.is(AttributeSourcesRefused),
    )
  })

const preflightRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* armed(harness, Clients.Codex)
    makeFifo(`${harness.worktree.path}/pipe`)
    yield* expiresWaiver(
      harness,
      Clients.Codex,
      reviewNow(harness),
      Schema.is(preflight.SnapshotPreflightRefused),
    )
  })

const findingsMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* armed(harness, Clients.Claude)
    const missing = correct(harness.context, {
      findingsFile: `${harness.dir}/absent.md`,
      waive: false,
      attest: true,
    })
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      missing,
      Schema.is(FindingsFileUnreadable),
    )
  })

/**
 * A findings file that breaks the contract (dogfood-40a ruling 2): a
 * refusal of the owner's file, as a missing one is, so it expires the
 * armed waiver too. New behavior: at the base the file is taken and the
 * correction launches, so `expiresWaiver`'s `failsWith` fails.
 */
const findingsMalformed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* armed(harness, Clients.Claude)
    const findingsFile = `${harness.dir}/free-form.md`
    writeFileSync(findingsFile, "Fix F1. Do not edit docs/progress.md.\n")
    const malformed = correct(harness.context, {
      findingsFile,
      waive: false,
      attest: true,
    })
    yield* expiresWaiver(
      harness,
      Clients.Claude,
      malformed,
      Schema.is(FindingsFileMalformed),
    )
  })

describe(
  "a deliberate refusal before Intended " + "expires every armed waiver",
  () => {
    it.effect("a changed task file, with Claude's waiver armed", () =>
      withHarness({}, changedTask),
    )
    it.effect("a task that is not UTF-8, with Claude's waiver armed", () =>
      withHarness({}, taskNotUtf8),
    )
    it.effect(
      "`* text` added before review, with Codex's waiver armed",
      () => withHarness({ repository: true }, textAttributes),
      repositoryHarnessMillis,
    )
    it.effect(
      "a snapshot preflight refusal, with Codex's waiver armed",
      () => withHarness({ repository: true }, preflightRefused),
      repositoryHarnessMillis,
    )
    it.effect(
      "an unreadable findings file, with Claude's waiver armed",
      () => withHarness({ repository: true }, findingsMissing),
      repositoryHarnessMillis,
    )
    it.effect(
      "a malformed findings file, with Claude's waiver armed",
      () => withHarness({ repository: true }, findingsMalformed),
      repositoryHarnessMillis,
    )
  },
)
