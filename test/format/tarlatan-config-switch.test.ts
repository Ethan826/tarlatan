// Tarlatan's own `checks` block for the switch from `check.sh` (dogfood-27
// ruling 11, owner: the block, subject to the dry run), with a placeholder
// for the owner's checkout: `setup` copies `node_modules` and makes a fresh
// git repository, so the prose gate's `git ls-files` lists the snapshot;
// `docs`, `check` with `stopOnFailure`, `test`. It decodes under slice F's
// decoder to the whole expected value: order, argv, limits and every
// boolean. Counterexamples: a silent default; a copy-only setup.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { decodeChecksSetting } from "../../src/format/tarlatan-config-checks.ts"

/** The setup's shell command, with the owner's checkout as a placeholder. */
const setupScript = "cp -cR <owner checkout>/node_modules . && git init -q"

/** The block as the owner's configuration holds it. */
const block = {
  setup: { argv: ["sh", "-c", setupScript], timeoutSeconds: 300 },
  commands: [
    { name: "docs", argv: ["bun", "run", "docs"], timeoutSeconds: 600 },
    {
      name: "check",
      argv: ["bun", "run", "check"],
      timeoutSeconds: 900,
      stopOnFailure: true,
    },
    { name: "test", argv: ["bun", "run", "test"], timeoutSeconds: 1800 },
  ],
}

describe("tarlatan's checks block (dogfood-27 ruling 11)", () => {
  it("decodes to the whole expected setting", () => {
    expect(decodeChecksSetting(block)).toEqual(
      Result.succeed(
        Option.some({
          setup: Option.some({
            argv: ["sh", "-c", setupScript],
            timeoutSeconds: 300,
          }),
          commands: [
            {
              name: "docs",
              argv: ["bun", "run", "docs"],
              timeoutSeconds: 600,
              stopOnFailure: false,
            },
            {
              name: "check",
              argv: ["bun", "run", "check"],
              timeoutSeconds: 900,
              stopOnFailure: true,
            },
            {
              name: "test",
              argv: ["bun", "run", "test"],
              timeoutSeconds: 1800,
              stopOnFailure: false,
            },
          ],
        }),
      ),
    )
  })
})
