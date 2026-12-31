# Account of session my9hwj3k-fttt3c

- Session: my9hwj3k-fttt3c, closed
- Base: b035b611a3a43ac2bb6454eef6e869c054d58174
- Final tree: eb9d2983fecb4e7377134e201684f7b738f6fdde
- Self-check: passed
- Complete: yes
- Not covered: ignored and excluded files are never in a kept tree
- Not covered: anything outside the snapshots is not covered
- Not covered: a case-only rename on a case-insensitive file system may not reach the tree

## Rows

1. implementer, at 9855 (op my9hwz6x-rp0fjy): 27a69c2920513435eb5867c750f8d27603727186 to b8bc38111efb32c7ace03236988f42f3972ef042, 46 paths
2. logged change, at 9857 (op my9kd0lk-i6em0b): b8bc38111efb32c7ace03236988f42f3972ef042 to 50e4c922ec076d55231a8baa31f9ce1233f0d8fb, 4 paths
3. correction 1, at 9889 (op my9kqymz-wdif6e): 50e4c922ec076d55231a8baa31f9ce1233f0d8fb to 78a98e9edf39a9190b67f76851f0e63799217e4e, 14 paths
4. logged change, at 9907 (op my9m4nr8-690qd2): 78a98e9edf39a9190b67f76851f0e63799217e4e to b7a0fb24d29ef0cb37e5fa627cdce2887dafbba7, 18 paths
5. logged change, at 9927 (op my9mpsej-cffxau): b7a0fb24d29ef0cb37e5fa627cdce2887dafbba7 to 7b0e3f7c51d932516f84a16ab6620f4c207e7f61, 2 paths
6. correction 2, at 9942 (op my9mqwbg-fktwf7): 7b0e3f7c51d932516f84a16ab6620f4c207e7f61 to 8038fb815b2b93070ebfdedaa9d6521ae002ca78, 11 paths
7. logged change, at 9960 (op my9nosbr-tnfg1o): 8038fb815b2b93070ebfdedaa9d6521ae002ca78 to eb9d2983fecb4e7377134e201684f7b738f6fdde, 2 paths

## Justification

- row 1, implementer: task `/Users/ethan/Desktop/tarlatan-state/my9hwj3k-fttt3c.task.md`, digest 50e2e39f32ad28f906f86ab500bb222771fe28ce6943ca065d0d91f46dcc6857
- row 1, implementer: prior work present at open: none
- row 2, logged change: note: Ruling 8 (owner, 2026-12-29) and fact 11: on GitHub the default test limit is 30 seconds. Both workflows pass --testTimeout=30000, check-workflow.test.ts expects it, and the new check-parallel-workflow.test.ts requires it of all five shards. Five planted faults in the workflows each failed an assertion.
- row 2, logged change: names no finding
- row 3, correction 1: corrects review my9kjgqb-l9h6k6
- row 3, correction 1: findings copy `/Users/ethan/Desktop/tarlatan-state/my9hwj3k-fttt3c.my9kjgqb-l9h6k6.b1e2c0820581bdcb8b96ccfc08de19c76a019cc1bfa77588305ee7aef2ebbec6.findings.md`
- row 3, correction 1: finding my9kjgqb-l9h6k6:F1 (major), path `test/docs/train-rules.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F2 (major), path `test/docs/backlog-rules.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F3 (minor), path `test/docs/train-rules.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F4 (minor), path `test/program/overrule-settled-twin.test.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F5 (minor), path `test/features/settlement-not-counted.test.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F6 (minor), path `test/tools/runner.test.ts`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: finding my9kjgqb-l9h6k6:F7 (minor), path `docs/coordinating.md`: answered by correction 1; not overruled; no settlement recorded
- row 3, correction 1: owner's notes:

```
From the coordinator, 2026-12-29. All seven findings are accepted. The
rulings recorded today for F1, F2, F3 and F7 say what to do.

The coordinator planted these faults on the reviewed tree, and the tests
passed with each. After the correction each must fail an assertion:

