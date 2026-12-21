import { expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CheckCommandStarted } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { stateWithRereadChecks } from "../../src/program/status-check-state.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import { launcherOf, listingOf, row, startSeconds } from "./await-fixtures.ts"

const holderAt = (index: number, pid: number) =>
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index,
    holderPid: pid,
    holderStart: Option.some(startSeconds),
  })

const nextRead = <A>(trace: Array<string>, name: string, values: Array<A>) =>
  Effect.suspend(() => {
    trace.push(name)
    return Effect.orDie(Effect.fromOption(Option.fromNullishOr(values.shift())))
  })

it.effect("rereads after two stale listings, then adopts the third read", () =>
  Effect.gen(function* () {
    const first = [
      opened(),
      intendedOn("ck-1", treeA),
      launcherOf("ck-1"),
      holderAt(0, 700),
    ]
    const second = [...first, holderAt(1, 800)]
    const third = [...second, holderAt(2, 900)]
    const trace: Array<string> = []
    const reads = [second, third]
    const listings = [
      listingOf(row(800)),
      listingOf(row(900)),
      listingOf(row(900)),
    ]
    const state = yield* stateWithRereadChecks(
      () => nextRead(trace, "ps", listings),
      nextRead(trace, "log", reads),
      first,
      foldSession(first).state,
    )
    expect(trace).toEqual(["ps", "log", "ps", "log", "ps"])
    expect(openSessionOf(state)).toMatchObject({
      value: {
        checks: { inProgress: { value: { holderPid: Option.some(900) } } },
      },
    })
  }),
)
