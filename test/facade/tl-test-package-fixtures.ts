// Fixtures of the dogfood-36 `tl-test` tests: a stub runner that writes a
// start marker and prints, as one JSON line, the arguments it was given
// after its own script; a command of either form that runs it; and a
// fixture holding test files under `t/`, `t/sub/` and `app/.../`, a link
// and a directory named like a test file; and a run that also records the
// requests `tl-test` sent its holder. Like every run of this harness,
// these come back DID NOT START inside the agent's sandbox; the owner's
// check runs them.
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { Result, Schema } from "effect"
import { HolderRequestJson } from "../../src/domain/test-holder.ts"
import {
  TestArgumentForms,
  type TestArgumentForm,
  type TestCommandSpec,
} from "../../src/domain/test-runs.ts"
import {
  baseEnv,
  node,
  runBoundMillis,
  tlTestScript,
} from "./tl-test-environment.ts"
import { type Fixture, makeFixture, unitCommand } from "./tl-test-fixture.ts"
import {
  type Finished,
  linesOf,
  runBounded,
  runTlTest,
} from "./tl-test-running.ts"

/** The stub runner's path in the worktree; no pattern matches it. */
export const stubPath = "runner/stub.mjs"

/**
 * The stub runner: marks its start in the fixture's markers directory,
 * beside the worktree it runs in, then prints its arguments.
 */
const stubRunner =
  'import { writeFileSync } from "node:fs";\n' +
  'writeFileSync(process.cwd() + "/../marks/started", "");\n' +
  "console.log(JSON.stringify(process.argv.slice(2)));\n"

/**
 * The patterns: test files under `t/`, and under a directory named `...`,
 * which `**` does not cross since its name begins with a dot.
 */
export const stubPatterns = ["t/**/*_test.mjs", "app/.../*_test.mjs"]

/** The command running the stub runner, passing files in `form`. */
export const stubCommand = (
  form: TestArgumentForm,
  overrides: Partial<TestCommandSpec> = {},
): TestCommandSpec =>
  unitCommand({
    command: [node.path, stubPath],
    files: stubPatterns,
    maxFiles: 3,
    passAs: form,
    ...overrides,
  })

/**
 * A fixture whose one command runs the stub runner in `form`, with test
 * files `t/a_test.mjs`, `t/b_test.mjs`, `t/sub/c_test.mjs` and
 * `app/.../x_test.mjs`, the link `t/l_test.mjs` to `t/a_test.mjs`, and the
 * directory `t/d_test.mjs`.
 */
export const stubFixture = (
  form: TestArgumentForm,
  overrides: Partial<TestCommandSpec> = {},
): Fixture => {
  const fixture = makeFixture(
    {
      [stubPath]: stubRunner,
      "t/a_test.mjs": "",
      "t/b_test.mjs": "",
      "t/sub/c_test.mjs": "",
      "app/.../x_test.mjs": "",
      "t/d_test.mjs/keep": "",
    },
    [stubCommand(form, overrides)],
  )
  symlinkSync(
    `${fixture.worktree}/t/a_test.mjs`,
    `${fixture.worktree}/t/l_test.mjs`,
  )
  return fixture
}

/** What a run showed: its status, its lines, and whether the runner started. */
export interface Shown {
  readonly status: number | null
  readonly lines: ReadonlyArray<string>
  readonly started: boolean
}

/** Runs `tl-test` with `args` on a fresh fixture in `form`. */
export const shownIn = (
  form: TestArgumentForm,
  args: ReadonlyArray<string>,
  overrides: Partial<TestCommandSpec> = {},
): Shown => {
  const fixture = stubFixture(form, overrides)
  const run: Finished = runTlTest(fixture, args)
  return {
    status: run.status,
    lines: run.lines,
    started: existsSync(`${fixture.marks}/started`),
  }
}

/**
 * A module Node loads into `tl-test` before its entry (`--import`): it
 * wraps `child_process.spawn`, which `test-group.ts` imports, so that what
 * `tl-test` writes on a child's fd 3, the holder's request, is also
 * appended to `request.jsonl` beside the module (correction F3). It
 * changes nothing `tl-test` sends.
 */
const requestRecorder =
  'import childProcess from "node:child_process";\n' +
  'import { appendFileSync } from "node:fs";\n' +
  'import { syncBuiltinESMExports } from "node:module";\n' +
  'const kept = new URL("./request.jsonl", import.meta.url);\n' +
  "const spawn = childProcess.spawn;\n" +
  "childProcess.spawn = (...args) => {\n" +
  "  const child = spawn(...args);\n" +
  "  const channel = child.stdio[3];\n" +
  "  if (channel) {\n" +
  "    const write = channel.write.bind(channel);\n" +
  "    channel.write = (chunk, ...rest) => {\n" +
  "      appendFileSync(kept, String(chunk));\n" +
  "      return write(chunk, ...rest);\n" +
  "    };\n" +
  "  }\n" +
  "  return child;\n" +
  "};\n" +
  "syncBuiltinESMExports();\n"

/** Decodes one request line. */
const decodedRequest = Schema.decodeUnknownResult(HolderRequestJson)

/** The marker of a request line that did not decode. */
const undecoded = { argv: ["the request did not decode"] }

/** A recorded request line, decoded; a marker argv when it does not decode. */
const requestOf = (line: string): { readonly argv: ReadonlyArray<string> } =>
  Result.getOrElse(decodedRequest(line), () => undecoded)

/** What a run showed, with the requests `tl-test` sent its holder. */
export interface ShownWithRequests extends Shown {
  readonly requests: ReadonlyArray<{
    readonly argv: ReadonlyArray<string>
  }>
}

/**
 * Runs `tl-test` with `args` on a fresh fixture in `form`, as
 * {@link shownIn}, with {@link requestRecorder} loaded, and returns each
 * holder request it sent besides what it showed.
 */
export const shownWithRequests = (
  form: TestArgumentForm,
  args: ReadonlyArray<string>,
): ShownWithRequests => {
  const fixture = stubFixture(form)
  const recorder = `${fixture.root}/request-recorder.mjs`
  writeFileSync(recorder, requestRecorder)
  const run = runBounded(
    [`--import=file://${recorder}`, tlTestScript, fixture.launch, ...args],
    { cwd: fixture.root, env: baseEnv },
    runBoundMillis,
  )
  const kept = `${fixture.root}/request.jsonl`
  const requests = existsSync(kept)
    ? linesOf(readFileSync(kept, "utf8")).map(requestOf)
    : []
  return {
    status: run.status,
    lines: run.lines,
    started: existsSync(`${fixture.marks}/started`),
    requests,
  }
}

/**
 * The arguments line the stub runner prints for `argv`, as `tl-test` shows
 * it: prefixed `| ` like every line of the output's tail (`test-tail.ts`).
 */
export const argvLine = (argv: ReadonlyArray<string>): string =>
  `| ${JSON.stringify(argv)}`

/** The two forms, for tests that compare them. */
export const bothForms = [
  TestArgumentForms.Files,
  TestArgumentForms.Package,
] as const