- F4: in `test/features/settlement-rules-checks.ts`, `decidedAfter` judges
  the `overrules` of both logs with the ledger of the log with settlements.
- F5: in `src/features/settlement-not-counted.ts`, `handedOther` also
  requires `worktreeTrusted(checked.open)`.
- F6: in `tools/coordinator/runner.py`, `bad` counts only the first and the
  last row.

In the handoff, say for each finding which test now fails with its fault.
If you cannot run something, say so and finish the rest. That alone is no
reason to write the line that marks the work as incomplete.
```

- row 4, logged change: note: Documents, comments, and two printed messages. An agent compared older statements with the change and found eleven that it had made false or incomplete; all are corrected. A prose review of the new document text ended at its limit of three rounds with one strong and nine weak findings, and the coordinator fixed them. Two messages of tl now read "was given a different tree from the current one" and "tarlatan did not keep the tree at the end of review". No rule or decision changed.
- row 4, logged change: names no finding
- row 5, logged change: note: Three lines that my earlier edits left longer than 80 characters, wrapped. One is a comment; the other two build the same printed text from two parts. Every part of bun run check passed on this in a scratch copy.
- row 5, logged change: names no finding
- row 6, correction 2: corrects review my9mbopf-a94yuh
- row 6, correction 2: findings copy `/Users/ethan/Desktop/tarlatan-state/my9hwj3k-fttt3c.my9mbopf-a94yuh.6a1aa2948a3d471d894f70131eaa4021cce2d53c3d80c95bd9362fc23d70a0a6.findings.md`
- row 6, correction 2: finding my9mbopf-a94yuh:F1 (major), path `test/docs/train-rules.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F2 (major), path `test/docs/backlog-rules.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F3 (minor), path `test/docs/train-rules.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F4 (minor), path `test/docs/backlog-preamble.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F5 (minor), path `test/docs/train-rules.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F6 (minor), path `test/program/settlement-reason-output.test.ts`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: finding my9mbopf-a94yuh:F7 (minor), path `docs/coordinating.md`: answered by correction 2; not overruled; no settlement recorded
- row 6, correction 2: owner's notes:

```
From the coordinator, 2026-12-29. All seven findings are accepted, and the
coordinator reproduced F1 to F5.

- F1 to F5: do not patch the five cases one by one. The ruling recorded
  today replaces R3 and makes the gate strict. Rewrite the gate to it. It
  should get shorter.
- F6: assert `notCounted` in `state.session.settlements[].state` of
  `status` for every reason, and that the key is absent without a reason.
- F7: change only the two passages that the finding names. In the example
  in `docs/coordinating.md`, say that the reason concerns the gate review
  when that review is the last usable one after the change. In `README.md`,
  say that the reason concerns the last usable review on the current line
  that ran after the edit, and that tarlatan can also give none. Keep both
  short; the guide has the full list.
- Update every comment and document that describes how the gate reads the
  two files, such as the header comments in `test/docs/` and step 6 of the
  release train in `docs/releasing.md`, if the strict form changes what they
  say.

Run all of `bun run check`, not only parts of it. If you cannot run
something, say so and finish the rest. That alone is no reason to write
the line that marks the work as incomplete.
```

- row 7, logged change: note: Finding my9nkxnz-4iazgw:F1: the fencedDocket fixture now builds the case it describes, one item with the docket's words on a later line. A gate changed to count such a line now fails the test. Also: step 6 of the release train in docs/releasing.md is laid out as a list, with the same content.
- row 7, logged change: names no finding

## Paths

### `.github/workflows/check-parallel.yml`

- row 2, logged change: modified 100644 cc3afd3fe5c88907a4b4161bc8a36ce855ec991f to 100644 2f95c6a60a5cfabce6d4733436699fbade90a9cf

### `.github/workflows/check.yml`

- row 2, logged change: modified 100644 0d181bec163649a4861b6903418fd44ae4f0028b to 100644 4f2cb8d836bb16b3fb4728b5b31938d59cba4d12

### `CHANGELOG.md`

