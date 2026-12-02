# Review of the dogfood-16 task draft (2026-12-01)

A fresh Opus review agent read the draft (forward-port v0.2.3's fix to
`main`) against `main`, the v0.2.3 release worktree and the patch,
read-only (it ran one read-only `git show` in the release worktree
against its instructions; nothing changed). Findings: `main`'s three
extra process modules already pass every new rule; the declarations do
not conflict; the patch's tests port, but for one renamed function. B1,
`main`-only gate cases written with `execFile` must be rewritten with
`spawn`; I1, the patch's scanner reads quoted option names, which would
open `remove-tree.ts`'s empty-environment rule; I2, reusing the shared
reader in `remove-tree.ts` would change its behaviour; I3, two
per-module test lists must name all seven modules; I4, the merged
`client-version.ts` exports; M1 to M4, the forbidden forms by reference,
the overload that changes, `main`'s `entryMembers`, and `package.json`
at 0.2.1 until v0.3.0. All folded into the task as the coordinator's
calls; none needed the owner.
