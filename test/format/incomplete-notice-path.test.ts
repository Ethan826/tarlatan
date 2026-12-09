// F1 of review mxg5wfhv-semdxg, dogfood-32 ruling 4: a task review's
// recovery names the task's path as one shell argument on one line. A
// path with a space is single-quoted; one with a line feed or another
// character that would break the line is written in ANSI-C quotes; a
// plain path stays as it is. Each word, run through bash, reaches the
// command as the one path. Counterexamples: the path inserted bare, so a
// space splits it; a line feed kept, so the notice takes two lines.
//
// New behavior, no base stub: the module is new at the base, so each case
// fails at its import there.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { spawnSync } from "node:child_process"
import { OpId } from "../../src/domain/ids.ts"
import {
  taskReviewIncompleteLine,
  taskReviewRecovery,
} from "../../src/format/incomplete-notice.ts"
import { oneLineShellWord } from "../../src/format/shell-word.ts"

/** The word between `tl task review ` and ` --include` in `recovery`. */
const pathWord = (recovery: string) =>
  recovery.slice(
    recovery.indexOf("tl task review ") + "tl task review ".length,
    recovery.lastIndexOf(" --include <file>."),
  )

/** U+00E9, a non-ASCII letter a path may hold. */
const eAcute = String.fromCodePoint(0xe9)

/** U+2028, a line separator. */
const lineSeparator = String.fromCodePoint(0x2028)

/** U+2029, a paragraph separator. */
const paragraphSeparator = String.fromCodePoint(0x2029)

/** Any line break: a line feed, a carriage return or a separator. */
const lineBreaks = new RegExp(
  `[\\n\\r${lineSeparator}${paragraphSeparator}]`,
  "u",
)

/** What bash prints for `word` with `printf '%s\n'`: the one argument. */
const echoed = (word: string) =>
  spawnSync("bash", ["-c", `printf '%s\\n' ${word}`], { encoding: "utf8" })
    .stdout

describe("the task review recovery's path", () => {
  it("quotes a path with a space as one word", () => {
    expect(taskReviewRecovery("/owner/my task.md")).toBe(
      "run the checks the reviewer could not, write their results to a " +
        "file, and run tl task review '/owner/my task.md' --include <file>.",
    )
  })

  it("leaves a plain path as it is", () => {
    expect(pathWord(taskReviewRecovery("docs/task.md"))).toBe("docs/task.md")
  })

  it("keeps a path with a line feed on one line", () => {
    const line = taskReviewIncompleteLine(
      OpId.make("op-review"),
      "denied",
      "/owner/two\nlines.md",
      Option.none(),
    )
    expect(line).not.toContain("\n")
    expect(pathWord(line)).toBe("$'/owner/two\\x0Alines.md'")
  })

  it.each([
    "/owner/my task.md",
    "/owner/it's.md",
    "/owner/two\nlines.md",
    "/owner/tab\there's\\back.md",
    `/owner/caf${eAcute} ${lineSeparator}sep.md`,
    "/owner/$(touch x).md",
  ])("reaches bash as the one argument %j", (path) => {
    const word = pathWord(taskReviewRecovery(path))
    expect(word).toBe(oneLineShellWord(path))
    expect(word).not.toMatch(lineBreaks)
    expect(echoed(word)).toBe(`${path}\n`)
  })
})
