import { expect, it } from "@effect/vitest"
import { Console, Effect } from "effect"
import { vi } from "vitest"
import { main } from "../../src/facade/cli.ts"
import { capturing } from "../program/production-harness-run.ts"
import { repositoryMillis } from "../runtime/git-repo.ts"

type Configuration = typeof import("../../src/program/production-target.ts")

const forbiddenRead = vi.hoisted(() =>
  vi.fn(() => Effect.die("--version reached a configuration or store read")),
)

vi.mock("../../src/program/production-target.ts", (importOriginal) =>
  importOriginal<Configuration>().then((module) => ({
    ...module,
    readConfiguration: forbiddenRead,
  })),
)

vi.mock("../../src/runtime/state-read.ts", (importOriginal) =>
  importOriginal<typeof import("../../src/runtime/state-read.ts")>().then(
    (module) => ({ ...module, openLogReader: forbiddenRead }),
  ),
)

vi.mock("../../src/program/status-ledger.ts", (importOriginal) =>
  importOriginal<typeof import("../../src/program/status-ledger.ts")>().then(
    (module) => ({ ...module, ledgerTaken: forbiddenRead }),
  ),
)

it.live(
  "new behavior: version never reads configuration, state or ledger",
  () =>
    Effect.gen(function* () {
      const out: Array<string> = []
      const err: Array<string> = []
      const options = ["--config", "/missing.json", "--version"]
      const code = yield* Effect.provideService(
        main(options, {}),
        Console.Console,
        capturing(out, err),
      )
      expect(forbiddenRead).not.toHaveBeenCalled()
      expect(code).toBe(0)
      expect(out).toHaveLength(1)
      expect(err).toEqual([])
    }),
  repositoryMillis,
)
