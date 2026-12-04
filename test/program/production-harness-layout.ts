// The disposable layout of the production harness: an owner repository, a
// state directory, a ledger directory and a configuration file.
import { Effect } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { makeRepo } from "../runtime/git-repo.ts"
import {
  pins,
  fakeClaude,
  fakeCodex,
  script,
} from "./production-harness-clients.ts"

/** Where everything of one test lives; every path is canonical. */
export interface Layout {
  readonly root: string
  readonly owner: string
  readonly state: string
  readonly ledgerDir: string
  readonly supervisor: string
  readonly bin: string
  /** Where the fake clients record what they were given. */
  readonly record: string
  readonly configPath: string
  readonly taskFile: string
}

/** What one CLI run printed and its exit status. */
export interface CliRun {
  readonly status: number
  readonly out: ReadonlyArray<string>
  readonly err: ReadonlyArray<string>
}

/** How long a test's ledger read waits for a writer, in milliseconds. */
export const ledgerBusyMillis = 1_000

/** Owner read, write and execute; group and others read and execute. */
export const executableMode = 0o755

/** A heredoc body that prints `lines`, one per line. */
export const printed = (lines: ReadonlyArray<string>) =>
  `cat <<'TARLATAN_EOF'\n${lines.join("\n")}\nTARLATAN_EOF\n`

/**
 * A fresh layout under a canonical temporary directory, with the owner
 * repository made.
 */
const makeLayout = Effect.gen(function* () {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-production-`))
  const layout: Layout = {
    root,
    owner: `${root}/owner`,
    state: `${root}/state`,
    ledgerDir: `${root}/ledger`,
    supervisor: `${root}/supervisor`,
    bin: `${root}/bin`,
    record: `${root}/record`,
    configPath: `${root}/config.json`,
    taskFile: `${root}/task.md`,
  }
  for (const directory of [
    layout.state,
    layout.ledgerDir,
    layout.bin,
    layout.record,
  ])
    mkdirSync(directory)
  script(`${layout.bin}/claude`, fakeClaude)
  script(`${layout.bin}/codex`, fakeCodex)
  writeFileSync(layout.taskFile, "Add a greeting.\n")
  yield* makeRepo(root, "owner")
  writeConfig(layout, configOf(layout))
  return layout
})

/** Runs `use` over a fresh layout and removes it afterwards. */
export const withLayout = <A, E>(
  use: (layout: Layout) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(makeLayout, use, (layout) =>
    Effect.sync(() => {
      rmSync(layout.root, { recursive: true, force: true })
    }),
  )

/** The configuration of `layout`, with `overrides` replacing top-level keys. */
export const configOf = (
  layout: Layout,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  projectId: "alpha",
  stateDir: layout.state,
  ownerCheckout: layout.owner,
  supervisor: { path: layout.supervisor, name: "t" },
  ledgerDir: layout.ledgerDir,
  attributeAllowance: { rootLines: [] },
  pins,
  ...overrides,
})

/** Writes `config` as the JSON file at `path` (the layout's own by default). */
export const writeConfig = (
  layout: Layout,
  config: Record<string, unknown>,
  path = layout.configPath,
) => {
  writeFileSync(path, JSON.stringify(config))
  return path
}
