// The check events (dogfood-26 ruling 2): each encodes byte for byte as its
// own golden fixture (check-events.json; the one-row-per-member fixture
// holds one of each too) and decodes back; each needs format 5, so the
// intent's batch raises a log at 1 to 4 to 5, while its `LauncherRecorded`
// alone stays at 4; an entry with no output file and a check with no setup
// encode with those keys left out. A header left below 5 fails here.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  NotRun,
  NotStarted,
  CheckNotRunReasons,
  Skipped,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import {
  batchFormat,
  formatNeeded,
  raisedLogVersion,
} from "../../src/domain/log-format.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"
import {
  checkEnded,
  checkIntended,
  checkLauncher,
  checkOpId,
  checkWaived,
  commandRecorded,
  commandStarted,
} from "./check-fixtures.ts"

/** The fixture's text, read as raw bytes so the comparison is exact. */
const fixtureText =
  Object.values(
    rawTexts(
      import.meta.glob<RawModule>("../fixtures/events/check-events.json", {
        query: "?raw",
        eager: true,
      }),
    ),
  )[0] ?? ""

const encode = Schema.encodeUnknownResult(Schema.Array(ProjectEvent))
const decode = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Array(ProjectEvent)),
)

/** The fixture's events, in its order. */
const fixtureEvents = [
  checkIntended,
  checkLauncher,
  commandStarted,
  commandRecorded,
  checkEnded,
  checkWaived,
]

/** The five check events, without the launcher record. */
const checkEvents = [
  checkIntended,
  commandStarted,
  commandRecorded,
  checkEnded,
  checkWaived,
]

/** The versions below 5 a log may be at. */
const olderVersions = [1, 2, 3, 4]

/** Whether the intent's batch raises a log at `version` to 5. */
const raisedToFive = (version: number) =>
  Option.contains(
    raisedLogVersion(version, batchFormat([checkIntended, checkLauncher])),
    5,
  )

describe("the check events (dogfood-26 ruling 2)", () => {
  it("encode byte for byte as their golden fixture and decode back", () => {
    const encoded = Result.getOrElse(encode(fixtureEvents), () => [])
    expect(`${JSON.stringify(encoded, null, 2)}\n`).toBe(fixtureText)
    expect(decode(fixtureText)).toEqual(Result.succeed(fixtureEvents))
  })

  it("each need format 5; the launcher record stays at 4", () => {
    expect(Arr.map(checkEvents, formatNeeded)).toEqual([5, 5, 5, 5, 5])
    expect(formatNeeded(checkLauncher)).toBe(4)
  })

  it("raise a log at 1 to 4 to 5 with the intent's batch", () => {
    expect(batchFormat([checkIntended, checkLauncher])).toBe(5)
    expect(Arr.every(olderVersions, raisedToFive)).toBe(true)
    expect(raisedLogVersion(4, batchFormat([checkLauncher]))).toEqual(
      Option.none(),
    )
  })

  it("leave out the setup, the output file and its digest when absent", () => {
    const noSetup = new CheckIntended({
      sessionId: checkIntended.sessionId,
      opId: checkOpId,
      tree: checkIntended.tree,
      setup: Option.none(),
      commands: checkIntended.commands,
      again: true,
    })
    const unrun = {
      opId: checkOpId,
      index: 2,
      name: "check",
      argv: ["bun", "run", "check"] as const,
      durationMs: 0,
      outputFile: Option.none(),
      outputDigest: Option.none(),
    }
    const skipped = new CheckCommandRecorded({
      ...unrun,
      ending: new Skipped(),
    })
    const unstarted = new CheckCommandRecorded({
      ...unrun,
      ending: new NotStarted({ reason: "spawn ENOENT" }),
    })
    const notRun = new CheckEnded({
      opId: checkOpId,
      outcome: new NotRun({ reason: CheckNotRunReasons.SetupFailed }),
    })
    expect(encode([noSetup, skipped, unstarted, notRun])).toEqual(
      Result.succeed([
        {
          _tag: "CheckIntended",
          sessionId: "s-1",
          opId: "op-9",
          tree: "b".repeat(40),
          commands: [
            {
              name: "docs",
              argv: ["bun", "run", "docs"],
              timeoutSeconds: 600,
              stopOnFailure: false,
            },
            {
              name: "check",
              argv: ["bun", "run", "check"],
              timeoutSeconds: 900,
              stopOnFailure: true,
            },
          ],
          again: true,
        },
        {
          _tag: "CheckCommandRecorded",
          opId: "op-9",
          index: 2,
          name: "check",
          argv: ["bun", "run", "check"],
          ending: { _tag: "Skipped" },
          durationMs: 0,
        },
        {
          _tag: "CheckCommandRecorded",
          opId: "op-9",
          index: 2,
          name: "check",
          argv: ["bun", "run", "check"],
          ending: { _tag: "NotStarted", reason: "spawn ENOENT" },
          durationMs: 0,
        },
        {
          _tag: "CheckEnded",
          opId: "op-9",
          outcome: { _tag: "NotRun", reason: "SetupFailed" },
        },
      ]),
    )
  })
})
