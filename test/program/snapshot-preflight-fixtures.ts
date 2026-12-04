// Shared step of the snapshot-preflight tests: the refusal a run gives before
// staging anything.
import { expect } from "@effect/vitest"
import { Effect } from "effect"
import {
  SnapshotPreflightRefused,
  type PreflightFinding,
} from "../../src/domain/snapshot-preflight.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import {
  commandOf,
  recordingStart,
  snapshotWith,
  type Setting,
} from "./snapshot-setting.ts"

/**
 * The commands that stage, none of which may run when the preflight refuses.
 */
const stagingCommands = ["read-tree", "add", "write-tree"]

/**
 * Takes the snapshot through a recording process call, requires the
 * preflight refusal with exactly `findings`, and requires that no staging
 * command ran.
 */
export const refusedBeforeStaging = (
  setting: Setting,
  findings: ReadonlyArray<PreflightFinding>,
) =>
  Effect.gen(function* () {
    const calls: Array<GitInvocation> = []
    const refused = yield* Effect.flip(
      snapshotWith(recordingStart(calls))(setting),
    )
    expect(refused).toEqual(new SnapshotPreflightRefused({ findings }))
    const staged = calls
      .map(commandOf)
      .filter((command) => stagingCommands.includes(command[0] ?? ""))
    expect(staged).toEqual([])
  })
