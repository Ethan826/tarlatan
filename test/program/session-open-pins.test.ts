// `session open` checks the pins of the policy it records, after its flags
// apply (review finding R2 of 2026-12-08): a Codex-only configuration,
// which names no Claude pin, opening with `--implementer claude` or
// `--gate-reviewer claude` is refused with `ClientUnpinned` naming the
// role, before it publishes the task copy, keeps the opening snapshot or
// appends anything; the same configuration opens without those flags.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { readdirSync } from "node:fs"
import { ClientUnpinned } from "../../src/domain/client-pins.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  plainSettings,
  PolicySources,
  resolvedPolicy,
} from "../../src/domain/policy-sources.ts"
import { SessionOpen } from "../../src/domain/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { pins } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"
import { tranche } from "./session-steps.ts"

const { Claude, Codex } = Clients

/** Every role Codex's, from the configuration. */
const codexOnly = resolvedPolicy(
  defaultSourcedPolicy,
  {
    ...noPolicySettings,
    ...plainSettings(Codex, Option.none()),
    implementer: Option.some(Codex),
    corrector: Option.some(Codex),
  },
  PolicySources.Configuration,
)

/** The harness's context with the Codex-only configuration and pin. */
const codexOnlyContext = (harness: Harness) => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    clients: codexOnly,
    pins: { [Codex]: pins[Codex] },
  },
})

/** The task copies in the state directory. */
const taskCopies = (harness: Harness) =>
  readdirSync(harness.dir).filter((name) => name.endsWith(".task.md"))

/** Opens with `command` and expects the refusal for `role`, nothing kept. */
const refusedFor = (command: SessionOpen, role: string) => (harness: Harness) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(
      openSession(codexOnlyContext(harness), {
        tranche,
        taskFile: harness.taskFile,
        command,
      }),
    )
    expect(exit).toEqual(
      Exit.fail(new ClientUnpinned({ role, client: Claude })),
    )
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(taskCopies(harness)).toEqual([])
    expect(harness.keeperCalls).toEqual([])
  })

const opensWithoutFlags = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openSession(codexOnlyContext(harness), {
      tranche,
      taskFile: harness.taskFile,
    })
    expect(taskCopies(harness)).toHaveLength(1)
  })

describe("session open's pins after its flags (R2)", () => {
  it.effect("refuses --implementer claude with no Claude pin", () =>
    withHarness(
      {},
      refusedFor(
        new SessionOpen({ implementer: Option.some(Claude) }),
        "the implementer",
      ),
    ),
  )
  it.effect("refuses --gate-reviewer claude with no Claude pin", () =>
    withHarness(
      {},
      refusedFor(
        new SessionOpen({ gateReviewer: Option.some(Claude) }),
        "the gate reviewer",
      ),
    ),
  )
  it.effect("opens a Codex-only session without those flags", () =>
    withHarness({}, opensWithoutFlags),
  )
})
