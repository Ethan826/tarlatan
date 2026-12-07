// The new flags' usage errors through the CLI's `main` (dogfood-24 owner
// rulings 4, 7 and 19; review finding F1): a valued flag followed by any
// flag-shaped word, one the command knows or not, exits 2 naming the flag
// that lacks its value, with stdout empty; so do Codex in an editing role,
// `--reviewer` with a reviewer flag of its own and an unknown client. Each
// stops at argument parsing, before the configuration, which does not
// exist, is read. Counterexamples: a flag swallowing the next flag word;
// a misspelt flag read as a reason and refused later with exit 1.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { main } from "../../src/facade/cli.ts"
import { capturing } from "../program/production-harness-run.ts"

/** A configuration path that does not exist. */
const missingConfig = "/nonexistent/tarlatan.json"

/** Runs `main` over `words`, keeping what it printed. */
const run = (...words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", missingConfig, ...words], {}),
      Console.Console,
      capturing(out, err),
    )
    return { status, out, err: Arr.join(err, "\n") }
  })

/** Asserts `words` exit 2 with stdout empty and `message` on stderr. */
const usageError = (message: string, ...words: ReadonlyArray<string>) =>
  Effect.map(run(...words), (result) => {
    expect([result.status, result.out]).toEqual([2, []])
    expect(result.err).toContain(message)
  })

const open = ["session", "open", "--tranche", "t-1"]

const noEditingProfile =
  "Codex has no editing profile yet; only claude can implement or correct"

describe("the new flags' usage errors through main", () => {
  it.effect("refuses a value that is a flag the command does not know", () =>
    Effect.gen(function* () {
      yield* usageError(
        "--findings needs a value, not --scope",
        ...["correct", "--findings", "--scope", "--attest"],
      )
      yield* usageError(
        "--reason needs a value, not --attset",
        ...["implement", "--reason", "--attset"],
      )
    }),
  )

  it.effect("refuses a value that is one of the command's own flags", () =>
    Effect.gen(function* () {
      yield* usageError(
        "--reviewer needs a value, not --task",
        ...[...open, "--reviewer", "--task", "x"],
      )
      yield* usageError(
        "--client needs a value, not --waive",
        ...["implement", "--client", "--waive"],
      )
    }),
  )

  it.effect("refuses Codex editing, a reviewer conflict and gpt", () =>
    Effect.gen(function* () {
      const opened = [...open, "--task", "/t.md"]
      yield* usageError(
        `--implementer: ${noEditingProfile}`,
        ...[...opened, "--implementer", Clients.Codex],
      )
      yield* usageError(
        "--reviewer goes with none of",
        ...[...opened, "--reviewer", Clients.Codex],
        ...["--gate-reviewer", Clients.Claude],
      )
      yield* usageError("gpt", "implement", "--client", "gpt")
    }),
  )

  // Carried F2 of dogfood-24 (dogfood-25 owner ruling 8): the unknown
  // gate client through `main`, naming both the flag and the value.
  it.effect("refuses session open --gate-reviewer gpt naming both", () =>
    Effect.map(
      run(...open, "--task", "/t.md", "--gate-reviewer", "gpt"),
      (result) => {
        expect([result.status, result.out]).toEqual([2, []])
        expect(result.err).toContain("--gate-reviewer")
        expect(result.err).toContain("gpt")
      },
    ),
  )
})
