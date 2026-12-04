// The preflight walk of a worktree and its findings, apart from
// snapshot.ts because it reads the tree before any snapshot exists.
import { Schema } from "effect"
import { FileKind } from "./attributes.ts"
import { GitText } from "./worktree.ts"

/**
 * One entry of a directory as the preflight walk found it with `lstat`,
 * never through a link at the entry: its name, decoded as strict UTF-8,
 * and its kind.
 */
export const WalkedChild = Schema.Struct({ name: GitText, kind: FileKind })
/** One entry of a walked directory; see {@link WalkedChild}. */
export type WalkedChild = typeof WalkedChild.Type

/** The base revision's tree holds a gitlink (mode 160000) at the path. */
export class GitlinkInBase extends Schema.TaggedClass<GitlinkInBase>()(
  "GitlinkInBase",
  { path: GitText },
) {}

/**
 * A covered directory holds a `.git` entry of any kind, so `add -A` would
 * stage it as a gitlink or skip the files under its git directory.
 */
export class NestedRepository extends Schema.TaggedClass<NestedRepository>()(
  "NestedRepository",
  { path: GitText },
) {}

/**
 * A covered path is neither a regular file, a directory nor a symbolic
 * link (a FIFO, a socket or a device), which `add -A` silently leaves out.
 */
export class SpecialFile extends Schema.TaggedClass<SpecialFile>()(
  "SpecialFile",
  { path: GitText },
) {}

/**
 * A covered directory could not be listed, one of its entries could not
 * be inspected, or an entry's name is not valid UTF-8; `.` is the
 * worktree's top level.
 */
export class WalkUnreadable extends Schema.TaggedClass<WalkUnreadable>()(
  "WalkUnreadable",
  { path: GitText, reason: Schema.String },
) {}

/** One reason the preflight refuses; see {@link PreflightFinding}. */
export const PreflightFinding = Schema.Union([
  GitlinkInBase,
  NestedRepository,
  SpecialFile,
  WalkUnreadable,
])
/** What the preflight walk found that the snapshot cannot cover exactly. */
export type PreflightFinding = typeof PreflightFinding.Type

const snapshotPreflightRefusedClass =
  Schema.TaggedError<SnapshotPreflightRefused>()
/**
 * The preflight refused the worktree before anything was staged: no
 * `read-tree`, `add` or `write-tree` ran. Lists every finding.
 */
export class SnapshotPreflightRefused extends snapshotPreflightRefusedClass(
  "SnapshotPreflightRefused",
  { findings: Schema.Array(PreflightFinding) },
) {}

/**
 * The walk descends into the directory at `path`; when `unlessIgnored`,
 * only after `git check-ignore` says the directory is not ignored.
 */
export class WalkInto extends Schema.TaggedClass<WalkInto>()("WalkInto", {
  path: GitText,
  unlessIgnored: Schema.Boolean,
}) {}

/**
 * The walk records `finding`; when `unlessIgnored`, only after `git
 * check-ignore` says its path is not ignored.
 */
export class WalkFound extends Schema.TaggedClass<WalkFound>()("WalkFound", {
  finding: PreflightFinding,
  unlessIgnored: Schema.Boolean,
}) {}

/** One step the walk takes for a listed directory; see {@link WalkStep}. */
export const WalkStep = Schema.Union([WalkInto, WalkFound])
/** What the walk does next for one entry of a listed directory. */
export type WalkStep = typeof WalkStep.Type
