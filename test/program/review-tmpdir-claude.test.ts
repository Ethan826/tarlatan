// Dogfood-33: the Claude reviewer is unchanged. With a configured cache
// list, an inherited `TMPDIR` and a scratch directory inside the worktree,
// which would refuse a Codex review, a Claude review runs with its argv,
// its environment and its brief's denial section equal to the base's,
// written out here, makes no scratch preparation or allocation call, and
// writes no scratch directory. Counterexamples: the Codex profile or
// variables applied to Claude; Claude sharing the Codex preparation step;
// the Claude brief changed. Regression guard; passes at the base
// (fe5c0d1) but for `reviewerCacheVariables` and `ReviewScratchFiles`,
// which the base lacks.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { existsSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { review } from "../../src/program/review.ts"
import { ReviewScratchFiles } from "../../src/program/review-scratch.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { claudeWhole } from "./gate-steps.ts"
import { afterImplement } from "./handoff-steps.ts"
import { countingFiles, diskReviewScratchFiles } from "./review-tmpdir-files.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** Tarlatan's environment, with temporary and cache values set. */
const parent = {
  PATH: "/usr/bin",
  HOME: "/home/owner",
  TMPDIR: "/inherited/tmp",
  GOCACHE: "/inherited/go",
}

/** Claude's review denial section as the base has it, written out. */
const baseDenials =
  "## If something is denied\n\n" +
  "If a read is denied, that is routing, not a stop: read the same file\n" +
  "with another command you are allowed, or with your file-reading tool.\n" +
  "If the effect itself is denied (a path outside the working directory,\n" +
  "a protected path, the purpose of a refused command), quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A task fact you cannot verify with the commands you are allowed is\n" +
  "not a reason to stop: name it in your reply (as a finding if it\n" +
  "matters), and continue.\n" +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue. If you stop before the review is done,\n" +
  "write the line `Review incomplete: <reason>` on its own line, outside\n" +
  "any fence or quote, directly before your final JSON block, so the\n" +
  "review is not read as passing.\n\n## Your reply\n"

/** Claude's review argv as the base gives it, written out. */
const baseArgv = (brief: string, settingsFile: string) => [
  Clients.Claude,
  "-p",
  brief,
  "--output-format",
  "stream-json",
  "--verbose",
  "--model",
  "claude-opus-5-5",
  "--permission-mode",
  "dontAsk",
  "--permission-prompts",
  "none",
  "--settings",
  settingsFile,
  "--setting-sources",
  "project,local",
  "--strict-mcp-config",
]

const claudeUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const scratch = `${harness.worktree.path}/scratch`
    const context = {
      capabilities: {
        ...harness.context.capabilities,
        parentEnvironment: parent,
      },
      settings: {
        ...harness.context.settings,
        reviewerCacheVariables: ["GOCACHE"],
        testRoots: {
          ...harness.context.settings.testRoots,
          scratchRoot: Option.some(scratch),
        },
      },
    }
    const counted = countingFiles(diskReviewScratchFiles)
    harness.client.enqueue(claudeReviewClean)
    yield* Effect.provideService(
      review(context, { waive: true, attest: true, command: claudeWhole }),
      ReviewScratchFiles,
      counted.files,
    )
    const launch = Arr.last(harness.client.launches).pipe(Option.getOrUndefined)
    const brief = Option.getOrElse(Arr.get(launch?.argv ?? [], 2), () => "")
    const settingsFile = `${harness.dir}/claude-review-settings.json`
    expect(launch?.argv).toEqual(baseArgv(brief, settingsFile))
    expect(launch?.env).toEqual(parent)
    expect(brief).toContain(baseDenials)
    expect(brief).not.toContain("$TMPDIR")
    expect(counted.prepared).toEqual([])
    expect(counted.made).toEqual([])
    expect(existsSync(scratch)).toBe(false)
    expect(harness.warned).toEqual([])
  })

describe("the Claude reviewer (dogfood-33, unchanged)", () => {
  it.effect(
    "keeps its argv, environment and brief, and prepares no scratch",
    () => withHarness({ repository: true }, claudeUnchanged),
    repositoryHarnessMillis,
  )
})
