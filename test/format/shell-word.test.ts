// One word of a line the owner copies into a shell (dogfood-9 finding
// F1): a plain path stays as it is, anything a shell would interpret is
// single-quoted with each apostrophe escaped, and the empty text is `''`.
import { describe, expect, it } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { shellWord } from "../../src/format/shell-word.ts"

/** What `/bin/sh` prints for `word` with `printf '%s\n'`: the argument it
 * received, then a newline. */
const echoed = (word: string) =>
  spawnSync("/bin/sh", ["-c", `printf '%s\\n' ${word}`], { encoding: "utf8" })
    .stdout

describe("shellWord", () => {
  it("leaves a path of plain characters as it is", () => {
    expect(shellWord("/Users/owner/tarlatan-state/codex-home/home")).toBe(
      "/Users/owner/tarlatan-state/codex-home/home",
    )
    expect(shellWord("a_b@c%d+e=f:g,h.i/j-k")).toBe("a_b@c%d+e=f:g,h.i/j-k")
  })

  it("quotes a space, an apostrophe and shell metacharacters", () => {
    expect(shellWord("/state dir")).toBe("'/state dir'")
    expect(shellWord("/owner's")).toBe("'/owner'\\''s'")
    expect(shellWord("/$HOME;`x`|y&z*")).toBe("'/$HOME;`x`|y&z*'")
    expect(shellWord("")).toBe("''")
  })

  it.each([
    "/owner's state dir",
    "/a b/$(touch x)",
    "/x\"y'z",
    "/tab\there",
    "/new\nline",
    "",
    "~/home",
  ])("reaches /bin/sh as the one argument %j", (text) => {
    expect(echoed(shellWord(text))).toBe(`${text}\n`)
  })
})
