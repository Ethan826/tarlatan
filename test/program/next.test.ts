// `next` through the Program (dogfood-14 owner rulings 1 to 4): the whole
// text for each session it must describe, compared with a golden file in
// test/fixtures/next/ with the harness's directory written `<dir>`, so a
// golden that checked some lines only would not pass; and two verdicts
// carried out, `rounds grant 1` allowed and `overrule` refused outside a
// correction, which then behave as stated. That every verdict is
// `allowed`'s is next-verdicts-holds.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { readFileSync } from "node:fs"
import {
  BackUpToAttempt,
  BackUpToOpen,
  Intended,
} from "../../src/domain/events.ts"
import { type NextReport, placeholderFindingId } from "../../src/domain/next.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Roles } from "../../src/domain/roles.ts"
import { renderNext } from "../../src/format/next.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { next } from "../../src/program/next.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { overrule } from "../../src/program/rulings.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import {
  afterFindings,
  corrected,
  eventsWhere,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened, refusedFor } from "./session-steps.ts"

/** The golden text of scenario `name`. */
const golden = (name: string) =>
  readFileSync(`${import.meta.dirname}/../fixtures/next/${name}.txt`, "utf8")

/** `next` over the harness's status reads, as production runs it. */
const nextOf = (harness: Harness) =>
  next({
    status: harness.status,
    stateDir: harness.dir,
    present: regularFilePresent,
  })

/**
 * The rendered text of `report`, ending in the newline the printer adds, with
 * the harness's directory as `<dir>`.
 */
const textOf = (harness: Harness, report: NextReport) =>
  Str.replaceAll(harness.dir, "<dir>")(`${renderNext(report)}\n`)

/** Asserts that `next` now renders exactly the golden `name`. */
const matchesGolden = (harness: Harness, name: string) =>
  Effect.gen(function* () {
    const report = yield* nextOf(harness)
    expect(textOf(harness, report)).toBe(golden(name))
    return report
  })

/** The attempts of `role` the log intends, in order. */
const intentsOf = (harness: Harness, role: string) =>
  Effect.map(
    eventsWhere(harness, Schema.is(Intended)),
    Arr.filter((intent) => intent.step.role === role),
  )

const noSession = (harness: Harness) =>
  Effect.asVoid(matchesGolden(harness, "no-session"))

const afterImplement = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    yield* matchesGolden(harness, "after-implement")
  })

const heldBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    yield* matchesGolden(harness, "held-back-up")
  })

const afterUnusable = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness, claudeCrash)
    yield* matchesGolden(harness, "after-unusable")
  })

const correctionAwaited = (harness: Harness) =>
  Effect.andThen(
    afterFindings(harness),
    matchesGolden(harness, "correction-awaited"),
  )

const correctionsExhausted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* matchesGolden(harness, "corrections-exhausted")
  })

const backedUpPastReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    const first = yield* Effect.fromOption(
      Arr.head(yield* intentsOf(harness, Roles.Reviewer)),
    )
    yield* backUp(harness.context, {
      target: new BackUpToAttempt({ opId: first.opId }),
      keepCount: false,
      note: "Back to the first review.",
      attest: true,
    })
    yield* matchesGolden(harness, "backed-up-past-review")
  })

/**
 * The verdict `next` shows for the command whose rendered line starts with
 * `words`.
 */
const verdictLine = (harness: Harness, report: NextReport, words: string) =>
  Option.getOrUndefined(
    Arr.findFirst(
      Str.split(textOf(harness, report), "\n"),
      Str.startsWith(`${words}: `),
    ),
  )

const verdictsCarriedOut = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const report = yield* nextOf(harness)
    expect(verdictLine(harness, report, "rounds grant 1")).toBe(
      "rounds grant 1: allowed",
    )
    expect(
      verdictLine(harness, report, `overrule ${placeholderFindingId}`),
    ).toBe(`overrule ${placeholderFindingId}: refused (WrongState)`)
    expect(
      yield* grantRounds(harness.context, { count: 1, note: "One more." }),
    ).toMatchObject({ count: 1 })
    yield* refusedFor(
      harness,
      overrule(harness.context, {
        findingId: placeholderFindingId,
        note: "No.",
        reviewOpId: Option.none(),
      }),
      ["WrongState"],
    )
  })

describe("next over the made-up worktree", () => {
  it.effect("with no open session", () => withHarness({}, noSession))
  it.effect("after implement", () => withHarness({}, afterImplement))
  it.effect(
    "with a held back-up: the held back-up allowed, every other command " +
      "RestoreHeld",
    () => withHarness({}, heldBackUp),
  )
  it.effect("after an unusable attempt", () => withHarness({}, afterUnusable))
  it.effect(
    "shows rounds grant allowed and overrule refused outside a correction, " +
      "and they behave so",
    () => withHarness({}, verdictsCarriedOut),
  )
})

describe("next over a real repository", () => {
  it.effect(
    "while a correction is awaited",
    () => withHarness({ repository: true }, correctionAwaited),
    repositoryHarnessMillis,
  )
  it.effect(
    "with the corrections exhausted",
    () => withHarness({ repository: true }, correctionsExhausted),
    repositoryHarnessMillis,
  )
  it.effect(
    "after a back-up past a later review: the line's attempt and review, " +
      "not the log's last",
    () => withHarness({ repository: true }, backedUpPastReview),
    repositoryHarnessMillis,
  )
})
