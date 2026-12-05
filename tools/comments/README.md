# Lost-comments check

`bun run comments -- --rev <base>` lists every comment line in the base's
`src` and `test` TypeScript files that appears nowhere in the work tree's
comments. Run it after a restructuring that moves or splits code, such as
the house-limits cleanup of 2026-12-04, with the commit before the
restructuring as the base. Name other paths after the base to check those
instead. `lost_comments.py <old dir> <new dir>` compares two directories.

A line counts as kept when its words appear in the same order in any
file's comments. A comment that was rewrapped, moved to another module or
given a new `{@link}` module path is not reported. A comment reworded on
purpose is reported, so read the list; zero is not the goal. It is
not part of `bun run check`, since a deliberate edit is not a failure.

Exit codes: 0 nothing lost, 1 lines lost, 2 the check could not run. The
script's docstring states its blind spots. The fixtures are in
`lint-fixtures/comments/` and are tested by
`test/lint/lost-comments.test.ts`.
