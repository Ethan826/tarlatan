# Account of session mycb7stw-g5bdqo

- Session: mycb7stw-g5bdqo, closed
- Base: 973ca86909daa5a94283650670feda9c64719aff
- Final tree: d98b86b186402b7c61e6fd0bf2e59d118851f456
- Self-check: passed
- Complete: yes
- Not covered: ignored and excluded files are never in a kept tree
- Not covered: anything outside the snapshots is not covered
- Not covered: a case-only rename on a case-insensitive file system may not reach the tree

## Rows

1. implementer, at 10020 (op mycb89fo-mmkpi2): 0f2c6be163b7570dd628376a3033e11d3e541183 to da9d43f7dd96066f2e5c43110e183cf29895f0c2, 17 paths
2. logged change, at 10022 (op mycbx8sm-sode75): da9d43f7dd96066f2e5c43110e183cf29895f0c2 to 7e4a5b180e15fa01d3f547d611b8aace1a04a5ab, 5 paths
3. logged change, at 10042 (op mycc6mw0-1ti8wc): 7e4a5b180e15fa01d3f547d611b8aace1a04a5ab to 17d558f9a14522a76772ebaf4be88376d840b2d2, 2 paths
4. correction 1, at 10056 (op mycc71wm-7gf18t): 17d558f9a14522a76772ebaf4be88376d840b2d2 to d6bbc5c6caed108f5e91bb161a9f795779207277, 10 paths
5. logged change, at 10058 (op myccisue-spm2nv): d6bbc5c6caed108f5e91bb161a9f795779207277 to 3298e1978b653680843e87e69ff2ca7a71d27bfa, 1 paths
6. logged change, at 10077 (op myce30vu-9iz95p): 3298e1978b653680843e87e69ff2ca7a71d27bfa to 9ec1cad7516ab69e5b084ab2a7bdfefc1c31e0af, 7 paths
7. logged change, at 10100 (op mycfc2zf-5pig): 9ec1cad7516ab69e5b084ab2a7bdfefc1c31e0af to 7674fa3b31c5da164cdd13bbf09b13142a6b040f, 1 paths
8. correction 2, at 10114 (op mycfcc95-bl6gmv): 7674fa3b31c5da164cdd13bbf09b13142a6b040f to 03ed027614081984feec170b2f4300f9a7ef2495, 6 paths
9. logged change, at 10116 (op mycfkpnh-e2xy7v): 03ed027614081984feec170b2f4300f9a7ef2495 to ed19bd48fc4af42fca9751d59b5b86eece07c7bb, 2 paths
10. logged change, at 10118 (op mycfv2vg-l190tp): ed19bd48fc4af42fca9751d59b5b86eece07c7bb to bb87123132750871ae8aa2f84253861a8c28f9d1, 3 paths
11. logged change, at 10153 (op mycgi7yr-ew9bns): bb87123132750871ae8aa2f84253861a8c28f9d1 to d98b86b186402b7c61e6fd0bf2e59d118851f456, 6 paths

## Justification