- row 1, implementer: modified 100644 74cca3766ec85053c551874c60856349b45fd4c5 to 100644 ed85521ef7042abf59835a4a8ec49e10ea51f74d
- row 3, correction 1: modified 100644 ed85521ef7042abf59835a4a8ec49e10ea51f74d to 100644 86ba7e99d31c765d822f74521b5b1b66600dd178
- row 4, logged change: modified 100644 86ba7e99d31c765d822f74521b5b1b66600dd178 to 100644 ba470e77cdf78157e7ca951fd250ab17a80b4d65

### `README.md`

- row 1, implementer: modified 100644 172fb0e3ba725bda1bdd47813878b4d54b83c1ff to 100644 09672f8f09b7b6d10870860482deda863cb60789
- row 3, correction 1: modified 100644 09672f8f09b7b6d10870860482deda863cb60789 to 100644 224d0e50b8e2522e5709a4c74a22995d0b7e9268
- row 4, logged change: modified 100644 224d0e50b8e2522e5709a4c74a22995d0b7e9268 to 100644 5006fcd2c4c128a184f0135d294122ab86d2e3eb
- row 6, correction 2: modified 100644 5006fcd2c4c128a184f0135d294122ab86d2e3eb to 100644 15db4b7a981f03df257add37027f1c58baca3456

### `docs/coordinating.md`

- row 1, implementer: modified 100644 277b799124a53050bad82d55e41bc4983302f1a3 to 100644 042b6c2415401f0326080a50957dcc51139d9bb4
- row 3, correction 1: modified 100644 042b6c2415401f0326080a50957dcc51139d9bb4 to 100644 5aa4612a19ea2ea27941be034bda1fed01dabb1b; answers my9kjgqb-l9h6k6:F7
- row 4, logged change: modified 100644 5aa4612a19ea2ea27941be034bda1fed01dabb1b to 100644 88bc9d7003c2631a7a119a73ad49557b2dff8866
- row 6, correction 2: modified 100644 88bc9d7003c2631a7a119a73ad49557b2dff8866 to 100644 7cb83a9a25fcc5b7affcd7d99934e59e2b50289b; answers my9mbopf-a94yuh:F7

### `docs/dependency-intake.md`

- row 4, logged change: modified 100644 62702541b77ee65d99564e935ef3cf4598a2a306 to 100644 4d998a5f113ce001c5ce1e79f19e5b66e94f8250
- row 6, correction 2: modified 100644 4d998a5f113ce001c5ce1e79f19e5b66e94f8250 to 100644 0436f3dd38b141e9c406f7e28a0c905d3571b03b

### `docs/how-it-works.md`

- row 1, implementer: modified 100644 188f88abf9943a53cdfa28007e314a8b7272b508 to 100644 e41504c90c70fe2dde0121f04f9f3295a9e6dffa
- row 3, correction 1: modified 100644 e41504c90c70fe2dde0121f04f9f3295a9e6dffa to 100644 0a1199745ea74f8d6da7b69ec1d56e045c164bfd
- row 4, logged change: modified 100644 0a1199745ea74f8d6da7b69ec1d56e045c164bfd to 100644 8c6e0d5b09180bed4c974cbe4e11b3c470a1203e

### `docs/releasing.md`

- row 4, logged change: modified 100644 2ed72f9846a0de6be435bc22b3488ae40c2155b1 to 100644 5c4da10ac1ea10d04faea2a935e27af1fdb12e8a
- row 6, correction 2: modified 100644 5c4da10ac1ea10d04faea2a935e27af1fdb12e8a to 100644 1feb1dd65abe28efc8c7702b2632d4147bb0f373
- row 7, logged change: modified 100644 1feb1dd65abe28efc8c7702b2632d4147bb0f373 to 100644 80a91d47ae6cbb646b20ea168501c9e4b2e220dc

### `src/domain/README.md`

