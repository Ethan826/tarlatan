import { expect } from "@effect/vitest"
import { Result } from "effect"
import { parseArguments, UsageError } from "../../src/facade/cli-arguments.ts"

export const config = ["--config", "/etc/tarlatan.json"]

export const refused = (...argv: ReadonlyArray<string>) => {
  const result = parseArguments(argv)
  expect(Result.isFailure(result)).toBe(true)
  expect(Result.isFailure(result) && result.failure).toBeInstanceOf(UsageError)
}