- row 1, implementer: task `/Users/ethan/Desktop/tarlatan-state/mycb7stw-g5bdqo.task.md`, digest f1dbcd10b53442e76a8246a56c6e98a5f1176e1758c63e473307e4a8cf5a6d07
- row 1, implementer: prior work present at open: none
- row 2, logged change: note: Ruling 2 and the section Documents: effect and @effect/vitest 4.2.3, and TypeScript 7.1.2 as @typescript/native, which the check script starts by path (package.json, bun.lock, docs/stability-watch.json); the four entries in docs/dependency-intake.md; evidence.py made executable, which the implementer could not do. With these packages, bun run check, bun run docs, and the tests in test/docs and test/tools passed in the supervisor worktree.
- row 2, logged change: names no finding
- row 3, logged change: note: Answers F4 of review mycc2osp-lfqmmt: docs/backlog.md, Q9 names evidence.py and Q19 says that dogfood-58 did the work and that the pin is 4.2.3. Also the README's example of the evidence file: the MUTANT lines have the three spaces and the file name that ci_mutants.py prints, as R4 announced.
- row 3, logged change: names no finding
- row 4, correction 1: corrects review mycc2osp-lfqmmt
- row 4, correction 1: findings copy `/Users/ethan/Desktop/tarlatan-state/mycb7stw-g5bdqo.mycc2osp-lfqmmt.94ca280069777b2f2c95efede085172e1a077be2448581655912f2b57217726e.findings.md`
- row 4, correction 1: finding mycc2osp-lfqmmt:F1 (major), path `tools/coordinator/evidence.py`: answered by correction 1; not overruled; no settlement recorded
- row 4, correction 1: finding mycc2osp-lfqmmt:F2 (minor), path `tools/coordinator/evidence.py`: answered by correction 1; not overruled; no settlement recorded
- row 4, correction 1: finding mycc2osp-lfqmmt:F3 (minor), path `test/tools/evidence-fixtures.ts`: answered by correction 1; not overruled; no settlement recorded
- row 4, correction 1: finding mycc2osp-lfqmmt:F4 (minor), path `docs/backlog.md`: answered by correction 1; not overruled; no settlement recorded
- row 4, correction 1: finding mycc2osp-lfqmmt:F5 (minor), path `tools/coordinator/evidence.py`: answered by correction 1; not overruled; no settlement recorded
- row 4, correction 1: owner's notes:

```
The coordinator wrote these notes. Keep the behavior of ruling 7 otherwise as it is. The worktree now has effect 4.2.3 and TypeScript 7 installed, and you still must not edit `package.json` or `bun.lock`. Do not write `Work incomplete:` only because the sandbox refused a check; say so in the handoff. In the handoff, name the test that shows each fix.
```

- row 5, logged change: note: After correction mycc71wm-7gf18t: one docstring line of tools/coordinator/evidence_tl.py is wrapped to 80 columns. Nothing else changes.
- row 5, logged change: names no finding
- row 6, logged change: note: Documents and comments only. The new text after a prose review of three rounds and a comparison with the code; the older statements that the comparison found false or incomplete (README, coordinating.md, dependency-intake.md, backlog.md); a last paragraph of Q17 on ci_mutants.py; the README lines of myccp7o1-fqfwd2:F1 rewrapped; the docstring of evidence.py and the header comment of evidence-cases.ts. No code changes.
- row 6, logged change: names myccp7o1-fqfwd2:F1
- row 7, logged change: note: Answers F3 of review myce92rh-mqe7z1: the verification entry in docs/dependency-intake.md says that run 53055361364 checked the trial tree a099ec6f, and how that tree differs from commit 441ae98.
- row 7, logged change: names no finding
- row 8, correction 2: corrects review myce92rh-mqe7z1
- row 8, correction 2: findings copy `/Users/ethan/Desktop/tarlatan-state/mycb7stw-g5bdqo.myce92rh-mqe7z1.6dc9f32812c755c287c4ed96e984bb256f5dd3e79e700ca8c57cd1a821b42285.findings.md`
- row 8, correction 2: finding myce92rh-mqe7z1:F1 (major), path `tools/coordinator/evidence_form.py`: answered by correction 2; not overruled; no settlement recorded
- row 8, correction 2: finding myce92rh-mqe7z1:F2 (minor), path `tools/coordinator/evidence_outputs.py`: answered by correction 2; not overruled; no settlement recorded
- row 8, correction 2: finding myce92rh-mqe7z1:F3 (minor), path `docs/dependency-intake.md`: answered by correction 2; not overruled; no settlement recorded
- row 8, correction 2: owner's notes:

```
The coordinator wrote these notes. Keep every other behavior of ruling 7 as it is, and keep each module within 250 lines and 80 columns, the README's new text too. Update the README's section and the docstrings only where these fixes make them incomplete. Do not edit `package.json` or `bun.lock`. Do not write `Work incomplete:` only because the sandbox refused a check; say so in the handoff. In the handoff, name the test that shows each fix.
```