- row 1, implementer: modified 100644 87ea5aa78d7dd2f4b87cc5bd3944f9e1bd005926 to 100644 4d9110103cf0f6a5a7abc2b2992843289bc761e8
- row 4, logged change: modified 100644 4d9110103cf0f6a5a7abc2b2992843289bc761e8 to 100644 8971193e464b272e343a83f29b232fd95e74517d

### `src/domain/account-ledger.ts`

- row 1, implementer: modified 100644 e4e3a97790193a3442070816075781a89e8192b7 to 100644 2741c79ba3ca6a43f5c03d3d3b0a75569fb253c6

### `src/domain/next-review.ts`

- row 1, implementer: modified 100644 de9f2f7d440cb1a7e4d22dac94cf13015cbe2877 to 100644 bdcac94c16281dc43d8b5448a4f42282d52a231d

### `src/domain/settlement-events.ts`

- row 1, implementer: modified 100644 d46687732435590df40ea3eb7d2c89b160b4d87b to 100644 0be827809b79d7bf4520c1a0fc96c63e83918d60

### `src/domain/settlement-not-counted.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 5d9c68b42d007d3b7da8214dcaccb34720c0b8c6

### `src/facade/README.md`

- row 4, logged change: modified 100644 e2256a1fdfea8350ec9faa311e505eb360406c03 to 100644 1f8d092224a689d46cc891b1be16a4606577a5be

### `src/features/README.md`

- row 1, implementer: modified 100644 7d6c87dfc2daa941cedd99cd5c8ac253d2d779de to 100644 96318b899ff47c2decb16ae8624a3b7d3a9e8a68
- row 4, logged change: modified 100644 96318b899ff47c2decb16ae8624a3b7d3a9e8a68 to 100644 b26c9a93f6ddfcd57d8ef034bebe867c2ee86cd7

### `src/features/command-refusals-gate.ts`

- row 1, implementer: modified 100644 24f8617b6f9da511672cae9502d253780e4afc36 to 100644 7ca386eb711162070390dd9e5b04c77ba2373170

### `src/features/command-rules-gate.ts`

- row 1, implementer: modified 100644 09b8081e1672ff48a85e5baeeaca8ca81777861e to 100644 743cc1db56bc340322d89dce85da08f3ce437188

### `src/features/command-rules-review.ts`

- row 1, implementer: modified 100644 487757d933fcdff6a0c8d89873a9fb3772073326 to 100644 d54e14736f36d7d2c500f5c80d2aec09ecffc56a

### `src/features/finding-ledger-settled.ts`

- row 1, implementer: modified 100644 701f8651b610bbcf6be61296c1afa4ece89bbec3 to 100644 a33ee415e7ca0a76e9cc90040ee597be7734e125

### `src/features/review-schedule.ts`

- row 1, implementer: modified 100644 5d820df006c1c6c757e0f92881976f9b0679fedc to 100644 35980e0691cda81b6fc3e550761d2496dfc384a9

### `src/features/settlement-not-counted.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 47b7d17d4de17b4b36377f38d82fbbac055fc704

### `src/features/settlement-states.ts`

- row 1, implementer: modified 100644 0e8fb53e026904f4edce383e5914bad3f6dadbb3 to 100644 0864ebb0d6aa368f20256d0abf371cfc4b1714d2

### `src/features/settlement-trees.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 806c3df998f180c93728c8eba44e6a4830776824

### `src/format/README.md`

- row 1, implementer: modified 100644 1e9d1c120ffd93f6d1ecca1fd3c42ee14b331d61 to 100644 10359b7adad77d0d1f2ade2cd83b8f456239f795
- row 4, logged change: modified 100644 10359b7adad77d0d1f2ade2cd83b8f456239f795 to 100644 014957d4e5338f543c7ab184d7593444a3b018e2

### `src/format/account-ledger.ts`

- row 1, implementer: modified 100644 b3eae846b45cfab8ec9795e9d3f2e0864c0c48b5 to 100644 af52241633d789ef34d9bb61bf6a2cb5572933e0

### `src/format/account-settlements.ts`

