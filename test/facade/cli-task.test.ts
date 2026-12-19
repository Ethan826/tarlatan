// The parser's `task review` and `task status` (dogfood-17, review I5):
// the positional task file, a repeated `--include` for `task review` only,
// in order, and `--json` for `task status` only; anything else is a usage
// error. The usage text names both commands.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  parseArguments,
  RunTaskReview,
  ShowTaskStatus,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { UsageError } from "../../src/facade/cli-flags.ts"

const config = ["--config", "/etc/tarlatan.json"]

const parsed = (...words: ReadonlyArray<string>) =>
  Result.getOrUndefined(parseArguments([...config, ...words]))?.command

const refused = (...words: ReadonlyArray<string>) => {
  const result = parseArguments([...config, ...words])
  expect(Result.isFailure(result) && result.failure).toBeInstanceOf(UsageError)
}

describe("task review", () => {
  it("reads the client override anywhere among include pairs", () => {
    const argumentsOf = [
      [
        "--client",
        Clients.Claude,
        "/t.md",
        "--include",
        "--client",
        "--follow",
      ],
      [
        "/t.md",
        "--include",
        "--client",
        "--client",
        Clients.Claude,
        "--follow",
      ],
      [
        "--include",
        "--client",
        "--follow",
        "/t.md",
        "--client",
        Clients.Claude,
      ],
    ]
    for (const words of argumentsOf) {
      expect(parsed("task", "review", ...words)).toEqual(
        new RunTaskReview({
          taskFile: "/t.md",
          includes: ["--client"],
          client: Clients.Claude,
          follow: true,
        }),
      )
    }
  })

  it("refuses invalid, missing and duplicate client values", () => {
    refused("task", "review", "/t.md", "--client", "gpt")
    refused("task", "review", "/t.md", "--client")
    refused("task", "review", "/t.md", "--client", "--follow")
    refused(
      "task",
      "review",
      "/t.md",
      "--client",
      Clients.Claude,
      "--client",
      Clients.Codex,
    )
  })

  it("parses the task file alone and with repeated includes, in order", () => {
    expect(parsed("task", "review", "/plans/task.md")).toEqual(
      new RunTaskReview({
        taskFile: "/plans/task.md",
        includes: [],
        follow: false,
      }),
    )
    expect(
      parsed(
        "task",
        "review",
        "/plans/task.md",
        "--include",
        "/plans/b.md",
        "--include",
        "/plans/a.md",
      ),
    ).toEqual(
      new RunTaskReview({
        taskFile: "/plans/task.md",
        includes: ["/plans/b.md", "/plans/a.md"],
        follow: false,
      }),
    )
  })

  it(
    "refuses no task file, an include with no file, an unknown argument and " +
      "--json",
    () => {
      refused("task", "review")
      refused("task", "review", "--include", "/plans/a.md")
      refused("task", "review", "/plans/task.md", "--include")
      refused("task", "review", "/plans/task.md", "/plans/other.md")
      refused("task", "review", "/plans/task.md", "--json")
    },
  )
})

describe("task status", () => {
  it("parses the task file with and without --json", () => {
    expect(parsed("task", "status", "/plans/task.md")).toEqual(
      new ShowTaskStatus({ taskFile: "/plans/task.md", json: false }),
    )
    expect(parsed("task", "status", "/plans/task.md", "--json")).toEqual(
      new ShowTaskStatus({ taskFile: "/plans/task.md", json: true }),
    )
  })

  it("refuses no task file, --include and a second --json", () => {
    refused("task", "status")
    refused("task", "status", "/plans/task.md", "--include", "/plans/a.md")
    refused("task", "status", "/plans/task.md", "--json", "--json")
  })

  it("refuses --include with any other command", () => {
    refused("implement", "--include", "/plans/a.md")
    refused(
      "session",
      "open",
      "--tranche",
      "t-1",
      "--task",
      "/plans/task.md",
      "--include",
      "/plans/a.md",
    )
  })
})

describe("usage", () => {
  it("names task review and task status", () => {
    expect(usage).toContain(
      "task review [--client claude|codex] <task file> [--include <file>]...",
    )
    expect(usage).toContain("task status <task file> [--json]")
  })
})