- row 9, logged change: note: Wording and line breaks only, after correction mycfcc95-bl6gmv: in the README's section Exit status, 'It also refuses when it cannot read gateOwed' becomes 'The script also refuses', because the sentence before it is now about JSON, and the paragraph is rewrapped; two lines of the docstring of evidence_tl.py are rewrapped.
- row 9, logged change: names no finding
- row 10, logged change: note: Tests only. GitHub's full checks did not pass on tree ed19bd48 (RESULT completed failure): https://github.com/Ethan826/tarlatan/actions/runs/53082047975. The tests of too deeply nested JSON used 100,000 levels, which GitHub's newer Python can read, so the script rightly did not refuse. They now use 1,000,000. runScript in stand-ins.ts collects up to 16 MiB of output, and tl-test-runtime.d.ts declares maxBuffer. evidence.py does not change.
- row 10, logged change: names no finding
- row 11, logged change: note: Fixes the findings of review mycg33ca-pti9qj. F1: evidence_form.py takes the folder of the evidence file from the path as given, without abspath (test: evidence-path.test.ts). F2: the README names the optional review after every finding of a gate review is overruled. F3: evidence_tl.py takes only a tree's id as the waiver's tree (test: evidence-record-refusals.test.ts). Setup in evidence-fixtures.ts gets an optional path.
- row 11, logged change: names no finding
- finding myccp7o1-fqfwd2:F1 (minor), path `tools/coordinator/README.md`: shown by no correction's copy; overruled, ruling R7: Finding F1 of review myccp7o1-fqfwd2 is overruled: Fixed by hand: the coordinator rewrapped the README lines in its logged change after this review. The owner agreed on 2026-12-31 to fix them by hand and overrule the finding. (the finding: Three lines that this correction added or rewrapped are much wider than 80 columns: in the `record` item, 'cannot be read (also when a key is given twice), it exits 1 and says that the waiver is in the log with a'; in 'Which outputs count', 'each of the `tree`, `run` and `RESULT` lines that fails, and each required line'; and in 'Exit status', 'level, or lacks a value that the script needs, and when no session is open or the session has no current'. The rest of the section is wrapped to 80 columns, AGENTS.md asks for 80 columns in the tooling, and the coordinator had to rewrap a docstring in evidence_tl.py for the same reason. Rewrap these lines without changing a word.); note: Fixed by hand: the coordinator rewrapped the README lines in its logged change after this review. The owner agreed on 2026-12-31 to fix them by hand and overrule the finding.; named by logged change myce30vu-9iz95p

## Paths

### `CHANGELOG.md`

- row 1, implementer: modified 100644 ba470e77cdf78157e7ca951fd250ab17a80b4d65 to 100644 1152e170dc0d613bf3e1deeced9f11a3ad12153c
- row 6, logged change: modified 100644 1152e170dc0d613bf3e1deeced9f11a3ad12153c to 100644 95fdf3c4b3e6e33b670083af741843d22a121176

### `bun.lock`

- row 2, logged change: modified 100644 cfcf18ad8fdf0b79a6146d5fc69024b55ca2971f to 100644 513ca96d5ccec785bf5a9834d4dad40fbd1f265c

### `docs/backlog.md`

- row 3, logged change: modified 100644 3a67eac0d20594fcedece9ea51cc0a1ec926359b to 100644 4ecb78619dc62be4deeb35f572e42d9bce22a1c4
- row 6, logged change: modified 100644 4ecb78619dc62be4deeb35f572e42d9bce22a1c4 to 100644 895cc54167712965d9cb7de43e15054947401698

### `docs/coordinating.md`

- row 1, implementer: modified 100644 53fb62e832cc5c6b82a57b170d32c3e30a2eddb7 to 100644 bc263b354ddf74a4a1628c09f62f13d68acc1c22
- row 6, logged change: modified 100644 bc263b354ddf74a4a1628c09f62f13d68acc1c22 to 100644 30817745a387ad8647e1bf825cc16a51b58572e2

### `docs/dependency-intake.md`

- row 2, logged change: modified 100644 0436f3dd38b141e9c406f7e28a0c905d3571b03b to 100644 5aad7dd06b02d2edcc1fb8b53a8aebd96cd0be8e
- row 6, logged change: modified 100644 5aad7dd06b02d2edcc1fb8b53a8aebd96cd0be8e to 100644 71e0c4d96d04997c613534c2525ba458c85c4392
- row 7, logged change: modified 100644 71e0c4d96d04997c613534c2525ba458c85c4392 to 100644 752063751cc8ac5aea649aa8c91431bd4f54f913