- row 1, implementer: modified 100644 92331a94777b1297da3b054a2c3662a19897d196 to 100644 2538821a5b58eb87bd2b0bb6a3b3621a155a1bfd

### `src/format/settlement-not-counted.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 bdc9da090910eb6574013021e25e4adc8de3cf4e
- row 4, logged change: modified 100644 bdc9da090910eb6574013021e25e4adc8de3cf4e to 100644 b2b8d8bb08cf4add7dd167a5edd0eadd736db9f0
- row 5, logged change: modified 100644 b2b8d8bb08cf4add7dd167a5edd0eadd736db9f0 to 100644 13a16c6e61fa2e3c977ba0313965eae17e79d6bd

### `src/program/README.md`

- row 1, implementer: modified 100644 a04d83f97d73a0fcc2ea5543463754897635e3d5 to 100644 17b0c940bfd4a08af02f708c1f69393219666a1b

### `src/program/review.ts`

- row 1, implementer: modified 100644 6fbec43540efcfd2d83ac7b9bd23574b1c0c84cc to 100644 fd4d38a797bb8efad9cfed1044bea28b858c5ad1

### `test/docs/backlog-fixtures.ts`

- row 3, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 c4a54ce514e209433fb54f5694ee5bec70fc04f8
- row 6, correction 2: modified 100644 c4a54ce514e209433fb54f5694ee5bec70fc04f8 to 100644 81fc33d0e627f2c3cdbff1b9e54d995e6598c702
- row 7, logged change: modified 100644 81fc33d0e627f2c3cdbff1b9e54d995e6598c702 to 100644 0a4707f2678ab601024dde16c83efb71e2e856b2

### `test/docs/backlog-preamble.ts`

- row 3, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 ac161a806b5c49844a1527dadc258a2ba1107d0c
- row 6, correction 2: modified 100644 ac161a806b5c49844a1527dadc258a2ba1107d0c to 100644 525cfc4ef549a44febae106150f4b35d87c7a7d7; answers my9mbopf-a94yuh:F4

### `test/docs/backlog-rules.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 4443272b3b57ff6ff92727e9fcd7e19d92d61a7f
- row 3, correction 1: modified 100644 4443272b3b57ff6ff92727e9fcd7e19d92d61a7f to 100644 e666a00af0601b2d2017f88bfb42f37d321ffc49; answers my9kjgqb-l9h6k6:F2
- row 6, correction 2: modified 100644 e666a00af0601b2d2017f88bfb42f37d321ffc49 to 100644 c4af60d60a98afd6e353652c4cace8421e82541c; answers my9mbopf-a94yuh:F2

### `test/docs/backlog.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 9dec09158d24a82668483e588323fdc76e792156
- row 3, correction 1: modified 100644 9dec09158d24a82668483e588323fdc76e792156 to 100644 8ee56e369fab37ff18c4fee43193a6713ebacf7a
- row 6, correction 2: modified 100644 8ee56e369fab37ff18c4fee43193a6713ebacf7a to 100644 08244f6a85a19c40a6dab759ac7021d1cdf9c944

### `test/docs/check-parallel-workflow.test.ts`

- row 2, logged change: added 000000 0000000000000000000000000000000000000000 to 100644 f6fc9abb06150f618c5c33edae8c8fc1ee590ad0
- row 4, logged change: modified 100644 f6fc9abb06150f618c5c33edae8c8fc1ee590ad0 to 100644 bd3038735576ca68e51ccc3da9257a267f5c1b09

### `test/docs/check-workflow.test.ts`

- row 2, logged change: modified 100644 4d19d3a89024420ab42a84d6945a4298e29bc88d to 100644 ffebe86a529186d76af9bdea3371d5bc8b6a513f

### `test/docs/train-rules.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 acc2924150d79353478b6ba2df214803204811d3
- row 3, correction 1: modified 100644 acc2924150d79353478b6ba2df214803204811d3 to 100644 b1c83ac75545ed477e8c107f1459a930871b1a45; answers my9kjgqb-l9h6k6:F1, my9kjgqb-l9h6k6:F3
- row 6, correction 2: modified 100644 b1c83ac75545ed477e8c107f1459a930871b1a45 to 100644 25e32a00d9f6684261810274e54ab9bd0300412f; answers my9mbopf-a94yuh:F1, my9mbopf-a94yuh:F3, my9mbopf-a94yuh:F5

