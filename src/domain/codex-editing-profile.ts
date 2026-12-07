// Codex's editing profile, for the implementer and the corrector (design
// 2026-12-07-codex-editing-design.md, "The editing launch"; owner
// approval of 2026-12-07, D1 to D14). The argv is data built from the
// brief, the last-message file and the worktree; the containment comes
// from the named permission profile `tl` that tarlatan writes into its
// Codex home's `config.toml` (Format's codex-editing-config.ts), which
// the argv loads by leaving out `--ignore-user-config`.
import { type Array as Arr, Schema } from "effect"
import { Clients } from "./clients.ts"
import {
  codexApprovalFlags,
  codexIsolationFlags,
  codexModelFlags,
  codexToolFlags,
} from "./codex-flags.ts"

/** What the Codex editing profile is built from. */
export interface CodexEditingProfileInput {
  /** The prompt Codex receives. */
  readonly brief: string
  /** Where Codex writes its final message, the editor's handoff. */
  readonly lastMessageFile: string
  /** The supervisor worktree, Codex's working root (`-C`). */
  readonly worktree: string
}

/**
 * The editing profile as the coordinator verified it: probes p1 to p3 and
 * E1, E2 of 2026-12-07 (research/live/codex-editing-probe-2026-12-07.md)
 * ran the argv and the named profile on `codex-cli 0.170.0`, exactly as
 * `codex --version` prints it, with `gpt-6.2-sol` at `medium` (owner,
 * D8). A new pin needs F1 to F5, E1 and E2 rerun, not only `--version`:
 * containment rests on defaults no flag shows (design "The pin").
 */
export const verifiedEditingProfile = {
  codexVersion: "codex-cli 0.170.0",
  model: "gpt-6.2-sol",
  effort: "medium",
} as const

/**
 * Codex's editing argv (design "Argv"): `codex exec -c
 * approval_policy="never" -m <model> -c model_reasoning_effort="<effort>"
 * -c cli_auth_credentials_store="file" --strict-config --ignore-rules -c
 * skills.bundled.enabled=false --disable plugins --disable apps --disable
 * hooks`, the tool switches, then `--json --output-last-message <file> -C
 * <worktree> -- <brief>`, with the model and effort of
 * {@link verifiedEditingProfile}. It has no `--sandbox`, which would
 * override the named profile (SOURCE
 * `config/src/permission_config.rs:45-47`), and no `--ignore-user-config`,
 * which would skip the profile's file (SOURCE
 * `config/src/loader/mod.rs:550-566`). No bypass flag and no `resume`; the
 * `--` ends the options, so a brief that starts with `-` is still the
 * prompt.
 */
export const codexEditingArgv = (
  input: CodexEditingProfileInput,
): Arr.NonEmptyReadonlyArray<string> => [
  Clients.Codex,
  "exec",
  ...codexApprovalFlags,
  ...codexModelFlags(verifiedEditingProfile),
  ...codexIsolationFlags,
  ...codexToolFlags,
  "--json",
  "--output-last-message",
  input.lastMessageFile,
  "-C",
  input.worktree,
  "--",
  input.brief,
]

const writablePathsNeedClaudeClass =
  Schema.TaggedError<WritablePathsNeedClaude>()
/**
 * A Codex `implement` or `correct` with test commands that name
 * `writablePaths` (Codex editing design, "Environment and `HOME`"; owner,
 * D5): the cache roots lie under the owner's `HOME`, which a Codex editor
 * does not get, so `paths` would mean nothing to it. A refusal, raised
 * before admission; such a launch needs Claude in v0.3.0.
 */
export class WritablePathsNeedClaude extends writablePathsNeedClaudeClass(
  "WritablePathsNeedClaude",
  { paths: Schema.NonEmptyArray(Schema.String) },
) {}
