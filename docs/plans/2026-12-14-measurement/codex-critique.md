### Critique

Claude’s same-tree, same-scope shadow reviews isolate the client comparison at gate checkpoints without changing live decisions. The plan keeps historical comparisons descriptive, labels tasks before outcomes, and reports unconfirmed findings separately. Its seeded corpus adds a known denominator that includes defects both reviewers miss. Its scratch runs also let both clients implement the exact same task, which my live assignments do not.

Gate-only shadows sample trees that reach a gate under the current workflow. They cannot tell us how the client difference changes at earlier checkpoints. Claude’s rule that Codex must win at least 70% of at least 15 discordant pairs could show a client advantage at equal scope. It cannot establish that client matters more than scope or justify choosing Codex for gates across scopes. The plan gives no reciprocal rule for a Claude lead, leaves the choice of test and interval open, and sets no enrollment cap for shadows.

The plan says corpus selection rules are fixed but does not specify them. The coordinating expert could choose mutants Claude tends to find or use file-and-line matching that rejects an equivalent finding phrased differently. Counting false findings only after an owner overrule makes the rate depend on which claims get challenged. A later edit to the same lines does not establish that an earlier reviewer missed the defect, and `git blame` can assign a pre-existing defect to the last editor.

My plan adds matched whole-tree reviews at first review, after correction, and when a gate is owed. It crosses client and scope on the same post-correction trees, checks alleged misses against the exact prior tree and brief, and separately randomizes implementer and corrector assignments in live work.

### Changes I would make

1. Add a small seeded panel as a secondary study with its own launch cap. Verify each mutant independently, freeze selection and matching rules before launch, and account for mutants sharing a tree and review. Keep the original panel fixed across model releases and report later additions separately.
2. Prespecify how I would compare the client and scope effects on the same post-correction trees, using percentage points for both. Four trees can suggest which effect to test next. My conservative decision rule can also leave a practically meaningful client difference unresolved with 12 whole-tree pairs.

### Points I would hold

1. Keep confirmed material findings on ordinary work as the primary review outcome. Seeded recall measures detection on a known set, and the three checkpoints show where any client advantage recurs.
2. Keep source-blind verification tied to the exact tree and contract, with owner rulings counted as workload and a conflict-checked human arbiter for design disputes. That keeps vendor experts and production decisions from determining study verdicts.
3. Keep separate randomized live assignments for implementation and correction, scored against frozen first-attempt checks. Scratch pairs control task difficulty more directly. Live assignments measure performance in ordinary development and give correction its own comparison.