// Shared values of the argument parser's tests: a parsed configuration flag and
// a refused parse.
// Split from cli.test.ts; its full header is in cli.test.ts.
import { expect } from "@effect/vitest"
import { Result } from "effect"
import { parseArguments } from "../../src/facade/cli-arguments.ts"
import { UsageError } from "../../src/facade/cli-flags.ts"

export const config = ["--config", "/etc/tarlatan.json"]

export const refused = (...argv: ReadonlyArray<string>) => {
  const result = parseArguments(argv)
  expect(Result.isFailure(result)).toBe(true)
  expect(Result.isFailure(result) && result.failure).toBeInstanceOf(UsageError)
}
