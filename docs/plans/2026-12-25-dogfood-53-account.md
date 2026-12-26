# Account of session my3hvj2b-hktgmb

- Session: my3hvj2b-hktgmb, closed
- Base: 3bd33c523d5ba9192866afd81dfdc619c7468927
- Final tree: bb097433fd8435fe165aeb8bdbbdb5d0c6c5d8d7
- Self-check: passed
- Complete: yes
- Not covered: ignored and excluded files are never in a kept tree
- Not covered: anything outside the snapshots is not covered
- Not covered: a case-only rename on a case-insensitive file system may not reach the tree

## Rows

1. implementer, at 9191 (op my3hw0fv-gq9tzb): 3cbe142fd096f36bfdca9459445c22d9fbc26b4d to 3ba9e12d7449cf02008b51540ab6533d1f0daf15, 31 paths
2. correction 1, at 9224 (op my3jpz62-ggefwc): 3ba9e12d7449cf02008b51540ab6533d1f0daf15 to eca396a63154cc93c40eab184244876f866166b9, 21 paths
3. correction 2, at 9271 (op my3oxbg9-2s8xvf): eca396a63154cc93c40eab184244876f866166b9 to bb097433fd8435fe165aeb8bdbbdb5d0c6c5d8d7, 8 paths

## Justification

- row 1, implementer: task `/Users/ethan/Desktop/tarlatan-state/my3hvj2b-hktgmb.task.md`, digest 3f1d33193ad5cad1fa9848c0fb143bdd5c8f74d4d002c955ba30e9b2bb47939f
- row 1, implementer: prior work present at open: none
- row 2, correction 1: corrects review my3jkw6e-ikfuod
- row 2, correction 1: findings copy `/Users/ethan/Desktop/tarlatan-state/my3hvj2b-hktgmb.my3jkw6e-ikfuod.4984a7650f1c9509d37d6c4c388be1b890a6b5ec777f44c3d2046348c147cd6e.findings.md`
- row 2, correction 1: finding my3jkw6e-ikfuod:F1 (major), path `src/program/account-ledger-reads.ts`: answered by correction 1; not overruled; no settlement recorded
- row 2, correction 1: finding my3jkw6e-ikfuod:F2 (minor), path `src/features/finding-ledger-set.ts`: answered by correction 1; not overruled; no settlement recorded
- row 2, correction 1: finding my3jkw6e-ikfuod:F3 (minor), path `test/program/account-ledger-reads.test.ts`: answered by correction 1; not overruled; no settlement recorded
- row 2, correction 1: finding my3jkw6e-ikfuod:F4 (minor), path `test/program/account-ledger-prefix.test.ts`: answered by correction 1; not overruled; no settlement recorded
- row 2, correction 1: finding my3jkw6e-ikfuod:F5 (minor), path `test/features/finding-ledger-oracle.ts`: answered by correction 1; not overruled; no settlement recorded
- row 2, correction 1: owner's notes:

```
From the coordinator, 2026-12-25. All five findings were checked against the code and hold.

F1: see the ruling on the last json block. Test it with an intact handoff that has an earlier empty block and a last block with a finding; with a last block that does not decode after an earlier one that does (unreadable); and with a stopped review holding two blocks (unreadable, as today's decoder has it).

F2: see the ruling on the session. Test it with a foreign `FindingsRecorded` and a foreign `FindingOverruled` that name the selected session's review.

F3: keep the present case, and add the one the finding asks for: after `StepRetried`, a review with a finding, and the correction that answers it.

F4: put the expected output in a fixture module as fixed literals: for each of the four cases, the whole text as it was before the section, and the whole JSON as it was before the `findings` key. The test compares with those literals. Do not compute them in the test, neither from `accountBefore` nor from the renderer. The coordinator will produce the same output with the base revision's own code (3bd33c5) and compare it with your literals byte for byte. `accountBefore` may stay for the tests that compare other sessions.

F5: the generator gives reviews with several distinct findings, in an order that is not sorted by id, and stopped reviews whose marked handoff reports findings. The oracle takes both from the generated history by its own code, in the reviewer's order. Assert in the coverage test that the fixed run has both.

Change nothing else in the section's wording or structure.
```