### `test/features/overrule-verdicts.ts`

- row 3, correction 1: added 000000 0000000000000000000000000000000000000000 to 100644 1666e3ab3b4dce027088a6dcd2d3e6ee48ec0716

### `test/features/settlement-fixed-pending.ts`

- row 4, logged change: modified 100644 85af41d786a3a684c7c6e0f607adb38c35ed42f2 to 100644 108de895dbc376b19225b752ee3b91029bfa1f41
- row 5, logged change: modified 100644 108de895dbc376b19225b752ee3b91029bfa1f41 to 100644 cd3ef8784f491e3b3cc18ed574e0293b295e1df9

### `test/features/settlement-ledger.test.ts`

- row 1, implementer: modified 100644 4d6a5e7698b145723e5786c80e387cfe7304179c to 100644 c82eb9cabfbfe0a7423b0dc5e211f5e8efd8c1c5

### `test/features/settlement-not-counted.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 f720cc335f091443a7bf16daa56e3ff4f436bca1
- row 3, correction 1: modified 100644 f720cc335f091443a7bf16daa56e3ff4f436bca1 to 100644 dbbcd5c9c3d0fde6949935b18d7341ad6944fba4; answers my9kjgqb-l9h6k6:F5

### `test/features/settlement-rules-checks.ts`

- row 1, implementer: modified 100644 6d4fbd6369aba723e7b1e68d295f34d5c43f9e92 to 100644 2d92acc2df1e709d19f4df82c294cadfa12ae6b0
- row 3, correction 1: modified 100644 2d92acc2df1e709d19f4df82c294cadfa12ae6b0 to 100644 e07f6808c492c34bc40ad2c82e26d32d3a704287

### `test/format/settlement-text.test.ts`

- row 1, implementer: modified 100644 a1aad2c5356dd38d8e1ec84f8b408f09fd765d33 to 100644 399b882f50350a81ef4795724033f81a8d8c38c7

### `test/program/account-settled-handoff.test.ts`

- row 1, implementer: modified 100644 976eebc608d88dacc3cd71082f95577d118ac53e to 100644 03e467b22b1d9abc81586ef6290b66e488122f43

### `test/program/brief-settlements-launch.test.ts`

- row 1, implementer: modified 100644 0225431776a543336d64908b5db331c958768828 to 100644 da49604d62cfff7505e0ebaa37533a9c11e18ec6

### `test/program/bun-heap.d.ts`

- row 4, logged change: modified 100644 8384c68cb9c414886ed031fbf91e3940fe848c2a to 100644 cb9cabdd48e81931f77fdb80b42a2edfa1686e59

### `test/program/overrule-settled-twin.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 ecbbd5258c2978fcc9e1ef350d546206d18df61e
- row 3, correction 1: modified 100644 ecbbd5258c2978fcc9e1ef350d546206d18df61e to 100644 f97626a7efc3e139464122ead490f679c8ea6d0a; answers my9kjgqb-l9h6k6:F4

### `test/program/settlement-reason-output.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 d8199a99c879a4b81b1c5337cbee95772f590e60
- row 4, logged change: modified 100644 d8199a99c879a4b81b1c5337cbee95772f590e60 to 100644 17f697a5ce4fc41e11b0c34e0473a823e1998125
- row 6, correction 2: modified 100644 17f697a5ce4fc41e11b0c34e0473a823e1998125 to 100644 cc7ff63161e5ad7a075de5e411ae4b593aa1ad5e; answers my9mbopf-a94yuh:F6

### `test/program/settlement-reason-run.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 b772f234a2268beaa93e12a268e5042eb2664fd0
- row 6, correction 2: modified 100644 b772f234a2268beaa93e12a268e5042eb2664fd0 to 100644 67425ae7322b7639d6fe961cc4f92216a9601b18

