// The handoff commands' refusals (plan "Slice A2", handoff-refusals;
// "Commands and their prerequisites"; "Quiescence, inspection and
// snapshots"). Each refusal appends nothing. A command refused for its
// prerequisites runs no git command and writes no git object: staging
// happens only after the attestation and every other prerequisite pass.

// The handoff commands' refusals (plan "Slice A2", handoff-refusals;
// "Commands and their prerequisites"): a command refused for its
// prerequisites runs no git command and writes no git object, and each
// refusal appends nothing. Here: `review`, `correct` and `close
// --finished` without `--attest`, and a candidate that fails the raw
// checks.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { closeFinished } from "../../src/program/handoff.ts"
import { git } from "../runtime/git-repo.ts"
import {
  attestedReview,
  unattestedCorrect,
  unattestedReview,
} from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  stagesNothing,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"

const noAttestReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    // implement's own start snapshot runs git (dogfood-22 owner ruling 8);
    // the refused review adds none.
    const gitBefore = [...harness.gitCalls]
    yield* stagesNothing(harness, unattestedReview(harness))
    yield* refusedFor(harness, unattestedReview(harness), ["NotAttested"])
    expect(harness.gitCalls).toEqual(gitBefore)
    expect(harness.client.launches).toHaveLength(1)
  })

const noAttestCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* stagesNothing(harness, unattestedCorrect(harness))
    yield* refusedFor(harness, unattestedCorrect(harness), ["NotAttested"])
    expect(harness.client.launches).toHaveLength(2)
  })

const noAttestClose = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const unattested = closeFinished(harness.context, {
      note: "",
      attest: false,
    })
    yield* stagesNothing(harness, unattested)
    yield* refusedFor(harness, unattested, ["NotAttested"])
  })

const rawChecksFail = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* git(harness.worktree.path, "config", "core.autocrlf", "true")
    writeFileSync(`${harness.worktree.path}/crlf.txt`, "one\r\ntwo\r\n")
    yield* refusedFor(harness, attestedReview(harness), ["SnapshotRefused"])
    expect(harness.client.launches).toHaveLength(1)
  })

describe("handoff refusals", () => {
  it.effect(
    "review without --attest is refused before any git command or object",
    () => withHarness({ repository: true }, noAttestReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "correct without --attest is refused before any git command or object",
    () => withHarness({ repository: true }, noAttestCorrect),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --finished without --attest is refused before any git command " +
      "or object",
    () => withHarness({ repository: true }, noAttestClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "a candidate that fails the raw checks is refused",
    () => withHarness({ repository: true }, rawChecksFail),
    repositoryHarnessMillis,
  )
})
