// The per-launch temporary directory as `TMPDIR`, `TMP` and `TEMP` for a
// Codex editor's commands (Codex editing design, "Environment and `HOME`",
// D6; coordinator ruling of 2026-12-07), and zsh's here-document prefix
// `TMPPREFIX` in it (dogfood-52 ruling 1): the profile's
// `[shell_environment_policy.set]` table names the three, in that order,
// each the launch's directory, then `TMPPREFIX` as `<directory>/zsh`, and
// nothing else. Counterexamples: only `TMPDIR`, so a tool that reads `TMP`
// or `TEMP` writes to a denied default; no `TMPPREFIX`, so a zsh
// here-document goes to the denied `/tmp/zsh`; `TMPPREFIX` set to the
// directory itself.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { codexEditingConfig } from "../../src/format/codex-editing-config.ts"
import { identity } from "./claude-settings-fixtures.ts"

const tmpDir = "/state/scratch/launch-1"
const input = {
  identity,
  codexHome: "/state/codex-home/codex",
  tmpDir,
  startTree: [],
}

describe("the Codex editing profile's temporary directory", () => {
  it("sets TMPDIR, TMP and TEMP, then TMPPREFIX, for commands", () => {
    const text = Result.getOrUndefined(codexEditingConfig(input)) ?? ""
    expect(text).toContain(
      [
        "[shell_environment_policy.set]",
        `TMPDIR = "${tmpDir}"`,
        `TMP = "${tmpDir}"`,
        `TEMP = "${tmpDir}"`,
        `TMPPREFIX = "${tmpDir}/zsh"`,
        "",
        "[",
      ].join("\n"),
    )
  })
})
