// Codex's review and editing argvs as v0.3.1 builds them, written out
// rather than built (dogfood-31 ruling 4): with the default model each
// argv must stay these bytes, and with another model only the value after
// `-m` may differ ({@link withModel}). Domain's golden
// (`test/domain/codex-model-argv.test.ts`) and the callers' captured argvs
// (`test/program/codex-model-review.test.ts`) compare against them.
import { Array as Arr } from "effect"
import { Clients } from "../../../src/domain/clients.ts"

/** The tool and isolation switches both argvs share, as v0.3.1 has them. */
const shared = [
  "--strict-config",
  "--ignore-rules",
  "-c",
  "skills.bundled.enabled=false",
  "--disable",
  "plugins",
  "--disable",
  "apps",
  "--disable",
  "hooks",
  "--disable",
  "multi_agent",
  "--disable",
  "goals",
  "--disable",
  "memories",
  "--disable",
  "image_generation",
  "-c",
  "agents.enabled=false",
  "-c",
  'web_search="disabled"',
  "-c",
  "tools.experimental_request_user_input.enabled=false",
]

/** v0.3.1's model flags. */
const modelFlags = [
  "-m",
  "gpt-6.2-sol",
  "-c",
  'model_reasoning_effort="medium"',
  "-c",
  'cli_auth_credentials_store="file"',
]

/** v0.3.1's review argv for `brief`, its final message to `lastMessageFile`. */
export const reviewArgvV031 = (
  lastMessageFile: string,
  brief: string,
): ReadonlyArray<string> => [
  Clients.Codex,
  "exec",
  "--sandbox",
  "read-only",
  "-c",
  'approval_policy="never"',
  ...modelFlags,
  "--ignore-user-config",
  ...shared,
  "--json",
  "--output-last-message",
  lastMessageFile,
  "--",
  brief,
]

/**
 * v0.3.1's editing argv for `brief` in `worktree`, its final message to
 * `lastMessageFile`.
 */
export const editingArgvV031 = (
  lastMessageFile: string,
  worktree: string,
  brief: string,
): ReadonlyArray<string> => [
  Clients.Codex,
  "exec",
  "-c",
  'approval_policy="never"',
  ...modelFlags,
  ...shared,
  "--json",
  "--output-last-message",
  lastMessageFile,
  "-C",
  worktree,
  "--",
  brief,
]

/**
 * v0.3.1's review argv `argv` with dogfood-33's profile delta: `--sandbox
 * read-only` dropped and `permissions` inserted immediately before `-m`.
 */
export const withReviewProfile = (
  argv: ReadonlyArray<string>,
  permissions: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const withoutSandbox = Arr.filter(argv, isNotSandboxFlag(argv))
  const at = withoutSandbox.indexOf("-m")
  return [
    ...Arr.take(withoutSandbox, at),
    ...permissions,
    ...Arr.drop(withoutSandbox, at),
  ]
}

/** Whether the element at `index` is neither `--sandbox` nor its value. */
const isNotSandboxFlag =
  (argv: ReadonlyArray<string>) =>
  (arg: string, index: number): boolean =>
    arg !== "--sandbox" && argv[index - 1] !== "--sandbox"

/** `argv` with the element after `-m` replaced by `model`. */
export const withModel = (
  argv: ReadonlyArray<string>,
  model: string,
): ReadonlyArray<string> => {
  const at = argv.indexOf("-m") + 1
  return Arr.map(argv, (arg, index) => (index === at ? model : arg))
}

/** The indices at which `left` and `right` differ, a length counting too. */
export const differingIndices = (
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>,
): ReadonlyArray<number> =>
  Arr.filter(
    Arr.makeBy(Math.max(left.length, right.length), (index) => index),
    (index) => left[index] !== right[index],
  )
