// `--client` on `implement` and `correct` through Program (dogfood-24 owner
// ruling 7): `--client codex` with no reason is refused with
// `DepartureNeedsReason` (Codex editing) from the
// log and the flags, before the settle step (whose ledger would fail the
// test), the snapshot, the grant and the launch, appending nothing, so an
// armed waiver stays armed; `--client claude --reason x` and `--reason x`
// alone are refused with `NoDeparture`; `implement --client claude` and
// `correct --client claude` each run Claude and record no `ClientChosen`.
// Counterexample: a Codex launch with no reason.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { ClientChosen, Intended } from "../../src/domain/events.ts"
import { Correct, Implement } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { waived } from "../features/session-fixtures.ts"
import {
  afterFindings,
  correctorEdit,
  eventsWhere,
  implementerEdit,
  ownerFindings,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, opened, refusedFor } from "./session-steps.ts"

/** The harness's context with a ledger whose settle step dies if run. */
const settleForbidden = (harness: Harness): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    ledger: {
      ...harness.context.capabilities.ledger,
      transact: () => Effect.die("the settle step ran"),
    },
  },
})

const codex = Option.some(Clients.Codex)
const claude = Option.some(Clients.Claude)
const reason = Option.some("Claude is near its window's end")

/** Asserts no client started and no snapshot was taken since `from`. */
const nothingLaunched = (harness: Harness, from: number) => {
  expect(harness.trace.filter((entry) => entry.kind === "start")).toEqual([])
  expect(harness.snapshotCalls.length).toBe(from)
}

/** `implement` with `command` over a context that forbids the settle step. */
const implementWith = (harness: Harness, command: Implement) =>
  implement(settleForbidden(harness), { waive: false, command })

const implementRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [waived(Clients.Claude)])
    const snapshots = harness.snapshotCalls.length
    yield* refusedFor(
      harness,
      implementWith(harness, new Implement({ client: codex })),
      ["DepartureNeedsReason"],
    )
    nothingLaunched(harness, snapshots)
    yield* refusedFor(
      harness,
      implementWith(harness, new Implement({ client: claude, reason })),
      ["NoDeparture"],
    )
    yield* refusedFor(
      harness,
      implementWith(harness, new Implement({ reason })),
      ["NoDeparture"],
    )
    nothingLaunched(harness, snapshots)
  })

const implementAsClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(implementerEdit)
    const command = new Implement({ client: claude })
    yield* implement(harness.context, { waive: false, command })
    expect(yield* eventsWhere(harness, Schema.is(ClientChosen))).toEqual([])
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([
      Clients.Claude,
    ])
  })

/** `correct --attest` with `command` over a forbidden settle step. */
const correctWith = (harness: Harness, command: Correct) =>
  Effect.flatMap(ownerFindings(harness), (findingsFile) =>
    correct(settleForbidden(harness), {
      findingsFile,
      waive: false,
      attest: true,
      command,
    }),
  )

const correctAsClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const findingsFile = yield* ownerFindings(harness)
    harness.client.enqueue(correctorEdit)
    const command = new Correct({ client: claude })
    yield* correct(harness.context, {
      findingsFile,
      waive: false,
      attest: true,
      command,
    })
    expect(yield* eventsWhere(harness, Schema.is(ClientChosen))).toEqual([])
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([
      Clients.Claude,
      Clients.Codex,
      Clients.Claude,
    ])
  })

const correctRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* append(harness, [waived(Clients.Claude)])
    yield* refusedFor(
      harness,
      correctWith(harness, new Correct({ client: codex })),
      ["DepartureNeedsReason"],
    )
    expect(harness.trace.filter((entry) => entry.kind === "start")).toEqual([])
    yield* refusedFor(
      harness,
      correctWith(harness, new Correct({ client: claude, reason })),
      ["NoDeparture"],
    )
    yield* refusedFor(harness, correctWith(harness, new Correct({ reason })), [
      "NoDeparture",
    ])
  })

describe("--client on the editing roles", () => {
  it.effect("refuses implement --client codex and lone reasons", () =>
    withHarness({}, implementRefusals),
  )
  it.effect(
    "runs implement --client claude with no ClientChosen",
    () => withHarness({ repository: true }, implementAsClaude),
    repositoryHarnessMillis,
  )
  it.effect(
    "runs correct --client claude with no ClientChosen",
    () => withHarness({ repository: true }, correctAsClaude),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses correct --client codex and lone reasons, launching nothing",
    () => withHarness({ repository: true }, correctRefusals),
    repositoryHarnessMillis,
  )
})
