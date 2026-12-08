// C5 of dogfood-27 (third gate F4 and review 7's R9): in a state that
// otherwise admits them, a usable implementation awaiting its handoff with
// `checks` configured, `tl check` and `tl check waive` refuse with exactly
// `CurrentTreeUnknown` when the implementation's end tree was never kept,
// from the log alone: nothing is appended, no listing is read and no git
// runs. Counterexample: a refusal after the export, or a check of a tree
// that was never kept.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { LogPosition } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  CurrentTreeUnknown,
  currentTreeUnknownNext,
} from "../../src/features/command-refusals-drift.ts"
import type { CheckContext } from "../../src/program/check-context.ts"
import { openedKept } from "../features/command-fixtures.ts"
import { finished, intended, launched } from "../features/session-fixtures.ts"
import { checkContextOf, checked, waived } from "./check-harness.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** A usable implementation whose end tree was never kept. */
const unkept: ReadonlyArray<ProjectEvent> = [
  ...openedKept,
  intended(1),
  launched(1),
  finished(1, new Success()),
]

/** What the context reached that it must not. */
interface Reached {
  appends: number
  listings: number
}

/**
 * A check's context over `harness` with `checks` configured, its log
 * reading `unkept` and counting appends, its listing counted.
 */
const unkeptContext = (harness: Harness, reached: Reached): CheckContext => {
  const base = checkContextOf(harness, Option.some(gateChecks))
  return {
    ...base,
    capabilities: {
      ...base.capabilities,
      log: {
        ...base.capabilities.log,
        readFrom: () =>
          Effect.succeed(
            unkept.map((event, at) => ({
              position: LogPosition.make(at + 1),
              event,
            })),
          ),
        append: () =>
          Effect.sync(() => {
            reached.appends += 1
            return LogPosition.make(0)
          }),
      },
      readProcesses: () =>
        Effect.sync(() => {
          reached.listings += 1
          return ""
        }),
    },
  }
}

/** The one refusal both commands give. */
const unknown = {
  _tag: "CommandRefused",
  reasons: [new CurrentTreeUnknown({ next: currentTreeUnknownNext })],
}

/** The typed failure an exit holds, if any. */
const errorOf = (exit: Exit.Exit<unknown, unknown>) =>
  Option.getOrUndefined(Exit.findErrorOption(exit))

const refusedUnknown = (harness: Harness) =>
  Effect.gen(function* () {
    const reached: Reached = { appends: 0, listings: 0 }
    const gitCalls = harness.gitCalls.length
    const context = unkeptContext(harness, reached)
    const check = yield* Effect.exit(checked(context))
    const waive = yield* Effect.exit(waived(context))
    expect(errorOf(check)).toMatchObject(unknown)
    expect(errorOf(waive)).toMatchObject(unknown)
    expect(reached).toEqual({ appends: 0, listings: 0 })
    expect(harness.gitCalls.length).toBe(gitCalls)
  })

describe("check and check waive with the tree never kept (C5)", () => {
  it.effect("refuse exactly CurrentTreeUnknown, appending nothing", () =>
    withHarness({}, refusedUnknown),
  )
})