- row 3, correction 2: corrects review my3lglmp-ctvbfh
- row 3, correction 2: findings copy `/Users/ethan/Desktop/tarlatan-state/my3hvj2b-hktgmb.my3lglmp-ctvbfh.ebd09a4df347344e8149d01891d0f4863d69f931776f458cd1cd931fbe6847f8.findings.md`
- row 3, correction 2: finding my3lglmp-ctvbfh:F1 (major), path `src/features/finding-ledger-corrections.ts`: answered by correction 2; not overruled; no settlement recorded
- row 3, correction 2: finding my3lglmp-ctvbfh:F2 (minor), path `docs/coordinating.md`: answered by correction 2; not overruled; no settlement recorded
- row 3, correction 2: owner's notes:

```
From the coordinator, 2026-12-25. Both findings were checked against the code and hold.

F1: see the ruling. This is the second path by which another session's event reached the ledger, so look for a third: follow every value the ledger is built from back to its source, and say in the handoff where each comes from. Add the finding's case to `test/program/account-ledger-scope.test.ts`: the selected session approves a copy that answers F1; just before the correction's `Intended`, a foreign approval names the same review and a copy that answers F2; the rows are F1 answered and F2 open. Add a case for a foreign `ReportRecorded` that names the selected session's review, if the present tests have none. In both, the account without its `findings` still equals what the base builds.

F2: name the review handoffs among what the command reads, in the sentence "It reads the log, the state directory's findings copies and git objects only".

Also rewrap the one line of the new `CHANGELOG.md` entry that runs past 80 columns, without changing a word. Change nothing else.
```


## Paths

### `CHANGELOG.md`

- row 1, implementer: modified 100644 0c37006ea880cf9423d3b399d2a12cd2adb04c2d to 100644 c0db8a72743d3d37b282395452c6dc03b9942137
- row 2, correction 1: modified 100644 c0db8a72743d3d37b282395452c6dc03b9942137 to 100644 8d144ccd1becf0f6b5c5457cafc046dc014d6650
- row 3, correction 2: modified 100644 8d144ccd1becf0f6b5c5457cafc046dc014d6650 to 100644 e19a48c134e7f64d8aab2e0b0c414c2a7132f60b

### `docs/coordinating.md`

- row 1, implementer: modified 100644 7bb4ce7972685cc43740958cc8f3756b751f303d to 100644 b074b193337658ee0775102e2789c90da9173d54
- row 3, correction 2: modified 100644 b074b193337658ee0775102e2789c90da9173d54 to 100644 b6c853e4df66b650d473caf23ca77264e718f219; answers my3lglmp-ctvbfh:F2

### `src/domain/README.md`

- row 1, implementer: modified 100644 3ace29fc16a39b930459044f1b5ef06b74d0b200 to 100644 35ab2700de42b3ab0cc3bc0a240efa761984b2f4

### `src/domain/account-ledger.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 0383c4187b5c5eefb5c8393e6eda84d1a69be520

### `src/domain/account.ts`

- row 1, implementer: modified 100644 585eb05634769c21a4d91bcb72f23e52736cef5d to 100644 bb6c1dc97104ab2351f621506d77c87bc07487c4

### `src/features/README.md`

- row 1, implementer: modified 100644 b4a6f0bca137520470a2e8eb0b8dedae92b68937 to 100644 56aed55c8d60188c707577106e95aa49d686f151
- row 2, correction 1: modified 100644 56aed55c8d60188c707577106e95aa49d686f151 to 100644 af51b510e1604fff3ddada87a95cfc0dc6748ff9
- row 3, correction 2: modified 100644 af51b510e1604fff3ddada87a95cfc0dc6748ff9 to 100644 75f38d40290d66fe3fa8a8f57af1951c1710faac

### `src/features/account-corrections.ts`

- row 1, implementer: modified 100644 5015f65b6ae85d0a80d9866e258ab6691a5bc78c to 100644 e2d6b944a8c2d784e53eff16e41f3e2339eff180

### `src/features/account-findings.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 19e1d845a7b7781b4e71978c3e1621ba6791ab94

### `src/features/account-rebuilt.ts`

- row 1, implementer: modified 100644 50d3b607ed6f96b1d6474c697f1f08410e70366d to 100644 35adca05d98829cac03194b3dcc29369a4552804

