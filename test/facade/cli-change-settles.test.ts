// `tl change --settles` through the CLI's `main` over the production
// composition (dogfood-56 fact 1, coordinator ruling R8 (6)): after a
// review that raised F1 and F2 on `greeting.txt`, a hand edit of that file
// logged with `--settles` for F2 and then F1 exits 0 and prints the
// change with `settled` holding both qualified ids in the order given; the
// log then ends with the change's `ChangeRecorded` and one
// `FindingSettled` per finding in that order, and is at format 6. A
// `--settles` without `--evidence` is a usage error: exit 2, stdout empty,
// nothing appended. Counterexamples: the ids printed in another order or
// not at all; a usage error that reaches the log.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  ChangeRecorded,
  FindingSettled,
  FindingsRecorded,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { versionOf } from "../runtime/store-version-fixtures.ts"

/** The reviewer's final message: F1 and F2, both on `greeting.txt`. */
const reviewMessage =
  "Two problems.\n\n```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "file": "greeting.txt:1", ' +
  '"summary": "The greeting lacks a stop."}]\n' +
  "```\n"

/** Codex on every round, as the fake reviewer answers. */
const codexEveryRound = { clients: { reviewer: Clients.Codex } }

/** The printed change, as far as this test reads it. */
const Printed = Schema.fromJsonString(
  Schema.Struct({
    _tag: Schema.Literal("ChangeLogged"),
    opId: Schema.String,
    settled: Schema.Array(Schema.String),
  }),
)

/** What the last three appended events must be, in order. */
const lastThree = [
  Schema.is(ChangeRecorded),
  Schema.is(FindingSettled),
  Schema.is(FindingSettled),
]

/** A session whose review raised F1 and F2; the review's op. */
const raised = (layout: Layout) =>
  Effect.gen(function* () {
    writeConfig(layout, configOf(layout, codexEveryRound))
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    yield* succeeded(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout, { env: { FAKE_MESSAGE: reviewMessage } }),
    )
    const recorded = Arr.findLast(
      yield* loggedEvents(layout),
      Schema.is(FindingsRecorded),
    )
    return yield* Effect.fromOption(
      Option.map(recorded, (each) => each.reviewOpId),
    )
  })

/** `change --by coordinator` with `extra` words after its note. */
const changeWith = (layout: Layout, extra: ReadonlyArray<string>) =>
  cli(layout, [
    "change",
    "--by",
    "coordinator",
    "--note",
    "Named Ada.",
    ...extra,
  ])

/** The events appended after the first `count` of `events`. */
const after = (events: ReadonlyArray<ProjectEvent>, count: number) =>
  events.slice(count)

const settledThroughMain = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const reviewOpId = yield* raised(layout)
      writeFileSync(`${layout.supervisor}/greeting.txt`, "Hello, Ada.\n")
      const before = (yield* loggedEvents(layout)).length
      const ids = [`${reviewOpId}:F2`, `${reviewOpId}:F1`]
      const unpaired = yield* changeWith(layout, ["--settles", ids[0] ?? ""])
      expect([unpaired.status, unpaired.out]).toEqual([2, []])
      expect((yield* loggedEvents(layout)).length).toBe(before)
      const run = yield* changeWith(layout, [
        ...ids.flatMap((id) => ["--settles", id]),
        "--evidence",
        "The greeting names Ada and ends with a stop.",
      ])
      expect([run.status, run.err]).toEqual([0, []])
      const printed = yield* Schema.decodeUnknownEffect(Printed)(
        run.out.join("\n"),
      )
      expect(printed.settled).toEqual(ids)
      const appended = after(yield* loggedEvents(layout), before)
      const last = appended.slice(-3)
      expect(lastThree.map((is, index) => is(last[index]))).toEqual([
        true,
        true,
        true,
      ])
      const settled = appended.filter(Schema.is(FindingSettled))
      expect(settled.map((each) => each.findingId)).toEqual(["F2", "F1"])
      expect(settled.map((each) => each.changeOpId)).toEqual([
        printed.opId,
        printed.opId,
      ])
      const change = Arr.findFirst(appended, Schema.is(ChangeRecorded))
      expect(Option.map(change, (each) => each.opId)).toEqual(
        Option.some(printed.opId),
      )
      expect(yield* versionOf(`${layout.state}/log.sqlite`)).toBe(6)
    }),
  )

describe("tl change --settles through the CLI", () => {
  it.effect(
    "exits 0, prints the settled ids in order, and raises the log to 6",
    settledThroughMain,
    endToEndMillis,
  )
})
