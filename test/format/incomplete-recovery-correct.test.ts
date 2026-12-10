// Dogfood-34 ruling 9 (task review F6), the recovery's words: a stopped
// session review that kept findings names two recoveries, `tl correct
// --findings <the kept file> --waive --attest` after the owner edits the
// file, then the back-up as before; the file's path is one shell word on
// one line (`oneLineShellWord`). With no kept findings the recovery and the
// notice are the back-up alone, byte for byte as in 0.3.3. A task review's
// line is unchanged. Counterexamples: the `correct` command offered when no
// findings were kept; a path with a space split in two; the back-up
// dropped.
//
// New behavior: at the base (v0.3.3) `sessionReviewRecoveryFrom` does not
// exist, so this file fails at its import; the 0.3.3 goldens below are
// regression guards that pass there once the import is stubbed.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { spawnSync } from "node:child_process"
import { OpId } from "../../src/domain/ids.ts"
import {
  BackUpToAttempt,
  BackUpToOpen,
} from "../../src/domain/session-commands.ts"
import {
  sessionReviewIncompleteLine,
  sessionReviewRecovery,
  sessionReviewRecoveryFrom,
  taskReviewIncompleteLine,
} from "../../src/format/incomplete-notice.ts"
import { oneLineShellWord } from "../../src/format/shell-word.ts"

const reviewOp = OpId.make("op-review")
const target = new BackUpToAttempt({ opId: OpId.make("op-implement") })

/** The back-up recovery of 0.3.3 for `target`, written out. */
const backUp033 =
  "tl back-up op-implement --note <reason> --attest, which restores the " +
  "state before the review and refunds the round unless --keep-count is " +
  "given; then run the checks the reviewer could not and record them " +
  "with tl check, or tl check waive --note <reason>; then " +
  "tl review --waive --attest."

/** The word after `--findings ` and before ` --waive` in `recovery`. */
const findingsWord = (recovery: string) =>
  recovery.slice(
    recovery.indexOf("tl correct --findings ") +
      "tl correct --findings ".length,
    recovery.indexOf(" --waive --attest;"),
  )

/** What bash prints for `word` with `printf '%s\n'`: the one argument. */
const echoed = (word: string) =>
  spawnSync("bash", ["-c", `printf '%s\\n' ${word}`], { encoding: "utf8" })
    .stdout

describe("the recovery after a stopped review (dogfood-34 ruling 9)", () => {
  it("names the correction from the kept file, then the back-up", () => {
    expect(
      sessionReviewRecoveryFrom(target, Option.some("/state/kept.md")),
    ).toBe(
      "edit the kept findings to those to correct, then " +
        "tl correct --findings /state/kept.md --waive --attest; " +
        `or ${backUp033}`,
    )
  })

  it("is the back-up alone, as in 0.3.3, with no kept findings", () => {
    expect(sessionReviewRecovery(target)).toBe(backUp033)
    expect(sessionReviewRecoveryFrom(target, Option.none())).toBe(backUp033)
    expect(sessionReviewRecoveryFrom(new BackUpToOpen(), Option.none())).toBe(
      sessionReviewRecovery(new BackUpToOpen()),
    )
  })

  it("leaves the notice without kept findings as in 0.3.3", () => {
    const line = sessionReviewIncompleteLine(
      reviewOp,
      "denied",
      target,
      Option.none(),
    )
    expect(line).toBe(
      "The reviewer marked review op-review incomplete: denied. " +
        `The review left no findings. To complete the review: ${backUp033}`,
    )
    expect(line).not.toContain("tl correct")
  })

  it("leaves a task review's notice without the correction", () => {
    const line = taskReviewIncompleteLine(
      reviewOp,
      "denied",
      "t.md",
      Option.some("/state/task-review.op-review.incomplete-findings.md"),
    )
    expect(line).not.toContain("tl correct")
    expect(line).toContain("tl task review t.md --include <file>.")
  })

  it.each([
    "/my state/s-1.op-review.incomplete-findings.md",
    "/state/it's.md",
    "/state/two\nlines.md",
  ])("passes the kept file %j to bash as one argument", (path) => {
    const line = sessionReviewIncompleteLine(
      reviewOp,
      "denied",
      target,
      Option.some(path),
    )
    expect(line).not.toContain("\n")
    const word = findingsWord(line)
    expect(word).toBe(oneLineShellWord(path))
    expect(echoed(word)).toBe(`${path}\n`)
    expect(line.indexOf("tl correct --findings")).toBeLessThan(
      line.indexOf("tl back-up"),
    )
  })
})
