// Dogfood-29 rulings 3 and 4, for a Codex editor, through Program: with
// `pins.codex` 0.174.0 accepted and the fake Codex at 0.174.0, a Codex
// `implement` and a Codex `correct` pass the pin step, and `next`'s line
// is allowed, each compared with the command run
// (next-order-fixtures.ts); unaccepted, `next` and the command refuse
// `CodexPinUnverified`, and the command refuses it alone, its fields
// unchanged, against a competing refusal of the rules, as at 761b8ba
// (`next` appends an editor's refusals to the rules', which this slice
// does not change). The installed-version check is untouched: a guard
// with the verified pin and Codex 0.174.0 installed, then the accepted
// pin with Codex 0.170.0 installed, each refuse `PinMismatch` after the
// worktree check's refusal and alone with the login missing.
// Counterexamples: acceptance wired to the review profile only;
// `next` still reading `matches`; acceptance that skips, replaces or
// reorders the installed-version check.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { mkdirSync } from "node:fs"
import { memberName } from "../../src/domain/member-name.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import {
  Correct,
  Implement,
  type SessionCommand,
} from "../../src/domain/session.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import {
  accepted,
  acceptedEntry,
  acceptedVersion,
  codexAt,
  unaccepted,
  verifiedVersion,
} from "./accepted-pin-harness.ts"
import { codexEdit, codexOnlyClients } from "./codex-editing-fixtures.ts"
import { ownerFindings, reviewed } from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import { loginRemoved, loginRestored, unready } from "./next-order-harness.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A real repository with Codex implementing, correcting and reviewing. */
const codexRepository = { repository: true, clients: codexOnlyClients }

/** The refusal of the pin 0.174.0 that no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/** The verified pin, the installed Codex at 0.174.0: a guard. */
const verifiedOffInstalled = (harness: Harness) =>
  codexAt(harness, verifiedVersion, [], acceptedVersion)

/** The accepted pin 0.174.0, the installed Codex at 0.170.0. */
const acceptedOffInstalled = (harness: Harness) =>
  codexAt(harness, acceptedVersion, [acceptedEntry], verifiedVersion)

/** The scratch directory a Codex launch makes its temporary one under. */
const scratchOf = (harness: Harness) => `${harness.dir}/scratch`

/** Makes the scratch directory once, private. */
const scratchMade = (harness: Harness) =>
  Effect.sync(() => {
    mkdirSync(scratchOf(harness), 0o700)
  })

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

/** `implement --waive`. */
const implementRun: EditingRun = (context) =>
  implement(context, { waive: true })

/** `correct --findings <file> --waive --attest`. */
const correctRun =
  (findingsFile: string): EditingRun =>
  (context) =>
    correct(context, { findingsFile, waive: true, attest: true })

/** One editing command as `next` names its line and as it is run. */
interface Editing {
  readonly line: (command: SessionCommand) => boolean
  readonly run: EditingRun
}

/** `next`'s line against the command over `harness`, stopped once admitted. */
const agrees = (editing: Editing) => (harness: Harness) =>
  agreesByTag(harness, harness.status, editing.line, (reached) =>
    editing.run(stoppedAtAdmission(withScratchRoot(harness), reached)),
  )

/** The command over `harness` run to its failure. */
const refusalOf = (editing: Editing, harness: Harness) =>
  Effect.flip(editing.run(withScratchRoot(harness)))

/** A refusal's reasons by name, or the failure as text. */
const reasonsOf = (failure: unknown): ReadonlyArray<string> =>
  Schema.is(CommandRefused)(failure)
    ? Arr.map(failure.reasons, (reason) => memberName(Refusal.members, reason))
    : [String(failure)]

const underAcceptance = (editing: Editing, harness: Harness) =>
  Effect.gen(function* () {
    expect(yield* agrees(editing)(accepted(harness))).toEqual(allowed)
    expect(yield* agrees(editing)(unaccepted(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* refusalOf(editing, unready(unaccepted(harness)))).toEqual(
      unacceptedRefusal,
    )
    const rulesFirst = yield* refusalOf(editing, unready(accepted(harness)))
    expect(reasonsOf(rulesFirst)).toEqual(["WorktreeCheckFailed"])
  })

/**
 * The installed-version check in its place over `variant` of `harness`:
 * `PinMismatch` alone, as `next` shows it; after the worktree check's
 * refusal; and alone, the command's, with the Codex login missing, which
 * only preparation, later, would refuse.
 */
const pinMismatchInPlace = (
  editing: Editing,
  harness: Harness,
  variant: (harness: Harness) => Harness,
) =>
  Effect.gen(function* () {
    expect(yield* agrees(editing)(variant(harness))).toEqual(
      refused("PinMismatch"),
    )
    expect(yield* agrees(editing)(unready(variant(harness)))).toEqual(
      refused("WorktreeCheckFailed", "PinMismatch"),
    )
    yield* loginRemoved(harness)
    expect(reasonsOf(yield* refusalOf(editing, variant(harness)))).toEqual([
      "PinMismatch",
    ])
    yield* loginRestored(harness)
  })

/** `implement` as `next` names it and as it runs. */
const implementing: Editing = {
  line: Schema.is(Implement),
  run: implementRun,
}

/** Opens a session, ready for a Codex `implement`. */
const implementOwed = (harness: Harness) =>
  Effect.andThen(opened(harness), scratchMade(harness))

/**
 * Opens a session, implements with Codex, reviews with findings and copies
 * them to the owner's file: `correct` as `next` names it and as it runs.
 */
const correctOwed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementOwed(harness)
    harness.client.enqueue(codexEdit)
    yield* implementRun(withScratchRoot(harness))
    yield* reviewed(harness)
    const findingsFile = yield* ownerFindings(harness)
    const correcting: Editing = {
      line: Schema.is(Correct),
      run: correctRun(findingsFile),
    }
    return correcting
  })

const implementUnderAcceptance = (harness: Harness) =>
  Effect.andThen(implementOwed(harness), underAcceptance(implementing, harness))

const implementInstalledCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementOwed(harness)
    yield* pinMismatchInPlace(implementing, harness, verifiedOffInstalled)
    yield* pinMismatchInPlace(implementing, harness, acceptedOffInstalled)
  })

const correctUnderAcceptance = (harness: Harness) =>
  Effect.flatMap(correctOwed(harness), (correcting) =>
    underAcceptance(correcting, harness),
  )

const correctInstalledCheck = (harness: Harness) =>
  Effect.gen(function* () {
    const correcting = yield* correctOwed(harness)
    yield* pinMismatchInPlace(correcting, harness, verifiedOffInstalled)
    yield* pinMismatchInPlace(correcting, harness, acceptedOffInstalled)
  })

describe("a Codex implement under an accepted pin (rulings 3 and 4)", () => {
  it.effect(
    "passes the pin step, as next shows; an unaccepted pin is refused",
    () => withHarness(codexRepository, implementUnderAcceptance),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps PinMismatch in its place, verified or accepted",
    () => withHarness(codexRepository, implementInstalledCheck),
    repositoryHarnessMillis,
  )
})

describe("a Codex correct under an accepted pin (rulings 3 and 4)", () => {
  it.effect(
    "passes the pin step, as next shows; an unaccepted pin is refused",
    () => withHarness(codexRepository, correctUnderAcceptance),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps PinMismatch in its place, verified or accepted",
    () => withHarness(codexRepository, correctInstalledCheck),
    repositoryHarnessMillis,
  )
})