### `src/features/finding-ledger-corrections.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 dbbb94876f14e131de5905baf69c55583ee3d174
- row 2, correction 1: modified 100644 dbbb94876f14e131de5905baf69c55583ee3d174 to 100644 2821bafbbdf15d2a080528c806b45fb6fd07bc3c
- row 3, correction 2: modified 100644 2821bafbbdf15d2a080528c806b45fb6fd07bc3c to 100644 77033c3d563d06b1974759f050a7fe85d6788053; answers my3lglmp-ctvbfh:F1

### `src/features/finding-ledger-line.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 6abb595119f8c2239f499c31b70a4818e647f758

### `src/features/finding-ledger-session.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 9fc05385e549312fb194c689d38e9571c7c1d31a

### `src/features/finding-ledger-set.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 e14185b39c4be8518d21de6f4b23f73389392913
- row 2, correction 1: modified 100644 e14185b39c4be8518d21de6f4b23f73389392913 to 100644 8028b936eeb2149488c1bcbcd13e7bc7e0a5c06b; answers my3jkw6e-ikfuod:F2

### `src/features/finding-ledger.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 e19ee1c50b7347bbb75b607f3310413de00a9e01

### `src/format/README.md`

- row 1, implementer: modified 100644 351747335d6adf4857ead370884063cc7acfcf34 to 100644 1640346f5748524ce9efe5880e4ba6d678d802a4
- row 2, correction 1: modified 100644 1640346f5748524ce9efe5880e4ba6d678d802a4 to 100644 f93811bfe8d3822f04b9a2aea5e55981f8464b01

### `src/format/account-ledger.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 235fcbe43d2afc01bb83cfe95c35451922b3462b

### `src/format/account.ts`

- row 1, implementer: modified 100644 c832e4675af3468a850d12dc6a29012761e7759f to 100644 cb7a1a801d4b814ac0518278a66a63a5b21a6ede

### `src/format/findings.ts`

- row 2, correction 1: modified 100644 ec8742787b5e1693e5d6c7bc619ccd92cbbde231 to 100644 708475cb2f6aa039360c135cf91762a2cfa9835e

### `src/program/README.md`

- row 1, implementer: modified 100644 fdca1c56b58ae3ea61a24c8ad818ab08a027237a to 100644 447d8853c6cb6a81ce0db6204ce6117a35d67870
- row 2, correction 1: modified 100644 447d8853c6cb6a81ce0db6204ce6117a35d67870 to 100644 a13f5efb8846518e46075ce5aba0f01a4faa2a35
- row 3, correction 2: modified 100644 a13f5efb8846518e46075ce5aba0f01a4faa2a35 to 100644 80a28282041cbd2348fcf073ce3d68461cca4426

### `src/program/account-handoff.ts`

- row 1, implementer: modified 100644 b39a41e85bf384b710f0ebd331b85685c2fb9e23 to 100644 50f633fdf56ae1b9566db0406237464abdfc3352

### `src/program/account-ledger-reads.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 e6db399174d45cf31612e1b5b841980e9eddf79c
- row 2, correction 1: modified 100644 e6db399174d45cf31612e1b5b841980e9eddf79c to 100644 c5df0c4a9b9ccd15daf98f5f56914eacd6e4d29e; answers my3jkw6e-ikfuod:F1
- row 3, correction 2: modified 100644 c5df0c4a9b9ccd15daf98f5f56914eacd6e4d29e to 100644 13b9823ceb8df9661d5a26ff9a3a464404d1d3a4

### `src/program/account.ts`

- row 1, implementer: modified 100644 e64f5bc7e362cf172104490617e0763b9a6d8ff9 to 100644 1eb86d0de7e56e21d3b4fc5681a57e35c9299b1c

### `test/features/finding-ledger-coverage.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 3ecb59b90b14c214715c19b2481e96aae038e96c
- row 2, correction 1: modified 100644 3ecb59b90b14c214715c19b2481e96aae038e96c to 100644 1e45af599b11707c8cf3610420358b6aa6d052ea

### `test/features/finding-ledger-history.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 714abd16a6cba8fd9b0908f1767b2e3627ef6b68

### `test/features/finding-ledger-oracle.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 29128c6f7fe4f6772e1c8ed91ff960c34e3d40b1
- row 2, correction 1: modified 100644 29128c6f7fe4f6772e1c8ed91ff960c34e3d40b1 to 100644 2fab8edf017dcd2c0b7fe80b6c48d32429ff1250; answers my3jkw6e-ikfuod:F5

