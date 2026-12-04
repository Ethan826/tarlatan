// `next` lists `task review <task file>` first (dogfood-17 owner ruling 6),
// followed since dogfood-18 by `task ruling add` (next-task-ruling.test.ts),
// judged by the `TaskReview` rules with Codex as its client: allowed with
// no session and with one open, refused under a held restore, and refused
// with `PinMismatch` when Codex's pin mismatches while Claude's matches,
// which a verdict judged with Claude's pin would allow.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients, type Client } from "../../src/domain/clients.ts"
import { BackUpToOpen } from "../../src/domain/events.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextRefused,
  NextSummary,
} from "../../src/domain/next.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Implement } from "../../src/domain/session.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import { renderNext } from "../../src/format/next.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { next } from "../../src/program/next.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** `next`'s summary over `context`. */
const summaryOver = (
  harness: Harness,
  context: StatusContext = harness.status,
) =>
  Effect.flatMap(
    next({
      status: context,
      stateDir: harness.dir,
      present: regularFilePresent,
    }),
    (report) =>
      Effect.fromOption(Option.liftPredicate(report, Schema.is(NextSummary))),
  )

/** The verdict of the first judged line whose command `guard` accepts. */
const verdictOf = (
  summary: NextSummary,
  guard: (command: unknown) => boolean,
) =>
  Option.map(
    Arr.findFirst(Arr.filter(summary.lines, Schema.is(JudgedCommand)), (line) =>
      guard(line.command),
    ),
    (line) => line.verdict,
  )

const firstAndAllowedWithoutSession = (harness: Harness) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness)
    const first = Arr.head(summary.lines)
    expect(
      Option.exists(
        first,
        (line) =>
          Schema.is(JudgedCommand)(line) && Schema.is(TaskReview)(line.command),
      ),
    ).toBe(true)
    expect(verdictOf(summary, Schema.is(TaskReview))).toEqual(
      Option.some(new NextAllowed()),
    )
    expect(renderNext(summary)).toContain(
      "\ntask review <task file>: allowed\ntask ruling add --task <task " +
        "file>: allowed\nimplement:",
    )
  })

const allowedInOpenSession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const summary = yield* summaryOver(harness)
    expect(verdictOf(summary, Schema.is(TaskReview))).toEqual(
      Option.some(new NextAllowed()),
    )
  })

const refusedUnderHeldRestore = (harness: Harness) =>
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
    const summary = yield* summaryOver(harness)
    expect(verdictOf(summary, Schema.is(TaskReview))).toEqual(
      Option.some(new NextRefused({ refusals: ["RestoreHeld"] })),
    )
  })

const codexPinMismatch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const codexOther: StatusContext = {
      ...harness.status,
      capabilities: {
        ...harness.status.capabilities,
        readClientVersion: (client: Client) =>
          client === Clients.Codex
            ? Effect.succeed({
                exitCode: 0,
                stdout: "codex-cli 0.0.1\n",
                stderr: "",
              })
            : harness.status.capabilities.readClientVersion(client),
      },
    }
    const summary = yield* summaryOver(harness, codexOther)
    expect(verdictOf(summary, Schema.is(TaskReview))).toEqual(
      Option.some(new NextRefused({ refusals: ["PinMismatch"] })),
    )
    expect(verdictOf(summary, Schema.is(Implement))).toEqual(
      Option.some(new NextAllowed()),
    )
  })

describe("next and task review", () => {
  it.effect("lists task review first and allows it with no session", () =>
    withHarness({}, firstAndAllowedWithoutSession),
  )
  it.effect("allows task review with a session open", () =>
    withHarness({}, allowedInOpenSession),
  )
  it.effect("refuses task review under a held restore", () =>
    withHarness({}, refusedUnderHeldRestore),
  )
  it.effect(
    "refuses task review when Codex's pin mismatches while Claude's matches",
    () => withHarness({}, codexPinMismatch),
  )
})