### `docs/stability-watch.json`

- row 2, logged change: modified 100644 57bf01f549f031ffcbe5575648c84dd85cbaf377 to 100644 d0c76b57f07163658ca667474c267133d2e87c68

### `package.json`

- row 2, logged change: modified 100644 97b8297e73aa4640bffed7d4e03c768af6a05b47 to 100644 05610017eb8ce294bc4703885d92ac8b1d98aca7

### `src/program/check-export.ts`

- row 1, implementer: modified 100644 dbb083194b4c40474d8031e65ed2f844c9289d1e to 100644 32e18168cd1b6327be66c725eb9cbee9aea94ea2

### `src/program/worktree-reading.ts`

- row 1, implementer: modified 100644 15e818900ac6e21360eef16c936df77b39de7d31 to 100644 5a4cb0f7e53629d3b1066e7fe06d0cfbaac7e9fd

### `test/facade/tl-test-runtime.d.ts`

- row 10, logged change: modified 100644 a98ef426b5b2ce3ced894cfb05d78269ac82b793 to 100644 46d3921e18567e5453f407273dee79c0898e37f4

### `test/tools/evidence-cases.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 8d4d59e4fc985b9ed931acd80f8aaed5fb482c36
- row 4, correction 1: modified 100644 8d4d59e4fc985b9ed931acd80f8aaed5fb482c36 to 100644 208b33891483db7b047fdd69b0a68fcb7c5a6dd7
- row 6, logged change: modified 100644 208b33891483db7b047fdd69b0a68fcb7c5a6dd7 to 100644 431e4f9d2dab8186737a99905acef1b9b90726d9

### `test/tools/evidence-close.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 e482a1ffd4d2e8bc97e30a9e8f4d2a6d5f535b39

### `test/tools/evidence-fixtures.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 59b29e7613cb4c583d7094943ab54fc012feb99a
- row 4, correction 1: modified 100644 59b29e7613cb4c583d7094943ab54fc012feb99a to 100644 7b7f167fa19d447c1f1602c215ad341c97be20fa; answers mycc2osp-lfqmmt:F3
- row 11, logged change: modified 100644 7b7f167fa19d447c1f1602c215ad341c97be20fa to 100644 f53490d3dc5981fd514a7f086764e459dc6c7049

### `test/tools/evidence-form.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 53643ca6a38537f3df6c15a8ed77681622827e6b

### `test/tools/evidence-gate.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 85818de42bfa18821515542d1f011008f96d2dde

### `test/tools/evidence-json-limits.test.ts`

- row 8, correction 2: added 000000 0000000000000000000000000000000000000000 to 100644 2ddcf9a845ef30229ac2c24fda60b8a3ce8cbd61
- row 10, logged change: modified 100644 2ddcf9a845ef30229ac2c24fda60b8a3ce8cbd61 to 100644 c6c891be3c77e788e4038a495c585d6e13200aed

### `test/tools/evidence-no-gate.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 72be153611e2010b442da4def9cbe563eef95185

### `test/tools/evidence-path.test.ts`

- row 11, logged change: added 000000 0000000000000000000000000000000000000000 to 100644 cae5a3bbfeec1c8f4b73d596660bf2dc28ae663f

### `test/tools/evidence-reads.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 6e604c5b1cfaa2f2febd4a0a1683d112033be6d2
- row 4, correction 1: modified 100644 6e604c5b1cfaa2f2febd4a0a1683d112033be6d2 to 100644 7d4d889d20b6d6d1c2f5688d08c2e2fa889521b0

### `test/tools/evidence-record-note.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 20bc45ca13dc7b7dc6b189afbe62d06da9fc15d8

### `test/tools/evidence-record-refusals.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 66d5050ae9408f0b7bfef3e4b9d73a16d0e42c0f
- row 4, correction 1: modified 100644 66d5050ae9408f0b7bfef3e4b9d73a16d0e42c0f to 100644 9ad1a1099b03ac0fb04d68b4eb66bbb3448b69ae
- row 11, logged change: modified 100644 9ad1a1099b03ac0fb04d68b4eb66bbb3448b69ae to 100644 a7099d6229e71b32657413725322d9aae04b82d4

