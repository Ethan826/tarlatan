// Dogfood-33 ruling 2 (owner, F4), review mxgfsym9-ay60gw (F4): for the
// Codex editor and Claude editing with test commands, a preparation step
// that fails once the temporary directory is made (the profile, published
// after the directory: `config.toml` for the Codex editor,
// `claude-settings.json` for Claude) starts no client and leaves the
// directory gone, not under `removed/`, with no warning. Moved here from
// review-tmpdir-outcomes.test.ts, unchanged, to keep that file within the
// line limit. Counterexample: removal on the success path only. At the
// base (fe5c0d1) the editors remove theirs on success only.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { existsSync } from "node:fs"
import {
  claudeTestsUser,
  codexEditorUser,
  removedQuietly,
  type ScratchUser,
} from "./review-tmpdir-harness.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** The editor's profile, published after the directory is made, fails. */
const profileFails = (user: ScratchUser, suffix: string, harness: Harness) =>
  Effect.gen(function* () {
    const launch = yield* user.ready(harness)
    harness.client.enqueue(launch.script)
    const before = harness.client.launches.length
    harness.inject.publishFails = Option.some((path) => path.endsWith(suffix))
    const exit = yield* Effect.exit(launch.run(launch.context))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(Option.isNone(harness.inject.publishFails)).toBe(true)
    expect(harness.client.launches.length).toBe(before)
    expect(existsSync(launch.scratch)).toBe(true)
    removedQuietly(harness, launch)
  })

/** Each editor with the profile it publishes after making the directory. */
const editorProfiles = [
  { user: codexEditorUser, suffix: "/config.toml" },
  { user: claudeTestsUser, suffix: "/claude-settings.json" },
]

describe.each(editorProfiles)(
  "the temporary directory of $user.name (ruling 2, review F4)",
  ({ user, suffix }) => {
    it.effect(
      "is gone when the profile published after it fails",
      () =>
        withHarness(user.options, (harness) =>
          profileFails(user, suffix, harness),
        ),
      repositoryHarnessMillis,
    )
  },
)
