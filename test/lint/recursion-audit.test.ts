// Dogfood-49b2 test fact 4 (task review F7): the audit rejects recursion,
// and holds its scan floor and named files. Each case builds a one-file
// project under the temporary directory, configured as tarlatan is (its
// eslint.config.js takes buildConfig and recursionConfig from this
// repository), and runs the vendored audit on it with its own `--root`
// and an empty approvals manifest in another directory. A clean file
// passes (the control: the project's setup is one the audit accepts); a
// recursive one exits 1 with an `unapproved-scc` finding; a `--min-files`
// above the file count, or an `--expect-file` that does not exist, exits
// nonzero. Counterexamples: an audit that only checks the variable, or
// ignores the floor and the named files.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import {
  type Run,
  auditScript,
  describeRun,
  emptyManifest,
  repositoryRoot,
  runBun,
  runTimeout,
  withDirectory,
} from "./recursion-run.ts"

/** The project's one source file, by its path under the project. */
const sourceFile = "src/loop.ts"

/** A source with no recursion. */
const clean = "export const double = (n: number): number => n + n\n"

/** A source with a direct self call. */
const recursive =
  "export const depth = (n: number): number =>\n" +
  "  n <= 0 ? 0 : 1 + depth(n - 1)\n"

/** The project's tsconfig.json. */
const tsconfig =
  '{ "compilerOptions": { "target": "ES2022", "module": "ESNext", ' +
  '"lib": ["ES2022"], "types": [], "strict": true, "noEmit": true }, ' +
  '"include": ["src"] }\n'

/** The project's eslint.config.js: tarlatan's setup, rooted there. */
const eslintConfig = [
  'import { fileURLToPath } from "node:url"',
  `import { buildConfig } from "${repositoryRoot}/eslint.rules.js"`,
  "import { recursionConfig } from",
  `  "${repositoryRoot}/eslint.rules.recursion.js"`,
  'const root = fileURLToPath(new URL(".", import.meta.url))',
  "export default [",
  "  ...buildConfig({ tsconfigRootDir: root }),",
  "  recursionConfig(root),",
  "]",
  "",
].join("\n")

/** The audit's flags beyond the root and the manifest. */
interface Bounds {
  readonly minFiles: string
  readonly expectFile: string
}

/** The floor and named file the project meets. */
const met: Bounds = { minFiles: "1", expectFile: sourceFile }

/** Writes the project into `project`, with `source` as its one file. */
const writeProject = (project: string, source: string): void => {
  mkdirSync(`${project}/src`, { recursive: true })
  writeFileSync(`${project}/package.json`, '{ "type": "module" }\n')
  writeFileSync(`${project}/tsconfig.json`, tsconfig)
  writeFileSync(`${project}/eslint.config.js`, eslintConfig)
  writeFileSync(`${project}/${sourceFile}`, source)
}

/** Runs the audit on `project` with `manifest` and `bounds`. */
const runAudit = (project: string, manifest: string, bounds: Bounds): Run =>
  runBun(
    [
      auditScript,
      "--root",
      project,
      "--source-root",
      "src",
      "--approvals",
      manifest,
      "--min-files",
      bounds.minFiles,
      "--expect-file",
      bounds.expectFile,
    ],
    project,
    {},
  )

/** The audit's run on a new project holding `source`, within `bounds`. */
const auditOn = (source: string, bounds: Bounds): Effect.Effect<Run> =>
  withDirectory("tl-recursion-approvals-", (approvals) =>
    withDirectory("tl-recursion-project-", (project) =>
      Effect.sync(() => {
        const manifest = `${approvals}/approvals.json`
        writeFileSync(manifest, emptyManifest)
        writeProject(project, source)
        return runAudit(project, manifest, bounds)
      }),
    ),
  )

/** The audit passed. */
const expectPassed = (result: Run): void => {
  expect(result.status, describeRun(result)).toBe(0)
  expect(result.stdout).toContain('"outcome":"pass"')
}

/** The audit failed (exit 1) with a finding of `category`. */
const expectFinding =
  (category: string) =>
  (result: Run): void => {
    expect(result.status, describeRun(result)).toBe(1)
    expect(result.stdout).toContain(`"category":"${category}"`)
  }

describe("the recursion audit (dogfood-49b2 fact 4)", () => {
  it.effect(
    "passes a project with no recursion",
    () => Effect.map(auditOn(clean, met), expectPassed),
    runTimeout,
  )

  it.effect(
    "rejects a recursive function as an unapproved component",
    () => Effect.map(auditOn(recursive, met), expectFinding("unapproved-scc")),
    runTimeout,
  )

  it.effect(
    "fails when fewer files than the floor are scanned",
    () =>
      Effect.map(
        auditOn(clean, { ...met, minFiles: "2" }),
        expectFinding("scan-floor"),
      ),
    runTimeout,
  )

  it.effect(
    "fails when a named file does not exist",
    () =>
      Effect.map(
        auditOn(clean, { ...met, expectFile: "src/absent.ts" }),
        expectFinding("expected-file"),
      ),
    runTimeout,
  )
})