### `test/tools/evidence-run-url.test.ts`

- row 8, correction 2: added 000000 0000000000000000000000000000000000000000 to 100644 d070efc74f6f314edfbf1c7c589da9d31adaef0d

### `test/tools/evidence-runner-lines.test.ts`

- row 4, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 87a1b1b50b500ad9fe3eb6c1f3d5564368d8487b

### `test/tools/stand-ins.ts`

- row 1, implementer: modified 100644 7d32366b7afb9ec20b27f861cf55a916bc4f19bb to 100644 764146461b86d10764314b2fe1025bac8ed5d42d
- row 10, logged change: modified 100644 764146461b86d10764314b2fe1025bac8ed5d42d to 100644 6d06a7d2273f528a94160057129ec95fd3001fba

### `test/tools/stand-ins/tl.py`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 7a50d8dc38224160d607b580e94ed91b250f2906

### `tools/coordinator/README.md`

- row 1, implementer: modified 100644 8b34f6f4d2f9d66582a5f59aa223b8ebe4571bc1 to 100644 94d5e87558a4a717e868ff51360e2fd9537d6502
- row 3, logged change: modified 100644 94d5e87558a4a717e868ff51360e2fd9537d6502 to 100644 2cc9c71de263f7879853dc39730464e863d1fc35
- row 4, correction 1: modified 100644 2cc9c71de263f7879853dc39730464e863d1fc35 to 100644 6f1366a94e4189d179dad8591f19a04713f67c3f
- row 6, logged change: modified 100644 6f1366a94e4189d179dad8591f19a04713f67c3f to 100644 3238fcf161c459ac60d7963929828b0c60695bb6
- row 8, correction 2: modified 100644 3238fcf161c459ac60d7963929828b0c60695bb6 to 100644 602be6f9fea1f263ef81f1820da4f01507e73281
- row 9, logged change: modified 100644 602be6f9fea1f263ef81f1820da4f01507e73281 to 100644 89f1647e9ec4c2ffbdcb7668fae4e3e0f7454598
- row 11, logged change: modified 100644 89f1647e9ec4c2ffbdcb7668fae4e3e0f7454598 to 100644 b7a1424f220cc6bab084bbb76e9be2cc46566511

### `tools/coordinator/evidence.py`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 cf196b93449c6c65f5ee4a282f8d54d0ca3ab737
- row 2, logged change: mode changed 100644 cf196b93449c6c65f5ee4a282f8d54d0ca3ab737 to 100755 cf196b93449c6c65f5ee4a282f8d54d0ca3ab737
- row 4, correction 1: modified 100755 cf196b93449c6c65f5ee4a282f8d54d0ca3ab737 to 100755 6af532f95cee39e49c58c886514c1d1fe083792d; answers mycc2osp-lfqmmt:F1, mycc2osp-lfqmmt:F2, mycc2osp-lfqmmt:F5
- row 6, logged change: modified 100755 6af532f95cee39e49c58c886514c1d1fe083792d to 100755 d04c252f60d8f1ac178213dc5c3481fcca6cdcae

### `tools/coordinator/evidence_form.py`

- row 4, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 bf677cfbee5729e664193a41d9e85429c7119cce
- row 8, correction 2: modified 100644 bf677cfbee5729e664193a41d9e85429c7119cce to 100644 b073bb4aa7e3c04be8b2f213a2197bd5a405eaf3; answers myce92rh-mqe7z1:F1
- row 11, logged change: modified 100644 b073bb4aa7e3c04be8b2f213a2197bd5a405eaf3 to 100644 fc2293f4d4f1724bd6cf438c0adc85d4945929fa

### `tools/coordinator/evidence_outputs.py`

- row 4, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 ecc496ac392a4822f4eb679ea180ccdecd60c111
- row 8, correction 2: modified 100644 ecc496ac392a4822f4eb679ea180ccdecd60c111 to 100644 09dff8dced43bf547d6fe2e09aebcf8f2b1355e2; answers myce92rh-mqe7z1:F2