### `test/features/finding-ledger-property.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 263c82977c272a5b8b9e3c9a4a39c63e90ea1a5a
- row 2, correction 1: modified 100644 263c82977c272a5b8b9e3c9a4a39c63e90ea1a5a to 100644 786a96a718cb60f53679ce88b8576d36ad3e7701

### `test/program/account-ledger-before.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 5259f13e37e36bca96f5ce8b0dd0aff8c2ed631d

### `test/program/account-ledger-cases.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 08586a4af733ee91a24e535f5385240195976e2d

### `test/program/account-ledger-fixtures.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 18655f78ae25c6540e7a8442cf0943b5f7e07355

### `test/program/account-ledger-foreign.ts`

- row 3, correction 2: added 000000 0000000000000000000000000000000000000000 to 100644 2315d5082cce6aff7dfecdc8d3dbbd6ecbecd6de

### `test/program/account-ledger-handoffs.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 34d200717bd0fa2ebd2125f9fd2b141a4192e212

### `test/program/account-ledger-prefix-expected.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 9e6b344834de2a06f138b7daf984fbbd83d75ddc

### `test/program/account-ledger-prefix-none-to.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 cb10403859cf45a4bc6016b1e8414e0a2a288133

### `test/program/account-ledger-prefix-none.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 75e21baa35a817730f87419db2a759f43bf547c6

### `test/program/account-ledger-prefix-two-to.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 9b0edcf8c3aeeb79bc7f75418fc85cbcfed3a8e3

### `test/program/account-ledger-prefix-two.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 cc2c4a80feec2bb6e9fa5112eb7c8daaadbe8c89

### `test/program/account-ledger-prefix.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 f07dc78f5d4ed4087728676a52cad493a317c1ba
- row 2, correction 1: modified 100644 f07dc78f5d4ed4087728676a52cad493a317c1ba to 100644 57f1bd6cc182eca108442e3b9affc1dd66ecd796; answers my3jkw6e-ikfuod:F4

### `test/program/account-ledger-reads.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 c1d325bbc5780dffb2facca00aa14138368c3bc0
- row 2, correction 1: modified 100644 c1d325bbc5780dffb2facca00aa14138368c3bc0 to 100644 931e6945f5c3a7f51b87379d80681827cc53717b; answers my3jkw6e-ikfuod:F3

### `test/program/account-ledger-scope.test.ts`

- row 2, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 2034896bf7cb4ce1f1de2bf1663d50b995eb0c76
- row 3, correction 2: modified 100644 2034896bf7cb4ce1f1de2bf1663d50b995eb0c76 to 100644 50b06b347a6c5507f6de15aeb0e2e452349ff123

### `test/program/account-ledger-sessions.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 79d947a2bb7cf1460ef27726d3af139fc677c6e7

### `test/program/account-ledger.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 17fea8cc1fe186f2114250c3f3608e152db35e64

## Landing

- Commit: 9593d50925974dc0d5a7f6fe0641daface6bd278
- no path landed outside the session

## Findings

