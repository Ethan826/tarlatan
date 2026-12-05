// What launch-announce-cli.test.ts shares (dogfood-19 owner rulings 1 and
// 3; review mxaktamk-op9wq8, finding F2): a trigger that refuses the
// insert of one event tag in the project log; fakes that the pin check
// still reads but that can no longer be started; and the assertions on a
// failed launch's output, announced or not.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { renameSync } from "node:fs"
import type { Intended, TaskReviewIntended } from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { script } from "./production-harness-clients.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import { type CliRun, type Layout } from "./production-harness-layout.ts"
import { failureTag, succeeded } from "./production-harness-run.ts"
import { launchingLine } from "./launch-output-fixtures.ts"

/**
 * The message the trigger raises, which the append's `ProjectLogError`
 * carries to stderr.
 */
const plantedMessage = "planted refusal of the intent"

/** The trigger that refuses the insert of an event tagged `tag`. */
export const refusingTrigger = (tag: string) => `
  CREATE TRIGGER refuse_intent BEFORE INSERT ON events
  WHEN json_extract(NEW.body, '$._tag') = '${tag}'
  BEGIN SELECT RAISE(ABORT, '${plantedMessage}'); END`

/**
 * A wrapper around the fake `name`: with `FAKE_UNSTARTABLE` set, a version
 * read takes away the wrapper's execute permission, so the pin check
 * passes and the launch that follows cannot start.
 */
const unstartableWrapper = (name: string) =>
  [
    "#!/bin/sh",
    'if [ "$1" = "--version" ] && [ -n "$FAKE_UNSTARTABLE" ]; then',
    '  chmod a-x "$0"',
    "fi",
    `exec "$(dirname "$0")/${name}-real" "$@"`,
  ].join("\n")

/** Wraps both fakes with {@link unstartableWrapper}. */
export const wrapUnstartable = (layout: Layout) => {
  Arr.forEach([Clients.Claude, Clients.Codex], (name) => {
    renameSync(`${layout.bin}/${name}`, `${layout.bin}/${name}-real`)
    script(`${layout.bin}/${name}`, unstartableWrapper(name))
  })
}

/** How every `Launching` line begins, whatever its op. */
const launchingPrefix = launchingLine("").split(",")[0] ?? ""

/** Whether `line` is a `Launching` line. */
const isLaunching = (line: string) => line.startsWith(launchingPrefix)

/** Asserts a failed run: status 1, stdout empty, no `Launching` line. */
export const failedUnannounced = (run: CliRun) => {
  expect(run.status).toBe(1)
  expect(run.out).toEqual([])
  expect(Arr.filter(run.err, isLaunching)).toEqual([])
}

/**
 * Asserts a run that failed at the intent's append, refused by
 * {@link refusingTrigger}: {@link failedUnannounced}, and stderr the
 * `ProjectLogError` carrying the trigger's message, so the run reached the
 * append and no earlier check refused it (review mxam4umw-8jtrin, F2).
 */
export const failedAtAppend = (run: CliRun) => {
  failedUnannounced(run)
  expect(failureTag(run)).toBe("ProjectLogError")
  expect(Arr.join(run.err, "\n")).toContain(plantedMessage)
}

/**
 * Asserts a start failure after the intent `opId`: status 1, stdout
 * empty, stderr that op's `Launching` line first and no other, and the
 * `ClientStartFailed` diagnostic.
 */
export const failedAnnounced = (run: CliRun, opId: string) => {
  expect(run.status).toBe(1)
  expect(run.out).toEqual([])
  expect(run.err[0]).toBe(launchingLine(opId))
  expect(Arr.filter(run.err, isLaunching)).toEqual([launchingLine(opId)])
  expect(failureTag(run)).toBe("ClientStartFailed")
}

/** The op ids of the events `guard` accepts in the layout's log. */
export const loggedOps = (
  layout: Layout,
  guard: (event: unknown) => event is Intended | TaskReviewIntended,
) =>
  Effect.map(loggedEvents(layout), (events) =>
    Arr.map(Arr.filter(events, guard), (event) => event.opId),
  )

/** A state where `task review` passes its checks: a worktree and a login. */
export const taskReviewReady = (layout: Layout) =>
  Effect.gen(function* () {
    plantedCodexLogin(layout.state)
    yield* succeeded(layout, ["worktree", "create"])
  })
