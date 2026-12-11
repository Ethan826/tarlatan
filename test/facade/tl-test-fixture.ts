// Fixtures for the `tl-test` harness: the `Fixture` shape, the usual unit-test
// command, helpers that write files and launch files, and `makeFixture`, which
// builds a fixture root with a worktree. Split from tl-test-harness.ts.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  TestArgumentForms,
  type TestCommandSpec,
} from "../../src/domain/test-runs.ts"
import { node } from "./tl-test-environment.ts"

/** One fixture: its root, the worktree, the launch's temporary directory, the
 * launch file and the markers' directory. */
export interface Fixture {
  readonly root: string
  readonly worktree: string
  readonly tmpDir: string
  readonly launch: string
  readonly marks: string
}

/** The one test command most fixtures configure: plain `node` on one
 * `t/*.test.mjs` file. */
export const unitCommand = (
  overrides: Partial<TestCommandSpec> = {},
): TestCommandSpec => ({
  name: "unit",
  command: [node.path],
  files: ["t/*.test.mjs"],
  env: {},
  timeLimitSeconds: 20,
  maxFiles: 1,
  passAs: TestArgumentForms.Files,
  ...overrides,
})

/** Writes `text` at `path` under `root`, making the directories above it. */
export const writeUnder = (root: string, path: string, text: string) => {
  const parts = path.split("/")
  parts.slice(0, -1).reduce((above, part) => {
    const directory = `${above}/${part}`
    if (!existsSync(directory)) mkdirSync(directory)
    return directory
  }, root)
  writeFileSync(`${root}/${path}`, text)
}

/** Makes a fixture with `files` in the worktree and a launch file naming
 * `commands`. */
export const makeFixture = (
  files: Readonly<Record<string, string>>,
  commands: ReadonlyArray<TestCommandSpec> = [unitCommand()],
): Fixture => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tl-test-fixture-`))
  const fixture = {
    root,
    worktree: `${root}/worktree`,
    tmpDir: `${root}/tmp`,
    launch: `${root}/launch.json`,
    marks: `${root}/marks`,
  }
  mkdirSync(fixture.worktree)
  mkdirSync(fixture.tmpDir)
  mkdirSync(fixture.marks)
  Object.entries(files).forEach(([path, text]) => {
    writeUnder(fixture.worktree, path, text)
  })
  writeLaunch(fixture.launch, {
    worktree: fixture.worktree,
    tmpDir: fixture.tmpDir,
    testCommands: commands,
  })
  return fixture
}

/** Writes a launch file by hand, as tarlatan will (dogfood-11). */
export const writeLaunch = (path: string, launch: unknown) => {
  writeFileSync(path, JSON.stringify(launch))
}
