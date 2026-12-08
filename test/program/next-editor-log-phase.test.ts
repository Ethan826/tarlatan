// Correction 6, F2 of review mxezsfjl-askovh: `next` keeps the log phase's
// verdict when it adds a Codex editor's own refusals (dogfood-27 owner
// ruling R9). Under a Codex policy, through Program, with a restore held
// after a back-up and the Codex login missing, `implement` stops in
// `requireLogPhase` with that phase's reasons, before it checks its editor;
// `next`'s `implement` line shows exactly those reasons, with no
// `CodexLoginMissing`, and the command appends nothing. Where the log phase
// passes (no restore held), the editor's refusal shows: `next` refuses
// `implement` with `CodexLoginMissing`, and the command fails with it before
// any launch. Counterexample: the editor's refusals added after a log-phase
// refusal.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { rmSync } from "node:fs"
import { CodexLoginMissing } from "../../src/domain/codex-home.ts"
import { JudgedCommand, NextRefused } from "../../src/domain/next.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Implement } from "../../src/domain/session.ts"
import { BackUpToOpen } from "../../src/domain/session-commands.ts"
import { backUp } from "../../src/program/back-up.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { agreesWithRun } from "./check-gate-next-parity.ts"
import { codexOnlyClients, withScratch } from "./codex-editing-fixtures.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A harness with a real repository and Codex implementing and correcting. */
const codexRepository = { repository: true, clients: codexOnlyClients }

/**
 * A harness with Codex implementing and correcting and the scripted
 * restorer, which a real repository's restorer would ignore: the held
 * restore needs its `RestoreIncomplete`.
 */
const codexScripted = { clients: codexOnlyClients }

/**
 * The first `implement`, departed to Claude with a reason: on the scripted
 * harness a Codex launch cannot list its start tree, and the line `next`
 * judges afterwards is still the scheduled Codex editor's.
 */
const toClaude = new Implement({
  client: Option.some(Clients.Claude),
  reason: Option.some("The scripted harness has no repository for Codex"),
})

/** Removes the Codex home's login file, as if the owner never logged in. */
const loginRemoved = (harness: Harness) =>
  Effect.sync(() => {
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
  })

/** `implement` as the owner runs it under the Codex policy. */
const implementRun = (context: SessionContext) => () =>
  implement(context, { waive: true })

const heldRestoreKeepsLogPhase = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    yield* implement(context, { waive: true, command: toClaude })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    yield* loginRemoved(harness)
    const launches = harness.client.launches.length
    const judged = yield* agreesWithRun(
      harness,
      harness.status,
      Schema.is(Implement),
      implementRun(context),
    )
    const names = "refused" in judged ? judged.refused : []
    expect(names).toContain("RestoreHeld")
    expect(names).not.toContain("CodexLoginMissing")
    expect(harness.client.launches).toHaveLength(launches)
  })

/** `next`'s verdict on the `implement` line over `harness`'s status. */
const implementVerdict = (harness: Harness) =>
  Effect.map(summaryOver(harness, harness.status), (summary) =>
    Option.map(
      Arr.findFirst(
        Arr.filter(summary.lines, Schema.is(JudgedCommand)),
        (line) => Schema.is(Implement)(line.command),
      ),
      (line) => line.verdict,
    ),
  )

const passingLogPhaseShowsEditor = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* loginRemoved(harness)
    expect(yield* implementVerdict(harness)).toEqual(
      Option.some(new NextRefused({ refusals: ["CodexLoginMissing"] })),
    )
    const failure = yield* Effect.flip(implementRun(withScratch(harness))())
    expect(Schema.is(CodexLoginMissing)(failure)).toBe(true)
    expect(harness.client.launches).toEqual([])
  })

describe("next keeps the log phase's verdict for a Codex editor (F2)", () => {
  it.effect(
    "a held restore: next shows the log phase's reasons, as implement does",
    () => withHarness(codexScripted, heldRestoreKeepsLogPhase),
    repositoryHarnessMillis,
  )
  it.effect(
    "a passing log phase: next and implement both refuse CodexLoginMissing",
    () => withHarness(codexRepository, passingLogPhaseShowsEditor),
    repositoryHarnessMillis,
  )
})