- finding my3jkw6e-ikfuod:F1 (major), path `src/program/account-ledger-reads.ts`: answered, reviewed, by correction 1 (op my3jpz62-ggefwc), seen by review my3levb1-t46500
- finding my3jkw6e-ikfuod:F2 (minor), path `src/features/finding-ledger-set.ts`: answered, reviewed, by correction 1 (op my3jpz62-ggefwc), seen by review my3levb1-t46500
- finding my3jkw6e-ikfuod:F3 (minor), path `test/program/account-ledger-reads.test.ts`: answered, reviewed, by correction 1 (op my3jpz62-ggefwc), seen by review my3levb1-t46500
- finding my3jkw6e-ikfuod:F4 (minor), path `test/program/account-ledger-prefix.test.ts`: answered, reviewed, by correction 1 (op my3jpz62-ggefwc), seen by review my3levb1-t46500
- finding my3jkw6e-ikfuod:F5 (minor), path `test/features/finding-ledger-oracle.ts`: answered, reviewed, by correction 1 (op my3jpz62-ggefwc), seen by review my3levb1-t46500
- finding my3lglmp-ctvbfh:F1 (major), path `src/features/finding-ledger-corrections.ts`: answered, reviewed, by correction 2 (op my3oxbg9-2s8xvf), seen by review my3pck1f-wkhhnp
- finding my3lglmp-ctvbfh:F2 (minor), path `docs/coordinating.md`: answered, reviewed, by correction 2 (op my3oxbg9-2s8xvf), seen by review my3pck1f-wkhhnp
- finding my3pck1f-wkhhnp:F1 (minor), path `docs/coordinating.md`: overruled, ruling R8: Finding F1 of review my3pck1f-wkhhnp is overruled: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds: one prose line of docs/coordinating.md is about 100 columns wide. No gate limits prose width there and no word is wrong. Carried: the line is rewrapped, without changing a word, in this session's record commit at landing. (the finding: The F2 fix rewrapped the account overview's paragraph so that line 257 ('nothing, so it also runs while a launch holds the lock. Without `--session` it accounts for the open') now runs to about 100 columns, past the 80-column limit of the house style; the surrounding prose lines are wrapped at 80. Rewrap the paragraph without changing a word, as was done for the CHANGELOG entry.); note: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds: one prose line of docs/coordinating.md is about 100 columns wide. No gate limits prose width there and no word is wrong. Carried: the line is rewrapped, without changing a word, in this session's record commit at landing.
- finding my3pdv86-c1s31d:F1 (minor), path `test/features/finding-ledger-history.ts`: overruled, ruling R9: Finding F1 of review my3pdv86-c1s31d is overruled: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds and concerns test strength: the generator of fact 9 places overrules inside a review's finish batch and a task review without its intent. The ledger's order and set are also checked on tarlatan's 70 real sessions. Carried to the roadmap. (the finding: The fact 9 generator inserts overrules immediately after FindingsRecorded, inside the review's atomic finish batch, and inserts a TaskReviewRecorded without its intent or launch. These histories cannot be produced by the commands. Add overrules at command boundaries after the finish batch and include the task review's intent, launch, and record so the fixed run exercises the required histories.); note: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds and concerns test strength: the generator of fact 9 places overrules inside a review's finish batch and a task review without its intent. The ledger's order and set are also checked on tarlatan's 70 real sessions. Carried to the roadmap.
- finding my3pdv86-c1s31d:F2 (minor), path `test/program/account-ledger-fixtures.ts`: overruled, ruling R10: Finding F2 of review my3pdv86-c1s31d is overruled: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds and concerns test strength: the fixture records Success for a review with findings, where production records ChangesRequested. The behavior is right: in tarlatan's real sessions 237 of the 322 findings 'answered, reviewed' cite a review that ended ChangesRequested. Carried to the roadmap. (the finding: The shared reviewed fixture records Success even when the review has findings. Production records ChangesRequested for a usable review with a nonempty findings list. This lets the disposition tests miss a regression that counts only Success as seeing an answer. Use the production outcome distinction in the fixture and adjust the fact 12 history so its post-retry review is allowed, for example by completing the retried correction before launching that review.); note: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds and concerns test strength: the fixture records Success for a review with findings, where production records ChangesRequested. The behavior is right: in tarlatan's real sessions 237 of the 322 findings 'answered, reviewed' cite a review that ended ChangesRequested. Carried to the roadmap.
- finding my3pdv86-c1s31d:F3 (minor), path `docs/coordinating.md`: overruled, ruling R11: Finding F3 of review my3pdv86-c1s31d is overruled: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds: docs/coordinating.md leaves 'on the current line' out of the meaning of 'not attributable'. Carried: the words are added in this session's record commit at landing. (the finding: The definition of 'not attributable' omits that the usable correction must be on the current line. As written, it also describes a correction removed by a back-up, which cannot give a finding that disposition under ruling 1. Add the current-line condition.); note: Coordinator, 2026-12-25, under the owner's standing rule of 2026-12-13 (after the first gate, a review with only minor findings is overruled and carried). The finding holds: docs/coordinating.md leaves 'on the current line' out of the meaning of 'not attributable'. Carried: the words are added in this session's record commit at landing.
- 11 findings: 4 overruled; 7 answered, reviewed; 0 answered, not reviewed; 0 not attributable; 0 superseded; 0 open
