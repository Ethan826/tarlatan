// The Codex editor's profile delivery (Codex editing design, "Delivering
// the profile"; owner, D1; review finding R5 of 2026-12-08): a profile
// that reads back unlike the bytes written refuses the launch with
// `StateFileFailed` and no client starts; and the profile is written only
// after admission, so an implement whose admission is refused (pacing,
// with no `--waive`) leaves `config.toml` unwritten. Counterexamples: a
// launch that skips the read-back comparison; a profile written while
// the launch is prepared, before admission.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { existsSync } from "node:fs"
import { TextEncoder } from "node:util"
import { Clients } from "../../src/domain/clients.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { QuotaHeld } from "../../src/program/session-errors.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import {
  codexEdit,
  codexOnlyClients,
  withScratch,
} from "./codex-editing-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** Bytes unlike any rendered profile. */
const tampered = new TextEncoder().encode("# not the profile\n")

const mismatchedReadBack = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    const config = codexHomePaths(harness.dir).config
    harness.inject.publishedBytes = Option.some((path: string) =>
      path === config ? Option.some(tampered) : Option.none(),
    )
    harness.client.enqueue(codexEdit)
    const exit = yield* Effect.exit(implement(context, { waive: true }))
    expect(exit).toEqual(
      Exit.fail(
        new StateFileFailed({
          path: config,
          reason: "the profile read back differs from the bytes written",
        }),
      ),
    )
    expect(harness.client.launches).toEqual([])
  })

const refusedAdmission = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    harness.client.enqueue(codexEdit)
    const exit = yield* Effect.exit(implement(context, { waive: false }))
    expect(exit).toEqual(Exit.fail(new QuotaHeld({ provider: Clients.Codex })))
    expect(existsSync(codexHomePaths(harness.dir).config)).toBe(false)
    expect(harness.client.launches).toEqual([])
  })

describe("a Codex implement's profile (D1)", () => {
  it.effect(
    "refuses a profile that reads back unlike the bytes written",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        mismatchedReadBack,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "writes no profile when admission is refused",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients, allowing: false },
        refusedAdmission,
      ),
    repositoryHarnessMillis,
  )
})