### `test/tools/ci-mutants.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 73c6988de07ce61e24db1b21d6647db03be7676d

### `test/tools/runner-bytes.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 bd809e9913413c5dd1d2b14015494c296c430781

### `test/tools/runner-fixtures.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 895076450d3684c0749190196705ea58762c46e9

### `test/tools/runner.test.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 2b88b882c36bf68eb3813fc9b3bab10afc612761
- row 3, correction 1: modified 100644 2b88b882c36bf68eb3813fc9b3bab10afc612761 to 100644 19c7aa41090333fa552bb8f5399257b9cdf26a67; answers my9kjgqb-l9h6k6:F6

### `test/tools/stand-ins.ts`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 7d32366b7afb9ec20b27f861cf55a916bc4f19bb

### `test/tools/stand-ins/bun.py`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 6b2364987355dc20bd6e765e94378eb2193bbe33

### `test/tools/stand-ins/gh.py`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 ff9e8059c86d31f15ab671dfe2081ce9a2f97fbc

### `test/tools/stand-ins/git.py`

- row 1, implementer: added 000000 0000000000000000000000000000000000000000 to 100644 a7516bee8d2d73c3f7495c0b24ec85e5a676ea61

### `tools/coordinator/README.md`

- row 1, implementer: modified 100644 5fb939b112c1970744005c4a50b1fd4d2d82d8ca to 100644 6cf77c855ae0a2956eca677f03465e03efa0a7ae
- row 4, logged change: modified 100644 6cf77c855ae0a2956eca677f03465e03efa0a7ae to 100644 8b34f6f4d2f9d66582a5f59aa223b8ebe4571bc1

### `tools/coordinator/ci_mutants.py`

- row 4, logged change: modified 100644 3cbf10d09e44f1caacc59a287a5d240e13055043 to 100644 efaa802d93963482b2adf9c1bfb66dbf2299f38a

### `tools/coordinator/runner.py`

- row 1, implementer: modified 100644 c832e9bbd0b5091e6b892655aa28739a5b66ffda to 100644 84ffafca1936ad4c7201995c94932f604a50e355
- row 4, logged change: modified 100644 84ffafca1936ad4c7201995c94932f604a50e355 to 100644 433f77761b30d53b3646b92fe70de995610037d3

## Landing

- Commit: cb217bff9bf69b4fbea525c1a0442915b2f350b2
- no path landed outside the session

## Findings