### `tools/coordinator/evidence_tl.py`

- row 4, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 55b5db0fa26c026f6c1b85ed5081ac770ae6c007
- row 5, logged change: modified 100644 55b5db0fa26c026f6c1b85ed5081ac770ae6c007 to 100644 cacadee7e9f87d84050a1e9fbfe309d50e879eb4
- row 8, correction 2: modified 100644 cacadee7e9f87d84050a1e9fbfe309d50e879eb4 to 100644 99bc8fe4771f97957dbb2da0459c47d18766c27d
- row 9, logged change: modified 100644 99bc8fe4771f97957dbb2da0459c47d18766c27d to 100644 6011def74f18fe70082ca490c31dbb2da88e3763
- row 11, logged change: modified 100644 6011def74f18fe70082ca490c31dbb2da88e3763 to 100644 e4fcb9c28336ea81a2e3b917f68af577e69e04f5

## Landing

- Commit: 3f04befdf8d856bae46ca17a2b09b9312cad5fc3
- no path landed outside the session

## Findings

- finding mycc2osp-lfqmmt:F1 (major), path `tools/coordinator/evidence.py`: answered, reviewed, by correction 1 (op mycc71wm-7gf18t), seen by review myccp7o1-fqfwd2
- finding mycc2osp-lfqmmt:F2 (minor), path `tools/coordinator/evidence.py`: answered, reviewed, by correction 1 (op mycc71wm-7gf18t), seen by review myccp7o1-fqfwd2
- finding mycc2osp-lfqmmt:F3 (minor), path `test/tools/evidence-fixtures.ts`: answered, reviewed, by correction 1 (op mycc71wm-7gf18t), seen by review myccp7o1-fqfwd2
- finding mycc2osp-lfqmmt:F4 (minor), path `docs/backlog.md`: answered, reviewed, by correction 1 (op mycc71wm-7gf18t), seen by review myccp7o1-fqfwd2
- finding mycc2osp-lfqmmt:F5 (minor), path `tools/coordinator/evidence.py`: answered, reviewed, by correction 1 (op mycc71wm-7gf18t), seen by review myccp7o1-fqfwd2
- finding myccp7o1-fqfwd2:F1 (minor), path `tools/coordinator/README.md`: overruled, ruling R7: Finding F1 of review myccp7o1-fqfwd2 is overruled: Fixed by hand: the coordinator rewrapped the README lines in its logged change after this review. The owner agreed on 2026-12-31 to fix them by hand and overrule the finding. (the finding: Three lines that this correction added or rewrapped are much wider than 80 columns: in the `record` item, 'cannot be read (also when a key is given twice), it exits 1 and says that the waiver is in the log with a'; in 'Which outputs count', 'each of the `tree`, `run` and `RESULT` lines that fails, and each required line'; and in 'Exit status', 'level, or lacks a value that the script needs, and when no session is open or the session has no current'. The rest of the section is wrapped to 80 columns, AGENTS.md asks for 80 columns in the tooling, and the coordinator had to rewrap a docstring in evidence_tl.py for the same reason. Rewrap these lines without changing a word.); note: Fixed by hand: the coordinator rewrapped the README lines in its logged change after this review. The owner agreed on 2026-12-31 to fix them by hand and overrule the finding.
- finding myce92rh-mqe7z1:F1 (major), path `tools/coordinator/evidence_form.py`: answered, reviewed, by correction 2 (op mycfcc95-bl6gmv), seen by review mycg1c40-dabxgw
- finding myce92rh-mqe7z1:F2 (minor), path `tools/coordinator/evidence_outputs.py`: answered, reviewed, by correction 2 (op mycfcc95-bl6gmv), seen by review mycg1c40-dabxgw
- finding myce92rh-mqe7z1:F3 (minor), path `docs/dependency-intake.md`: answered, reviewed, by correction 2 (op mycfcc95-bl6gmv), seen by review mycg1c40-dabxgw
- finding mycg33ca-pti9qj:F1 (major), path `tools/coordinator/evidence_form.py`: overruled, ruling R12: Finding F1 of review mycg33ca-pti9qj is overruled: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. evidence_form.py no longer uses abspath; evidence-path.test.ts has the link/.. case. (the finding: Line 100 normalizes the manifest path after opening it. When `link` points to `actual/child`, opening `link/../evidence.json` reads `actual/evidence.json`, but `abspath` makes its relative outputs resolve beside `link`. I reproduced an owed review and a finished close both launching on a passing `check.out` from the wrong directory while the intended `actual/check.out` reported failure on the same tree. Preserve filesystem path resolution when deriving the manifest's directory and add this case to the refusal tests.); note: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. evidence_form.py no longer uses abspath; evidence-path.test.ts has the link/.. case.
- finding mycg33ca-pti9qj:F2 (minor), path `tools/coordinator/README.md`: overruled, ruling R13: Finding F2 of review mycg33ca-pti9qj is overruled: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. The README's limits name the optional review. (the finding: The limits section omits the optional re-review after an overrule when a gate already stands. R8 describes the between-rounds Claude review, but that ruling does not cover the optional re-review in `test/program/next-json-schedule.test.ts:127`, where the default schedule selects Codex on the whole tree and reports no `gateOwed`. Document that this gate review also starts without an evidence check.); note: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. The README's limits name the optional review.
- finding mycg33ca-pti9qj:F3 (minor), path `tools/coordinator/evidence_tl.py`: overruled, ruling R14: Finding F3 of review mycg33ca-pti9qj is overruled: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. A waiver tree that is not a tree's id is now called unknown. (the finding: Line 104 accepts any JSON value as the reported waiver tree. I reproduced a successful `check waive` returning `{"tree":123}`. `record` correctly exits 1 after the write, but calls the tree wrong even though it could not read a tree ID. Validate the field with `TREE_ID` so malformed values produce the unknown-tree diagnostic and valid IDs for another tree still produce the wrong-tree diagnostic.); note: Fixed by hand in the coordinator's logged change after this review. The owner agreed on 2026-12-31 to fix it by hand, overrule it as fixed, and have the whole tree reviewed again. A waiver tree that is not a tree's id is now called unknown.
- finding mycgpz70-o42s16:F1 (major), path `tools/coordinator/evidence_tl.py`: overruled, ruling R16: Finding F1 of review mycgpz70-o42s16 is overruled: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. With a bare name, every call goes to the same wrapper on PATH, and the evidence is judged against that wrapper's tree; the coordinator gives the full path. (the finding: A bare relative wrapper path is resolved through PATH. With an executable tl in the working directory and another earlier on PATH, I reproduced record --tl tl exiting 0 after sending check waive to the PATH wrapper. Resolve the supplied wrapper path once before any calls and add a test with both wrappers present.); note: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. With a bare name, every call goes to the same wrapper on PATH, and the evidence is judged against that wrapper's tree; the coordinator gives the full path.
- finding mycgpz70-o42s16:F2 (minor), path `tools/coordinator/evidence_outputs.py`: overruled, ruling R17: Finding F2 of review mycgpz70-o42s16 is overruled: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. The script waits and has launched and recorded nothing. (the finding: A writerless named pipe in place of a saved output blocks the script before it can report a refusal. I reproduced this with close and a valid manifest whose check path pointed to a FIFO. Reject non-regular files when reading saved evidence so the script can report the bad path and any other evidence failures.); note: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. The script waits and has launched and recorded nothing.
- finding mycgpz70-o42s16:F3 (minor), path `tools/coordinator/evidence_tl.py`: overruled, ruling R18: Finding F3 of review mycgpz70-o42s16 is overruled: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. It is one docstring line of 82 columns. (the finding: Line 99 is 82 columns, exceeding the tooling limit. R7 settled the earlier README lines. This docstring line was introduced by the later waiver-tree correction.); note: Not fixed. The owner agreed on 2026-12-31 to overrule it, carry it to the backlog, and close. It is one docstring line of 82 columns.
- 15 findings: 7 overruled; 8 answered, reviewed; 0 answered, not reviewed; 0 not attributable; 0 superseded; 0 open
