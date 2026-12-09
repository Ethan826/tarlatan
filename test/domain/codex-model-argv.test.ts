// Dogfood-31 ruling 4: `codexReviewArgv` and `codexEditingArgv` take the
// model as input, and `codexModelFlags` builds `-m <model> -c
// model_reasoning_effort="<effort>"` from it and the profile's effort.
// With the default model each argv is v0.3.1's byte for byte, written out
// rather than built (`test/fixtures/clients/codex-argv-v031.ts`); with
// `gpt-6-sol` only the value after `-m` differs, and the effort stays
// `medium`. Counterexamples: a builder left on the profile's constant; the
// effort taken from the input.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr } from "effect"
import { codexEditingArgv } from "../../src/domain/codex-editing-profile.ts"
import { codexModelFlags } from "../../src/domain/codex-flags.ts"
import { defaultCodexModel } from "../../src/domain/codex-model.ts"
import { codexReviewArgv } from "../../src/domain/profiles.ts"
import {
  editingArgvV031,
  reviewArgvV031,
  withModel,
  withReviewProfile,
} from "../fixtures/clients/codex-argv-v031.ts"

const brief = "Review the change."

/** The model the work machine's login offers. */
const offered = "gpt-6-sol"

/** A rendered review profile, as Program passes it in (dogfood-33). */
const permissions = ["-c", 'default_permissions="tl-review"']

/** v0.3.1's review argv for `brief`, written out, with the profile delta. */
const reviewV031 = withReviewProfile(
  reviewArgvV031("/state/op-1.last.txt", brief),
  permissions,
)

/** v0.3.1's editing argv for `brief`, written out. */
const editingV031 = editingArgvV031("/state/op-1.last.txt", "/work/tree", brief)

/** The review argv with `model`. */
const reviewWith = (model: string) =>
  codexReviewArgv({
    brief,
    lastMessageFile: "/state/op-1.last.txt",
    model,
    permissions,
  })

/** The editing argv with `model`. */
const editingWith = (model: string) =>
  codexEditingArgv({
    brief,
    lastMessageFile: "/state/op-1.last.txt",
    worktree: "/work/tree",
    model,
  })

describe("the argvs with the default model (ruling 4)", () => {
  it("are v0.3.1's byte for byte", () => {
    expect(reviewWith(defaultCodexModel)).toEqual(reviewV031)
    expect(editingWith(defaultCodexModel)).toEqual(editingV031)
  })
})

describe("the argvs with another model (ruling 4)", () => {
  it("differ from v0.3.1's in the value after -m alone", () => {
    expect(reviewWith(offered)).toEqual(withModel(reviewV031, offered))
    expect(editingWith(offered)).toEqual(withModel(editingV031, offered))
    expect(reviewWith(offered)).toContain('model_reasoning_effort="medium"')
    expect(editingWith(offered)).toContain('model_reasoning_effort="medium"')
  })
  it("pass the model as one argument", () => {
    const argv = reviewWith(offered)
    expect(Arr.filter(argv, (arg) => arg === offered)).toEqual([offered])
  })
})

describe("codexModelFlags (ruling 4)", () => {
  it("builds the model flags from the model and the effort", () => {
    expect(codexModelFlags({ model: offered, effort: "medium" })).toEqual([
      "-m",
      offered,
      "-c",
      'model_reasoning_effort="medium"',
      "-c",
      'cli_auth_credentials_store="file"',
    ])
  })
})
