// `overrule` where the state refuses it, and where it appends
// `FindingOverruled` as before (dogfood-55; new behavior). Fact 15: with no
// session open, with an incomplete attempt and under a held restore, a
// bare and a qualified id get the refusals the input domain gives, from the
// command and from `next`'s line, and where the state refuses, no handoff
// is read. Fact 2: on two fresh logs at format 5, an overrule of the
// awaited review's finding by bare id and one by qualified id each append
// `FindingOverruled` and leave the log at 5. Counterexamples: a finding
// looked up where the state refuses; a hold that hides the other refusal;
// the new event used for every overrule.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import {
  FindingOverruled,
  FindingsRecorded,
  Finished,
  LogPosition,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import {
  JudgedCommand,
  type NextLine,
  NextRefused,
  type NextReport,
  NextSummary,
} from "../../src/domain/next.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { overrule } from "../../src/program/rulings.ts"
import {
  accountSession,
  atEnd,
  atStart,
  backUpRequested,
  closed,
  intent,
  op,
} from "../features/account-fixtures.ts"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"
import { handoffName, reportOf } from "./account-justify-fixtures.ts"
import { legacyReview } from "./account-ledger-fixtures.ts"
import { f1, f2 } from "./account-ledger-sessions.ts"
import { implemented, trees } from "./account-trees.ts"
import {
  leftOut,
  leftOutFiles,
  twoBlocks,
} from "./overrule-elsewhere-fixtures.ts"
import { type Files, overruleOver, refusalTags } from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"

/** A legacy review 2, whose findings a lookup would read from its handoff. */
const legacy = [
  ...implemented,
  ...legacyReview(2, trees.implemented, twoBlocks),
]

/** The state directory holding the legacy review's handoff. */
const legacyFiles: Files = { [handoffName(2)]: twoBlocks }

/** The refusals and reads of `overrule` of `F2`, bare or of review 2. */
const refusedOver = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
  reviewOpId: Option.Option<OpId>,
) =>
  Effect.gen(function* () {
    const run = yield* overruleOver(harness, events, files, "F2", reviewOpId)
    expect(run.batches).toEqual([])
    return { tags: refusalTags(run.result), reads: run.reads }
  })

/** The verdict of `next`'s `overrule` line over `events` and `files`. */
const lineVerdict = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
) => Effect.map(nextAfter(harness, events, files), overruleVerdicts)

/** The verdicts of `summary`'s `overrule` lines; none for no summary. */
const overruleVerdicts = (summary: NextReport) => {
  const lines = Schema.is(NextSummary)(summary) ? summary.lines : []
  return lines.filter(isOverruleLine).map(verdictOf)
}

/** `next` over `events` and `files`, as dogfood-54's tests run it. */
const nextAfter = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
) => {
  const made = statusFiles(files)
  return nextOver(ledgerContext(harness, events, made), made)
}

/** Whether a line of `next` is the `overrule` line. */
const isOverruleLine = (line: NextLine): line is JudgedCommand =>
  Schema.is(JudgedCommand)(line) && Schema.is(Overrule)(line.command)

/** A judged line's verdict. */
const verdictOf = (line: JudgedCommand) => line.verdict

/** The refusals and reads of a bare and a qualified `F2` over `events`. */
const bothRefused = (harness: Harness, events: ReadonlyArray<ProjectEvent>) =>
  Effect.all([
    refusedOver(harness, events, legacyFiles, Option.none()),
    refusedOver(harness, events, legacyFiles, Option.some(op(2))),
  ])

const stateRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    const wrong = { tags: ["WrongState"], reads: [] }
    const none = yield* bothRefused(harness, [])
    expect(none).toEqual([wrong, wrong])
    const ended = yield* bothRefused(harness, [...legacy, closed()])
    expect(ended).toEqual([wrong, wrong])
    const incomplete = [...legacy, intent(3, Roles.Corrector, 1)]
    const busy = yield* bothRefused(harness, incomplete)
    expect(busy).toEqual([wrong, wrong])
    const refusedLine = new NextRefused({ refusals: ["WrongState"] })
    const noneLine = yield* lineVerdict(harness, [], {})
    expect(noneLine).toEqual([refusedLine])
    const busyLine = yield* lineVerdict(harness, incomplete, legacyFiles)
    expect(busyLine).toEqual([refusedLine])
  })

const heldRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    const held = [...leftOut, backUpRequested(1, trees.implemented)]
    const bare = yield* refusedOver(harness, held, leftOutFiles, Option.none())
    expect(bare.tags).toEqual(["RestoreHeld", "WrongState"])
    const named = Option.some(op(2))
    const open = yield* refusedOver(harness, held, leftOutFiles, named)
    expect(open.tags).toEqual(["RestoreHeld"])
    const files = leftOutFiles
    const unknown = yield* overruleOver(harness, held, files, "F9", named)
    const unknownTags = refusalTags(unknown.result)
    expect(unknownTags).toEqual(["RestoreHeld", "FindingNotListed"])
    const line = yield* lineVerdict(harness, held, leftOutFiles)
    expect(line).toEqual([new NextRefused({ refusals: ["RestoreHeld"] })])
  })

/** Review 2 asking for changes on F1 and F2, awaiting its correction. */
const asked = [
  ...implemented,
  intent(2, Roles.Reviewer),
  atStart(2, trees.implemented),
  new Finished({ opId: op(2), outcome: new ChangesRequested(), endedAt: 1 }),
  reportOf(2, twoBlocks),
  new FindingsRecorded({
    sessionId: accountSession,
    reviewOpId: op(2),
    findings: [f1, f2],
  }),
  atEnd(2, trees.implemented),
]

/** `overrule F2` on a fresh real log at format 5, named or bare. */
const atFormatFive = (harness: Harness, reviewOpId: Option.Option<OpId>) =>
  Effect.gen(function* () {
    const { log } = harness.context.capabilities
    const path = `${harness.dir}/log.sqlite`
    const before = yield* log.readFrom(LogPosition.make(0))
    const at = before.at(-1)?.position ?? LogPosition.make(0)
    yield* log.append(at, asked)
    yield* setVersion(path, 5)
    const appended = yield* overrule(harness.context, {
      findingId: "F2",
      reviewOpId,
      note: "Not a defect.",
    })
    expect(Schema.is(FindingOverruled)(appended)).toBe(true)
    expect(appended).toMatchObject({ reviewOpId: op(2), findingId: "F2" })
    expect(yield* versionOf(path)).toBe(5)
  })

/** Fact 2 by bare id. */
const bareAtFive = (harness: Harness) => atFormatFive(harness, Option.none())

/** Fact 2 by qualified id. */
const namedAtFive = (harness: Harness) =>
  atFormatFive(harness, Option.some(op(2)))

describe("overrule where the state decides", () => {
  // Fact 15.
  it.effect("refuses with WrongState alone outside an allowing state", () =>
    withHarness({}, stateRefusals),
  )
  it.effect("lists RestoreHeld beside the command's other refusals", () =>
    withHarness({}, heldRefusals),
  )

  // Fact 2.
  it.effect("appends FindingOverruled by bare id at format 5", () =>
    withHarness({}, bareAtFive),
  )
  it.effect("appends FindingOverruled by qualified id at format 5", () =>
    withHarness({}, namedAtFive),
  )
})
