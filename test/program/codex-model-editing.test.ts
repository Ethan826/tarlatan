// Dogfood-31 rulings 2 to 4, for a Codex editor, through Program: with
// (`codex-cli 0.174.0`, `gpt-6-sol`) accepted, `gpt-6-sol` configured and
// the fake Codex at 0.174.0, a Codex `implement` and a Codex `correct`
// pass the pin step, as `next` shows, and launch with `-m gpt-6-sol`; with
// only `codex-cli 0.174.0` accepted (no model) each refuses
// `CodexPinUnverified`, naming the pin as before; with the pair accepted
// and the installed Codex at 0.170.0, each refuses `PinMismatch` in its
// place, before launch. Counterexamples: acceptance by version alone; the
// editing argv left on the profile's model; acceptance skipping the
// installed-version check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { mkdirSync } from "node:fs"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import {
  Correct,
  Implement,
  type SessionCommand,
} from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { acceptedVersion, verifiedVersion } from "./accepted-pin-harness.ts"
import { codexEdit, codexOnlyClients } from "./codex-editing-fixtures.ts"
import {
  launchedModels,
  offeredModel,
  pairAccepted,
  pairOffInstalled,
  versionOnly,
} from "./codex-model-harness.ts"
import { ownerFindings, reviewed } from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A real repository with Codex implementing, correcting and reviewing. */
const codexRepository = { repository: true, clients: codexOnlyClients }

/** The refusal of the pin 0.174.0 whose pair no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/** The scratch directory a Codex launch makes its temporary one under. */
const scratchOf = (harness: Harness) => `${harness.dir}/scratch`

/** `harness`'s context with the scratch directory as its scratch root. */
const withScratchRoot = (harness: Harness): SessionContext => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    testRoots: {
      ...harness.context.settings.testRoots,
      scratchRoot: Option.some(scratchOf(harness)),
    },
  },
})

/** One editing command run over a context. */
type EditingRun = (context: SessionContext) => Effect.Effect<unknown, unknown>

/** One editing command as `next` names its line and as it is run. */
interface Editing {
  readonly line: (command: SessionCommand) => boolean
  readonly run: EditingRun
}

/** `implement --waive`. */
const implementing: Editing = {
  line: Schema.is(Implement),
  run: (context) => implement(context, { waive: true }),
}

/** `correct --findings <file> --waive --attest`. */
const correcting = (findingsFile: string): Editing => ({
  line: Schema.is(Correct),
  run: (context) =>
    correct(context, { findingsFile, waive: true, attest: true }),
})

/** `next`'s line against the command over `harness`, stopped once admitted. */
const agrees = (editing: Editing) => (harness: Harness) =>
  agreesByTag(harness, harness.status, editing.line, (reached) =>
    editing.run(stoppedAtAdmission(withScratchRoot(harness), reached)),
  )

/**
 * The pin step and the installed-version check for `editing`, then the
 * command run with the pair accepted, its launch's `-m` asserted.
 */
const underPair = (editing: Editing, harness: Harness) =>
  Effect.gen(function* () {
    expect(yield* agrees(editing)(pairAccepted(harness))).toEqual(allowed)
    expect(yield* agrees(editing)(versionOnly(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    const bare = yield* Effect.flip(
      editing.run(withScratchRoot(versionOnly(harness))),
    )
    expect(bare).toEqual(unacceptedRefusal)
    const launchesBefore = harness.client.launches.length
    expect(yield* agrees(editing)(pairOffInstalled(harness))).toEqual(
      refused("PinMismatch"),
    )
    expect(harness.client.launches).toHaveLength(launchesBefore)
    harness.client.enqueue(codexEdit)
    yield* editing.run(withScratchRoot(pairAccepted(harness)))
    expect(launchedModels(harness).slice(launchesBefore)).toEqual([
      offeredModel,
    ])
  })

/** Opens a session, ready for a Codex `implement`. */
const implementOwed = (harness: Harness) =>
  Effect.andThen(
    opened(harness),
    Effect.sync(() => {
      mkdirSync(scratchOf(harness), 0o700)
    }),
  )

const implementUnderPair = (harness: Harness) =>
  Effect.andThen(implementOwed(harness), underPair(implementing, harness))

const correctUnderPair = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementOwed(harness)
    harness.client.enqueue(codexEdit)
    yield* implementing.run(withScratchRoot(harness))
    yield* reviewed(harness)
    const findingsFile = yield* ownerFindings(harness)
    yield* underPair(correcting(findingsFile), harness)
  })

describe("a Codex implement under an accepted pair (rulings 2 to 4)", () => {
  it.effect(
    "passes with the pair, launches gpt-6-sol; version alone is refused",
    () => withHarness(codexRepository, implementUnderPair),
    repositoryHarnessMillis,
  )
})

describe("a Codex correct under an accepted pair (rulings 2 to 4)", () => {
  it.effect(
    "passes with the pair, launches gpt-6-sol; version alone is refused",
    () => withHarness(codexRepository, correctUnderPair),
    repositoryHarnessMillis,
  )
})
