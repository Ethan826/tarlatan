// The names no editing agent may write at any depth (design "Protected
// paths"): instructions, skills and settings the next agent would read,
// and the git attribute and submodule files. Claude's settings deny them
// (format/claude-settings.ts), Codex's named profile marks them read-only
// (format/codex-editing-config.ts), and the end-of-step check
// (features/protected-paths.ts) judges every editing attempt by them
// (Codex editing design, D2). Defined once here, where all three reach,
// with the ignored entries' read (runtime/ignored-entries.ts) and Codex's
// brief denials (format/denials.ts).
import { Array as Arr, String } from "effect"
import { sameIgnoringCase } from "./path-containment.ts"

/**
 * The directory names, spelled once (dogfood-30 ruling 1; review finding
 * F3): {@link protectedNames} takes them in this order and
 * {@link protectedDirectoryNames} is this list.
 */
const directoryNames = [".claude", ".codex", ".agents"] as const

/**
 * The names the editing profiles protect from writes anywhere in the
 * worktree (design "Protected paths"), compared without letter case where
 * a path is judged. `.agents` follows `.codex`, the two Codex directories
 * together: Codex loads a repository's skills from `.agents/skills`
 * (dogfood-30; GitHub #4). The three directories are spelled once, in
 * {@link protectedDirectoryNames}.
 */
export const protectedNames = [
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  ...directoryNames,
  ".mcp.json",
  ".gitattributes",
  ".gitmodules",
] as const

/** One of the {@link protectedNames}, spelled as the list spells it. */
export type ProtectedName = (typeof protectedNames)[number]

/**
 * The protected names that are directories (dogfood-30 ruling 1): Claude's
 * rule builder gives each an `Edit` rule ending in `/<name>/**`, which
 * denies its contents at any depth, rather than the name alone, so a file
 * below one is not writable either. The same values {@link protectedNames}
 * spreads, so each name is spelled once.
 */
export const protectedDirectoryNames: ReadonlyArray<ProtectedName> =
  directoryNames

/**
 * Whether `name`, spelled exactly as {@link protectedNames} spells it, is
 * one of the {@link protectedDirectoryNames}.
 */
export const isProtectedDirectoryName = (name: string): boolean =>
  Arr.some(protectedDirectoryNames, (directory) => directory === name)

/** The separator of a path's components. */
const componentSeparator = "/"

/**
 * Whether one path component is a protected name, ignoring letter case
 * (owner's ruling R1, dogfood-11): on a case-insensitive volume
 * `agents.md` opens as `AGENTS.md`. Whole components only, so
 * `AGENTS.md.bak` and `.claudex` are not.
 */
export const isProtectedName = (component: string): boolean =>
  Arr.some(protectedNames, sameNameAs(component))

/**
 * Whether any component of the relative path `path` is a protected name
 * (Codex editing design, "Protected names at any depth"): `x/.claude/y`
 * and `Sub/agents.md` are; `docs/AGENTS.md.bak` is not.
 */
export const hasProtectedComponent = (path: string): boolean =>
  Arr.some(String.split(path, componentSeparator), isProtectedName)

/**
 * Whether the last component of the relative path `path` is a protected
 * name: a nested protected file or directory the Codex profile names by
 * its exact path.
 */
export const endsInProtectedName = (path: string): boolean =>
  Arr.match(String.split(path, componentSeparator), {
    onEmpty: () => false,
    onNonEmpty: (components) => isProtectedName(Arr.lastNonEmpty(components)),
  })

/** Whether a protected name equals `component`, ignoring letter case. */
const sameNameAs =
  (component: string) =>
  (name: string): boolean =>
    sameIgnoringCase(component, name)

/**
 * An ignored untracked path with a protected component and what was there
 * (Codex editing design, D2; review finding R1 of 2026-12-08): the
 * snapshots leave ignored files out, so the end-of-step check compares
 * these before and after an editing attempt. `digest` names the entry's
 * kind and content: a regular file's SHA-256, a link's text, or the kind
 * alone for anything else.
 */
export interface IgnoredEntry {
  readonly path: string
  readonly digest: string
}
