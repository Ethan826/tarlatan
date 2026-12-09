// Dogfood-31, regression controls: the Codex model leaves Claude as it
// was. With `models.codex` `gpt-6-sol` and the pair accepted, a Claude
// `implement` and a Claude review (the default schedule's between round)
// are allowed as without it, and an installed Claude other than its pin is
// refused `PinMismatch` as without it, each compared with the command run;
// their launches are exactly Domain's Claude argvs, the review's with
// `--model claude-opus-5-5`, holding neither `-m` nor the Codex model, and
// each launch, captured once without the Codex model and once with it,
// equals the other with only per-run paths and revisions normalized.
// Counterexamples: a Claude argv or verdict changed by the Codex model.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { realpathSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import {
  claudeEditingArgv,
  claudeReviewArgv,
  claudeReviewModel,
} from "../../src/domain/profiles.ts"
import { Implement, Review } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { accepting, installing } from "./accepted-pin-harness.ts"
import { modelling, offeredModel, pairEntry } from "./codex-model-harness.ts"
import {
  afterFindings,
  corrected,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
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

/** A real repository with the default schedule: Claude reviews between. */
const defaultSchedule = { repository: true, clients: defaultSourcedPolicy }

/** `gpt-6-sol` configured and its pair accepted. */
const modelled = (harness: Harness) =>
  modelling(accepting(harness, [pairEntry]), offeredModel)

/** The installed Claude printing a version other than its pin. */
const claudeOff = (harness: Harness) =>
  installing(harness, Clients.Claude, "2.1.999 (Claude Code)")

/** `next`'s `implement` line against `implement` over `harness`. */
const implementAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Implement), (reached) =>
    implement(stoppedAtAdmission(harness.context, reached), { waive: false }),
  )

/** `next`'s `review` line against the flagless review over `harness`. */
const reviewAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Review), (reached) =>
    review(stoppedAtAdmission(harness.context, reached), {
      waive: true,
      attest: true,
    }),
  )

/** The verdicts a Claude line keeps, with and without the Codex model. */
const judgedAsBefore = (
  harness: Harness,
  agrees: (harness: Harness) => ReturnType<typeof implementAgrees>,
) =>
  Effect.gen(function* () {
    for (const variant of [harness, modelled(harness)]) {
      expect(yield* agrees(variant)).toEqual(allowed)
      expect(yield* agrees(claudeOff(variant))).toEqual(refused("PinMismatch"))
    }
  })

/** The last launch's argv. */
const lastArgv = (harness: Harness): ReadonlyArray<string> =>
  harness.client.launches.at(-1)?.argv ?? []

/** The value after `flag` in `argv`. */
const after = (argv: ReadonlyArray<string>, flag: string) =>
  argv[argv.indexOf(flag) + 1] ?? ""

/** Domain's Claude argv for the brief and settings `argv` names. */
const rebuilt = (
  argv: ReadonlyArray<string>,
  build: typeof claudeEditingArgv,
) =>
  build({ brief: after(argv, "-p"), settingsFile: after(argv, "--settings") })

/** Asserts `argv` holds neither `-m` nor the Codex model. */
const noCodexModel = (argv: ReadonlyArray<string>) => {
  expect(argv).not.toContain("-m")
  expect(argv.filter((arg) => arg.includes(offeredModel))).toEqual([])
}

/**
 * `argv` with what differs from run to run normalized (review F2): the
 * harness's directory, as given and as resolved, and a revision's 40 hex
 * digits (a commit's id depends on its time).
 */
const normalized = (harness: Harness, argv: ReadonlyArray<string>) =>
  argv.map((arg) =>
    [harness.dir, realpathSync(harness.dir)]
      .reduce((text, dir) => text.split(dir).join("<dir>"), arg)
      .replace(/\b[0-9a-f]{40}\b/g, "<revision>"),
  )

/** How a run configures Codex: as v0.3.1, or with the model and pair. */
type Variant = (harness: Harness) => Harness

const asBefore: Variant = (harness) => harness

const claudeImplement = (variant: Variant) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* judgedAsBefore(harness, implementAgrees)
    yield* implemented(variant(harness), claudeSuccess)
    const argv = lastArgv(harness)
    expect(argv).toEqual(rebuilt(argv, claudeEditingArgv))
    noCodexModel(argv)
    return normalized(harness, argv)
  })

const claudeReview = (variant: Variant) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* judgedAsBefore(harness, reviewAgrees)
    yield* reviewed(variant(harness), claudeReviewClean)
    const argv = lastArgv(harness)
    expect(argv[0]).toBe(Clients.Claude)
    expect(argv).toEqual(rebuilt(argv, claudeReviewArgv))
    expect(after(argv, "--model")).toBe(claudeReviewModel)
    noCodexModel(argv)
    return normalized(harness, argv)
  })

/**
 * The launch `run` captures without the Codex model and with it, each in a
 * harness of its own (review F2: the baseline is captured, not rebuilt).
 */
const sameArgv = (
  options: Parameters<typeof withHarness>[0],
  run: (
    variant: Variant,
  ) => (harness: Harness) => Effect.Effect<ReadonlyArray<string>, unknown>,
) =>
  Effect.gen(function* () {
    const before = yield* withHarness(options, run(asBefore))
    const withModel = yield* withHarness(options, run(modelled))
    expect(before.length).toBeGreaterThan(0)
    expect(withModel).toEqual(before)
  })

describe("the Codex model leaves Claude as it was", () => {
  it.effect(
    "a Claude implement: same verdicts, same argv",
    () => sameArgv({}, claudeImplement),
    repositoryHarnessMillis * 2,
  )
  it.effect(
    "a Claude review: same verdicts, same argv with its own model",
    () => sameArgv(defaultSchedule, claudeReview),
    repositoryHarnessMillis * 2,
  )
})