- finding my9kjgqb-l9h6k6:F1 (major), path `test/docs/train-rules.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F2 (major), path `test/docs/backlog-rules.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F3 (minor), path `test/docs/train-rules.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F4 (minor), path `test/program/overrule-settled-twin.test.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F5 (minor), path `test/features/settlement-not-counted.test.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F6 (minor), path `test/tools/runner.test.ts`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9kjgqb-l9h6k6:F7 (minor), path `docs/coordinating.md`: answered, reviewed, by correction 1 (op my9kqymz-wdif6e), seen by review my9libob-rdwdem
- finding my9mbopf-a94yuh:F1 (major), path `test/docs/train-rules.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F2 (major), path `test/docs/backlog-rules.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F3 (minor), path `test/docs/train-rules.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F4 (minor), path `test/docs/backlog-preamble.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F5 (minor), path `test/docs/train-rules.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F6 (minor), path `test/program/settlement-reason-output.test.ts`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9mbopf-a94yuh:F7 (minor), path `docs/coordinating.md`: answered, reviewed, by correction 2 (op my9mqwbg-fktwf7), seen by review my9nkxnz-4iazgw
- finding my9nkxnz-4iazgw:F1 (minor), path `test/docs/backlog-fixtures.ts`: overruled, ruling R8: Finding F1 of review my9nkxnz-4iazgw is overruled: Fixed by the logged change my9nosbr-tnfg1o: the fixture now builds one item with the docket's words on a later line, and a gate that counts such a line fails the test. Recorded as an overrule only because 0.3.18 has no other way to mark a finding fixed by a change. (the finding: The fencedDocket fixture does not build the case of review my9mbopf-a94yuh F1, which R7 requires among the tests. closing() puts '- ' before each item, so the fixture produces four separate items ('- ***', '-   ```', '-   Decision docket: example only', '-   ```'). The reviewer's case is one item whose docket words are on continuation lines indented two spaces, inside a code fence. A gate that counted a continuation line such as '  Decision docket: …' would still pass the test. Pass the item as one string with embedded newlines (for example "***\\n  ```\\n  Decision docket: example only\\n  ```"), as the 'tagged' case does, so the test checks that a docket line on a continuation line does not count.); note: Fixed by the logged change my9nosbr-tnfg1o: the fixture now builds one item with the docket's words on a later line, and a gate that counts such a line fails the test. Recorded as an overrule only because 0.3.18 has no other way to mark a finding fixed by a change.
- finding my9ny3cd-xbcu6y:F1 (major), path `test/docs/backlog-rules.ts`: overruled, ruling R9: Finding F1 of review my9ny3cd-xbcu6y is overruled: The backlog gate accepts a cell with both spaces missing, such as |spine|. It reads the right value: an expired date written that way is still reported. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md. (the finding: The Queue gate accepts cells with both padding spaces missing, contrary to R7(3). At line 155, unpadded returns the bare cell unchanged, so Schema accepts it. I reproduced this for every column, including an expiry of |spine|. The fixture removes only one space, which leaves whitespace for Schema to reject. Validate padding before decoding and add a counterexample with both spaces missing.); note: The backlog gate accepts a cell with both spaces missing, such as |spine|. It reads the right value: an expired date written that way is still reported. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md.
- finding my9ny3cd-xbcu6y:F2 (minor), path `README.md`: overruled, ruling R10: Finding F2 of review my9ny3cd-xbcu6y is overruled: README.md refers to the guide for the cases without a reason, which R4 wanted stated there. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md. (the finding: The awaiting-settlement paragraph says tarlatan can omit the reason and links elsewhere for the conditions. R4 requires the README to state those conditions directly. Give all three: no usable review on the current line after the change, no record of the tree given to that review, or none of the four reasons applies.); note: README.md refers to the guide for the cases without a reason, which R4 wanted stated there. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md.
- finding my9ny3cd-xbcu6y:F3 (minor), path `CHANGELOG.md`: overruled, ruling R11: Finding F3 of review my9ny3cd-xbcu6y is overruled: CHANGELOG.md does not say that next --json has the reason only in the finding ledger. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md. (the finding: The Unreleased entry places notCounted in both SettlementAwaiting and the ledger's awaitingSettlement for all three JSON outputs. next --json exposes the reason through the finding ledger only. Specify that status also exposes it in the session's settlement state and tl account also exposes it in the finding's justification.); note: CHANGELOG.md does not say that next --json has the reason only in the finding ledger. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md.
- finding my9ny3cd-xbcu6y:F4 (minor), path `test/tools/runner.test.ts`: overruled, ruling R12: Finding F4 of review my9ny3cd-xbcu6y is overruled: No test of runner.py has the word AssertionError inside a longer message. Real property tests do, and ci_mutants.py runs have counted them. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md. (the finding: The verdict tests would pass if the runner required AssertionError at the start of the failure message. Every assertion fixture starts with that word. Add a case with AssertionError inside a longer message and assert KILLED to pin the behavior that ruling 6 and owner ruling R2 explicitly preserve.); note: No test of runner.py has the word AssertionError inside a longer message. Real property tests do, and ci_mutants.py runs have counted them. Real, reproduced or read by the coordinator, and no fault in how tl behaves. Overruled under the stopping rule the owner agreed to for this session (2026-12-29): a final review that finds only gaps in tests, comments, or documents ends the rounds, and they go to the next session through docs/backlog.md.
- 19 findings: 5 overruled; 14 answered, reviewed; 0 answered, not reviewed; 0 not attributable; 0 superseded; 0 open
