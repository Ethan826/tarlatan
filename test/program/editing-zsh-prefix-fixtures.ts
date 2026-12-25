// Test helper (dogfood-52): tarlatan's environment with temporary values
// planted, an implement-review-correct cycle that captures what each
// editing launch saw as it ran (its environment, the Codex home's
// `config.toml`, and the directories that exist under the scratch root),
// and the profile a Codex editing launch publishes, written out rather
// than built from the production code.
import { Effect, Option } from "effect"
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import {
  correctedFrom,
  findingsFileOf,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** Temporary values tarlatan inherits, `TMPPREFIX` among them. */
export const planted = {
  TMPDIR: "/inherited/tmp",
  TMP: "/inherited/tmp",
  TEMP: "/inherited/tmp",
  TMPPREFIX: "/inherited/zsh",
}

/** What one editing launch saw while it ran. */
export interface Seen {
  readonly env: Readonly<Record<string, string>>
  readonly config: Option.Option<string>
  /** Each directory under the scratch root, by its real path. */
  readonly made: ReadonlyArray<string>
}

/** `harness` running over `context`. */
export const over = (harness: Harness, context: SessionContext): Harness => ({
  ...harness,
  context,
})

/** `context` with `parent` as tarlatan's environment. */
export const inheriting = (
  context: SessionContext,
  parent: Readonly<Record<string, string>>,
): SessionContext => ({
  ...context,
  capabilities: { ...context.capabilities, parentEnvironment: parent },
})

/** Whether `path` is a directory. */
const isDirectory = (path: string) => statSync(path).isDirectory()

/**
 * The directories in `root`, each by its real path, read from the file
 * system; none when there is no `root`.
 */
const directoriesIn = (root: Option.Option<string>): ReadonlyArray<string> =>
  Option.match(Option.filter(root, existsSync), {
    onNone: () => [],
    onSome: (dir) => {
      const real = realpathSync(dir)
      const pathOf = (name: string) => `${real}/${name}`
      return readdirSync(real).map(pathOf).filter(isDirectory)
    },
  })

/**
 * `script` with its edit and, as it runs, what its launch sees pushed to
 * `seen`: the environment, the `config.toml` of the Codex home under the
 * context's state directory when there is one, and the directories under
 * the context's scratch root.
 */
const capturing =
  (context: SessionContext, seen: Array<Seen>) =>
  (script: ClientScript, greeting: string): ClientScript => ({
    ...script,
    alongside: (launch: ClientLaunch) => {
      const path = codexHomePaths(context.settings.stateDir).config
      seen.push({
        env: { ...launch.env },
        config: existsSync(path)
          ? Option.some(readFileSync(path, "utf8"))
          : Option.none(),
        made: directoriesIn(context.settings.testRoots.scratchRoot),
      })
      writeFileSync(`${launch.cwd}/greeting.txt`, greeting)
    },
  })

/**
 * Copies the session's findings draft in the context's state directory to
 * the owner's findings file, and gives its path.
 */
const ownerFindingsOf = (harness: Harness) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    const { stateDir } = harness.context.settings
    const draft = `${stateDir}/${sessionId}.findings-draft.md`
    writeFileSync(findingsFileOf(harness), readFileSync(draft, "utf8"))
    return findingsFileOf(harness)
  })

/** The editor's two scripts for one cycle. */
export interface EditorScripts {
  readonly implementer: ClientScript
  readonly corrector: ClientScript
  readonly waive: boolean
}

/**
 * Opens a session over `harness`, implements, reviews and corrects with
 * `scripts`; returns what the implement and correct launches saw.
 */
export const editingCycle = (harness: Harness, scripts: EditorScripts) =>
  Effect.gen(function* () {
    const seen: Array<Seen> = []
    const capture = capturing(harness.context, seen)
    const { waive } = scripts
    yield* opened(harness)
    harness.client.enqueue(capture(scripts.implementer, "Hello, world.\n"))
    yield* implement(harness.context, { waive })
    yield* reviewed(harness)
    const findings = yield* ownerFindingsOf(harness)
    const corrector = capture(scripts.corrector, "Hello, Ada.\n")
    yield* correctedFrom(harness, findings, corrector, { waive })
    return seen
  })

/** The top-level protected names the profile always lists, in order. */
const protectedNames = [
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  ".claude",
  ".codex",
  ".agents",
  ".mcp.json",
  ".gitattributes",
  ".gitmodules",
]

/** The profile's line that leaves the protected name `name` readable. */
const readOnlyLine = (name: string) => `"${name}" = "read"`

/**
 * The Codex editing profile for the Codex home `codexHome` and the
 * launch's temporary directory `tmp`, with no nested protected path:
 * today's, with `TMPPREFIX` right after `TEMP` (dogfood-52 ruling 1).
 */
export const expectedProfile = (codexHome: string, tmp: string) =>
  [
    'default_permissions = "tl"',
    "",
    "[shell_environment_policy.set]",
    `TMPDIR = "${tmp}"`,
    `TMP = "${tmp}"`,
    `TEMP = "${tmp}"`,
    `TMPPREFIX = "${tmp}/zsh"`,
    "",
    "[permissions.tl.filesystem]",
    '":root" = "read"',
    `"${codexHome}" = "deny"`,
    `"${tmp}" = "write"`,
    "",
    '[permissions.tl.filesystem.":workspace_roots"]',
    '"." = "write"',
    ...protectedNames.map(readOnlyLine),
    "",
    "[permissions.tl.network]",
    "enabled = false",
    "",
  ].join("\n")
