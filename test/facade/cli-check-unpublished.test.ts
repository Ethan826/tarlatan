// `tl check` whose output cannot be published, through the CLI's `main` over
// the production composition with the real holder (dogfood-26 ruling 4;
// dogfood-35, task review F5, unchanged paths): the command makes a
// directory where its own output is to be published, so the publish's
// rename fails; `tl check` exits 1 with stdout empty, as in 0.3.4, after
// appending `CheckEnded` with `NotRun(OutputUnpublished)`. Regression
// guard: no base stub, passes on the base. Counterexample: the result
// printed, or exit 0, for an output that was not published.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { CheckEnded } from "../../src/domain/check-events.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { openedSessionId } from "./change-facade-fixtures.ts"
import { configured, withNode } from "./cli-check-timed-out-fixtures.ts"

/**
 * The `checks` block: one command that makes a directory at the path its
 * output is published at, `<state>/<sessionId>.<opId>.check.0.output`,
 * the op id read from its working directory, `<state>/checks/<opId>/tree`.
 */
const blockingChecks = (layout: Layout, sessionId: string) => ({
  commands: [
    {
      name: "blocks",
      argv: [
        "sh",
        "-c",
        `mkdir "${layout.state}/${sessionId}.` +
          '$(basename "$(dirname "$(pwd)")").check.0.output"',
      ],
      timeoutSeconds: 30,
    },
  ],
})

const unpublishedExitsOne = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const sessionId = yield* openedSessionId(layout)
      yield* configured(layout, blockingChecks(layout, sessionId))
      const run = yield* cli(layout, ["check"], withNode(layout))
      expect([run.status, run.out]).toEqual([1, []])
      const events = yield* loggedEvents(layout)
      const ended = Arr.filter(events, Schema.is(CheckEnded))
      expect(ended.map((each) => each.outcome)).toMatchObject([
        { _tag: "NotRun", reason: "OutputUnpublished" },
      ])
    }),
  )

// The check's holder runs on the real clock, so this is live.
describe("tl check with an output it cannot publish, through the CLI", () => {
  it.live(
    "exits 1 with stdout empty, as in 0.3.4",
    unpublishedExitsOne,
    endToEndMillis,
  )
})
