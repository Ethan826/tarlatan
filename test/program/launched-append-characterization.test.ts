// Dogfood-38 ruling 5 (audit suspicion): what happens today when the
// `Launched` append fails after the client has started. A
// characterization, not a change: `launchAndShow` (attempt-run.ts) starts
// the client, then appends `Launched`; this test fails that append and
// records what is left. A synthetic child runs through the real starter
// (`startClientWith`, no process listing), not the fake client, whose
// output is written before it returns: a real `sh` writes one line, waits
// for a release file the test creates only after the command has failed,
// writes a second line and exits.
//
// What it asserts, each on its own: the CLI's exit code and stderr; the
// log (one `Intended`, no `Launched`); the bytes in the streaming file
// while the child still waits and after it exits; that the published raw
// path never exists; what `status` shows for the attempt; and that
// `step-ended` appends `StepEndedByOwner`, publishes no output and
// writes no ledger row.
//
// These expectations were written from reading the code, by an
// implementer who runs no tests (ruling 8); the coordinator runs this
// and records what it observed, and an expectation that differs is
// corrected to the observation, not the code. In this process the
// starter's handlers keep appending the child's later output to the
// streaming file after the command failed; a real `tl` process exits
// instead, so the second line here says nothing about that case.
// A lost output is carried to the roadmap, not fixed here.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Duration,
  Effect,
  Option,
  Schedule,
  Schema,
} from "effect"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { Intended, Launched, ProjectLogError } from "../../src/domain/events.ts"
import { StepEndedByOwner } from "../../src/domain/session-events.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { stepEnded } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import type { RunningClient } from "../../src/runtime/client-launch.ts"
import {
  boundedReleaseLoop,
  clientStartMillis,
  startClientWithoutListing,
} from "../runtime/client-start.ts"
import { asTheCli, printedFailure } from "./earlier-changes-failure-steps.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { rowsOf, withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { firstIntent, opened } from "./session-steps.ts"

/** The bound on each wait here, in seconds. */
const waitSeconds = 15

/** The poll interval of the waits, in milliseconds. */
const pollMillis = 50

/** The suffix of an attempt's streaming file. */
const streamingSuffix = ".raw.jsonl.streaming"

/** The file whose existence lets the child write its second line. */
const releasePathOf = (harness: Harness) => `${harness.dir}/child-release`

/** The child: one line, the wait for its release, a second line. */
const childScript =
  `printf 'before\\n'; ${boundedReleaseLoop(clientStartMillis)}; ` +
  `printf 'after\\n'`

/**
 * The harness's context starting the synthetic child through the real
 * starter in place of the client's argv, keeping each client started.
 */
const startingChild = (
  harness: Harness,
  started: Array<RunningClient>,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    startClient: (launch) =>
      Effect.tap(
        startClientWithoutListing({
          ...launch,
          argv: ["/bin/sh", "-c", childScript, "sh", releasePathOf(harness)],
          cwd: harness.dir,
          env: { PATH: "/bin:/usr/bin" },
        }),
        (running) => Effect.sync(() => started.push(running)),
      ),
  },
})

/** The streaming files in the state directory, as paths. */
const streamingFiles = (harness: Harness) =>
  readdirSync(harness.dir)
    .filter((name) => name.endsWith(streamingSuffix))
    .map((name) => `${harness.dir}/${name}`)

/** Waits, bounded, until the file at `path` holds exactly `text`. */
const eventuallyHolds = (path: string, text: string) =>
  Effect.timeout(
    Effect.retry(
      Effect.suspend(() =>
        existsSync(path) && readFileSync(path, "utf8") === text
          ? Effect.void
          : Effect.fail("not yet" as const),
      ),
      Schedule.spaced(Duration.millis(pollMillis)),
    ),
    Duration.seconds(waitSeconds),
  )

/** Lets the child go on; harmless once it has ended. */
const release = (harness: Harness) =>
  Effect.sync(() => {
    writeFileSync(releasePathOf(harness), "")
  })

const launchedAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const refused = new ProjectLogError({ reason: "injected" })
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(Launched))
        ? Option.some(refused)
        : Option.none(),
    )
    const started: Array<RunningClient> = []
    const context = startingChild(harness, started)
    // The waiver lets the launch past the quota hold the harness's
    // provider is under (QuotaHeld otherwise refuses it before the client
    // starts, R2), as attempt-crash-fixtures.ts does.
    const printed = yield* asTheCli(implement(context, { waive: true }))

    // The facade: the append's error on stderr, exit code 1, no result.
    expect(printed.status).toBe(1)
    expect(printed.err).toEqual([printedFailure(refused)])
    expect(printed.out).toEqual([])
    expect(Option.isNone(harness.inject.appendFails)).toBe(true)

    // The client was started once and is still waiting.
    expect(started).toHaveLength(1)
    const running = yield* Effect.fromOption(Arr.head(started))
    expect(existsSync(releasePathOf(harness))).toBe(false)

    // The log: the intent, and no Launched, so no process group.
    const intent = yield* firstIntent(harness)
    expect(yield* eventsWhere(harness, Schema.is(Intended))).toHaveLength(1)
    expect(yield* eventsWhere(harness, Schema.is(Launched))).toEqual([])

    // The streaming file holds what the child wrote; nothing is published.
    const streaming = streamingFiles(harness)
    expect(streaming).toHaveLength(1)
    const [streamingPath = ""] = streaming
    const rawPath = streamingPath.slice(0, -".streaming".length)
    yield* eventuallyHolds(streamingPath, "before\n")
    expect(readFileSync(streamingPath, "utf8")).toBe("before\n")
    expect(existsSync(rawPath)).toBe(false)

    // What status offers the owner: an incomplete attempt, never launched.
    const report = yield* status(harness.status)
    expect(report.state).toMatchObject({ _tag: "AttemptIncomplete" })
    expect(report.incomplete).toEqual([
      { opId: intent.opId, grantId: intent.grantId },
    ])
    expect(report.launches).toMatchObject([
      { opId: intent.opId, finished: false, launched: { _tag: "None" } },
    ])

    // The child goes on after the command failed; its output still
    // reaches the streaming file in this process, and is never published.
    yield* release(harness)
    yield* Effect.timeout(
      Effect.exit(running.exit),
      Duration.seconds(waitSeconds),
    )
    yield* eventuallyHolds(streamingPath, "before\nafter\n")
    expect(readFileSync(streamingPath, "utf8")).toBe("before\nafter\n")
    expect(existsSync(rawPath)).toBe(false)

    // step-ended: the attestation, no output published, no ledger row.
    const rowsBefore = yield* rowsOf(harness)
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    const ended = yield* eventsWhere(harness, Schema.is(StepEndedByOwner))
    expect(ended).toHaveLength(1)
    expect(ended).toMatchObject([{ opId: intent.opId }])
    expect(ended).toMatchObject([{ grantId: intent.grantId }])
    expect(existsSync(rawPath)).toBe(false)
    expect(yield* rowsOf(harness)).toEqual(rowsBefore)
    expect(yield* eventsWhere(harness, Schema.is(Launched))).toEqual([])
  })

describe("the Launched append failing after the client started", () => {
  it.live(
    "leaves the intent without Launched, the output unpublished in the " +
      "streaming file, an incomplete attempt in status, and step-ended " +
      "attests it",
    () =>
      withHarness({}, (harness) =>
        Effect.ensuring(launchedAppendFails(harness), release(harness)),
      ),
    clientStartMillis,
  )
})
