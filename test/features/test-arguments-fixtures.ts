// Shared steps of the test-arguments tests: a test command's spec and the
// reason a refusal gives.
import {
  TestArgumentForms,
  type TestCommandSpec,
} from "../../src/domain/test-runs.ts"
import { Result } from "effect"

export const spec = (
  overrides: Partial<TestCommandSpec> = {},
): TestCommandSpec => ({
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 60,
  maxFiles: 3,
  passAs: TestArgumentForms.Files,
  ...overrides,
})

/** The refusal's reason and argument, or "accepted". */
export const reasonOf = (
  result: Result.Result<
    unknown,
    { readonly reason: string; readonly argument: string }
  >,
) =>
  Result.match(result, {
    onSuccess: () => "accepted",
    onFailure: (refused) => `${refused.reason} ${refused.argument}`,
  })
