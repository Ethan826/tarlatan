# When to stop reviewing: a literature survey for tarlatan's gate loop

Date: 2026-12-09. Scope: published practice and research on stopping rules for iterative inspection, testing and correction loops, applied to tarlatan's implement, review, correct and gate cycle.

## How to read this

Each entry gives a citation, a URL where I found one, and a takeaway. Evidence strength is marked as:

- **[E]**: empirical study (controlled experiment, field data, or mined repositories).
- **[M]**: mathematical or statistical model, validated to some degree.
- **[P]**: practitioner guidance or opinion, including books built on consulting data that was not published in reviewable form.
- **[V]**: verified in this session against an abstract, publisher page or the source itself. Entries without [V] are cited from my own knowledge of the literature. I am confident they exist, but I did not re-check their page numbers or figures today.

Where I could not confirm a specific number, I say so.

The problem in one paragraph: tarlatan's exit condition is "the gate review finds nothing." Three facts from the literature bear on it. First, an inspector finds only a fraction of the defects present, so one clean pass is weak evidence (sections 1 and 2). Second, fixes inject defects at a measurable rate, so every correction round creates new material to find (section 4). Third, LLM reviewers vary from run to run and produce many comments that developers judge invalid or not worth acting on (section 5). Read together, "gate empty" is a sampling event, not a measurement. Without a severity floor, a review loop over a nonzero bad-fix rate need not converge, and the literature's stopping rules are built on estimates and costs instead.

---

## 1. Inspection exit criteria and stopping rules

**Fagan, M. E. (1976). "Design and code inspections to reduce errors in program development." *IBM Systems Journal* 15(3), 182–211.** [E/P] PDF: https://www.ida.liu.se/~TDDC90/labs/lab-papers/fagan76.pdf

Fagan's process ends with *follow-up*: the moderator checks that every reported defect was reworked, and the work product is re-inspected when the rework was substantial. The commonly cited rule is re-inspection when more than about 5% of the material changed; I recall that threshold from Fagan, but I did not re-verify the exact figure today. *Takeaway:* the founding inspection process does not use "the next inspection finds nothing" as its exit condition. Exit means the logged findings were dispositioned and verified. A *second full inspection* is triggered by the size of the rework, not by default. This supports a re-gate scoped to the correction, with a full re-inspection only when the correction is large.

**Fagan, M. E. (1986). "Advances in software inspections." *IEEE TSE* 12(7), 744–751.** [E/P]

Fagan reports later IBM data and keeps exit criteria and re-inspection tied to rework. *Takeaway:* the same as above, with stronger emphasis on recording defect data per inspection so the process can be controlled statistically.

**Gilb, T., & Graham, D. (1993). *Software Inspection*. Addison-Wesley.** [P] Secondary summaries: https://www.modernanalyst.com/Resources/Articles/tabid/115/ID/1235/Using-Extreme-Inspections-to-Significantly-Improve-Requirements-Practice.aspx ; https://cmcrossroads.com/article/inspection-entry-exit-criteria-gilbgraham

Gilb and Graham turn inspection into a measurement process. Checkers work at an "optimum checking rate" of a few pages per hour. Each check yields an estimate of the *remaining major defects per page*, computed from the found count and a known detection effectiveness. The document exits only when that estimate is below a numeric threshold. Below-threshold documents ship, and the rest go back for rework or are rejected. Gilb also uses *sampling*: inspect a few pages carefully and extrapolate rather than skim everything. The exact threshold (0.25 major per page is often quoted) **could not be verified** in this session. *Takeaway:* the canonical exit criterion is an *estimate of what remains*, compared with a threshold and counting only *major* defects. Minor defects do not gate exit. This directly supports severity-gated exit, and it means "found zero" only counts if detection effectiveness is known.

**IEEE Std 1028-2008, *IEEE Standard for Software Reviews and Audits*.** [P]

The standard requires every inspection to have stated exit criteria and allows three outcomes: accept, accept with verified rework, or re-inspect. *Takeaway:* "accept with rework verified by the moderator, no re-inspection" is a sanctioned standard outcome, the analogue of "approve with comments."

**Porter, A., Siy, H., Toman, C., & Votta, L. (1997). "An experiment to assess the cost-benefits of code inspections in large scale software development." *IEEE TSE* 23(6), 329–346.** [E][V] https://userweb.cs.txstate.edu/~rp31/papersSQ/PorterEtAl_TSE.pdf

In a field experiment at Lucent (88 inspections over 18 months), the authors randomized team size (1, 2 or 4 reviewers) and the number of sessions (1 or 2, with or without repair in between). Effort was driven by the total number of reviewers. Two-session inspections with repair in between roughly doubled the interval, and the gain in defects found was modest. Two-person inspections without repair were faster and found roughly 10% fewer defects. *Takeaway:* the best field experiment on repeated inspection rounds found that extra rounds cost time and returned little. It is evidence against "always one more full round."

**Biffl, S., Freimut, B., & Laitenberger, O. (2001). "Investigating the cost-effectiveness of reinspections in software development." ICSE 2001, 155–164. doi:10.1109/ICSE.2001.919090** [E][V]

The paper offers a cost-benefit model for deciding whether to re-inspect, tested on 31 student teams that inspected and then re-inspected a requirements document. Re-inspection had a lower benefit and net gain than the first inspection but was still net positive for most teams under conservative assumptions. The main drivers of the net gain were the *estimated number of remaining major defects* and their benefit. *Takeaway:* a re-inspection should be *decided*, using an estimate of remaining majors and a cost model, not triggered unconditionally. This is the closest published analogue to tarlatan's "should another gate run?" Caveat: the subjects were students and the work product was a requirements document.

**Kemerer, C. F., & Paulk, M. C. (2009). "The impact of design and code reviews on software quality: An empirical study based on PSP data." *IEEE TSE* 35(4), 534–550.** [E]

Using PSP data, the authors show that review effectiveness falls as the review rate rises. The recommended ceiling is about 200 LOC per hour. *Takeaway:* a reviewer's yield depends on attention per unit of material. For an LLM reviewer the analogue is scope: a whole-tree gate spreads attention thin, while a gate scoped to a diff concentrates it. This is an inference; the study is about humans.

**Adams, E. N. (1984). "Optimizing preventive service of software products." *IBM J. Res. Dev.* 28(1), 2–14.** [E]

In IBM field data, most defects had very long mean times to failure: a large share would surface only after centuries of use, and a small fraction caused most of the field failures. *Takeaway:* defects differ enormously in consequence. A loop that treats every finding as gating spends most of its effort on defects that would never matter. This is the classic empirical basis for severity triage.

---

## 2. Capture-recapture after Eick

**Eick, S. G., Loader, C. R., Long, M. D., Votta, L. G., & Vander Wiel, S. (1992). "Estimating software fault content before coding." ICSE 1992, 59–65.** [E/M]
**Vander Wiel, S. A., & Votta, L. G. (1993). "Assessing software designs using capture-recapture methods." *IEEE TSE* 19(11), 1045–1054.** [M]

These papers are the baseline already in tarlatan's plan. The second shows that the estimators are biased when detection probabilities are heterogeneous, which is the normal case in inspections.

**Briand, L. C., El Emam, K., Freimut, B. G., & Laitenberger, O. (2000). "A comprehensive evaluation of capture-recapture models for estimating software defect content." *IEEE TSE* 26(6), 518–540.** [E/M][V] Record: https://pure.ul.ie/en/publications/a-comprehensive-evaluation-of-capture-recapture-models-for-estima/ ; precursor report: https://ehealthinformation.ca/web/default/files/wp-files/isern-97-22.pdf

The authors evaluated the Otis et al. family of models (M0, Mt, Mh, Mth) on real inspection data. The models generally *underestimate*, and the number of inspectors strongly affects accuracy. The precursor report states that with fewer than four inspectors no model was accurate enough and underestimation could be substantial. The Mh jackknife (Mh-JK) was the most robust overall. *Takeaway:* with few inspectors, capture-recapture *undercounts* what remains. Because the bias runs that way, a stopping rule built on it would stop too early.

**El Emam, K., & Laitenberger, O. (2001). "Evaluating capture-recapture models with two inspectors." *IEEE TSE* 27(9), 851–864. doi:10.1109/32.950319** [M][V, abstract only] https://www.bohrium.com/paper-details/evaluating-capture-recapture-models-with-two-inspectors/812461632092372992-2431

This is a Monte Carlo study of the exact two-inspector case: 48 study points with 1,000 simulated inspections each. Several models were dropped because they failed too often with two inspectors. MhJE and MtCh (Chao's Mt estimator) were evaluated. The abstract concludes that the most appropriate model for two inspectors is one that allows the *inspectors to differ in capability*, which fits the Mt family. I did not see the bias and dispersion figures. *Takeaway:* two-inspector estimation is possible. Use an estimator with per-inspector detection probabilities (Mt/Chao), expect it to fail outright when the overlap is zero, and treat it as a rough signal.

**Petersson, H., Thelin, T., Runeson, P., & Wohlin, C. (2004). "Capture-recapture in software inspections after 10 years research: theory, evaluation and application." *Journal of Systems and Software* 72(2), 249–264. doi:10.1016/S0164-1212(03)00090-6** [review][V, abstract] https://lup.lub.lu.se/search/publication/282e2518-f7d2-49e0-bd9c-49934bcf9849

This review of the decade's work recommends Mh-JK in most evaluations and lays out an inspection process with *decision points driven by capture-recapture estimates* (for example, whether to re-inspect). *Takeaway:* the field's settled view is that the estimates support a re-inspect-or-proceed decision but are too biased to act as precise counts.

**Wohlin, C., & Runeson, P. (1998). "Defect content estimations from review data." ICSE 1998.** [E/M] The paper proposes the Detection Profile Method, a curve fit to how many reviewers found each defect, as an alternative to capture-recapture for small teams. **Miller, J. (1999). "Estimating the number of remaining defects after inspection." *Software Testing, Verification and Reliability* 9(3).** [E/M] Miller compares estimators and confirms the small-team problems.

**Mills, H. D. (1972). "On the statistical validation of computer programs." IBM Federal Systems Division report.** [M]

Mills proposed *defect seeding*: plant known defects, observe the fraction the inspector finds, and use that detection rate to estimate the native defects left. *Takeaway:* for LLM reviewers, seeding is arguably *more* usable than two-inspector capture-recapture. Mutants or planted bugs can be generated cheaply, and they measure each reviewer's detection rate directly instead of inferring it from overlap. The classic caveat applies: seeded defects must resemble real ones. Mutation-testing research worries about the same thing.

**Usability with two LLM reviewers (synthesis, not a source).** Capture-recapture assumes (a) a closed population, meaning no defects added or removed between "captures"; (b) independent captures; and (c) correct matching of the same defect across inspectors. Claude and Codex reviewing *the same tree* in the *same round* can meet (a). They will violate (b) in a correlated way, since both families are trained on similar code and tend to flag the same salient issues. Positive dependence raises the overlap and so produces *underestimates*, the same direction as the small-team bias. (c) needs a deduplication step that matches findings by location and cause. Net effect: a two-LLM Chao/Mt estimate gives a *floor* on remaining defects, not a central estimate. It is still informative when it is high (little overlap means much remains), and only weakly informative when it is low. Running the same model k times (k "inspectors" with different seeds or prompts) gives more captures and allows Mh-JK, but the runs are even more correlated. No published study I found validates capture-recapture on LLM reviewers. **The literature is empty here.**

**Böhme, M. (2018). "STADS: Software Testing as Species Discovery." *ACM TOSEM* 27(2).** [M/E][V] https://arxiv.org/abs/1803.02130

Böhme treats test generation (fuzzing) as species discovery and estimates residual risk with Good-Turing. The probability that the next input reveals an unseen "species" is about f1/n, where f1 counts species seen exactly once. *Takeaway:* this is a better fit than two-inspector capture-recapture when one reviewer is *sampled many times*. Count how many distinct findings appeared in exactly one of n review samples. If singletons dominate, discovery is still active and stopping is premature. If findings recur across samples and new singletons are rare, the discovery probability is low. This is the most principled published basis for treating LLM review as repeated sampling. It has not been validated for LLM review.

---

## 3. Reliability growth and "when to stop testing"

**Goel, A. L., & Okumoto, K. (1979). "Time-dependent error-detection rate model for software reliability and other performance measures." *IEEE Trans. Reliability* R-28(3), 206–211.** [M]
**Musa, J. D. (1975). "A theory of software reliability and its application." *IEEE TSE* SE-1(3), 312–327.** [M]
**Musa, J. D., & Okumoto, K. (1984). "A logarithmic Poisson execution time model for software reliability measurement." ICSE 1984.** [M]

These models describe cumulative defects found as a nonhomogeneous Poisson process whose rate decays as defects are removed. *Takeaway:* they assume perfect repair (fixing does not add defects) and a fixed operational profile. tarlatan breaks both: fixes inject defects, and each review "profile" changes with the prompt. Imperfect-debugging extensions exist (models with a fault-introduction rate). Their message is that with nonzero injection the curve levels off at a *nonzero floor* instead of reaching zero.

**Okumoto, K., & Goel, A. L. (1980). "Optimum release time for software systems based on reliability and cost criteria." *Journal of Systems and Software* 1, 315–318.** [M]

Release time is chosen to minimize expected cost: testing cost plus the cost of fixing a defect in test plus the higher cost of a field failure, under a reliability constraint. *Takeaway:* the stopping rule is "stop when the marginal cost of another round exceeds the expected value of what it will find," not "stop at zero."

**Dalal, S. R., & Mallows, C. L. (1988). "When should one stop testing software?" *JASA* 83(403), 872–879.** [M]

The paper derives an optimal stopping rule from the trade-off between the cost of continued testing and the cost of leaving defects in the field. The rule is stated in terms of *the recent rate of finding defects*: stop when the number found in the latest interval falls below a computable threshold. *Takeaway:* stopping is triggered by the recent discovery rate falling below a cost-derived level. The tarlatan analogue: stop when the last gate's *weighted* yield (severity times confidence) falls below a set value, not when it hits zero.

**Musa, J. D., & Ackerman, A. F. (1989). "Quantifying software validation: when to stop testing?" *IEEE Software* 6(3), 19–27.** [M/P]
**Musa, J. D., Iannino, A., & Okumoto, K. (1987). *Software Reliability: Measurement, Prediction, Application*. McGraw-Hill.** [M]

Musa's reliability demonstration chart is Wald's SPRT applied to failure data. The software is accepted once enough failure-free execution has accumulated relative to failures seen, rejected if failures come too fast, and testing continues in between. *Takeaway:* SPRT gives a three-way decision (accept, reject, continue) with *controlled error rates* fixed in advance, and its expected sample size is minimal. The appeal for tarlatan is that it formalizes "one more round" as a statistical decision with a known false-accept risk.

**Wald, A. (1945). "Sequential tests of statistical hypotheses." *Annals of Mathematical Statistics* 16(2), 117–186.** [M]

*Takeaway:* SPRT needs a per-trial likelihood under each hypothesis. For tarlatan, a "trial" could be one independent review sample, and the observation could be whether it produced a *blocking* finding. H0 would be "blocking-defect discovery probability ≤ p0" and H1 "≥ p1." Wald's thresholds A ≈ (1−β)/α and B ≈ β/(1−α) then set the decision. One caveat is binding: SPRT assumes the system under test does not change between trials. A correction resets the experiment. That leads to the next entry.

**Littlewood, B., & Wright, D. (1997). "Some conservative stopping rules for the operational testing of safety-critical software." *IEEE TSE* 23(11), 673–683. doi:10.1109/32.637384** [M][V] https://openaccess.city.ac.uk/1614/

The paper asks what to do after a test fails and the fault is fixed. The common rule, "treat the fixed software as new and require it to pass the full original test again," turns out *not* to be conservative in all cases. The authors propose Bayesian stopping rules that use the failure history. *Takeaway:* this is the closest published result to tarlatan's "a gate finding forces a full new gate" rule. Restarting from scratch after each fix discards evidence and is not reliably the safe choice. The evidence should accumulate across rounds, with the fix treated as a change of bounded size.

**Butler, R. W., & Finelli, G. B. (1993). "The infeasibility of quantifying the reliability of life-critical real-time software." *IEEE TSE* 19(1), 3–12.** [M]

*Takeaway:* statistical testing cannot demonstrate very low failure rates in any practical time. The tarlatan analogue: no number of clean LLM gates can show "no defects remain." The gate should claim a bounded residual risk for a stated class of defects, not absence.

**Ehrlich, W., Prasanna, B., Stampfel, J., & Wu, J. (1993). "Determining the cost of a stop-test decision." *IEEE Software* 10(2), 33–42.** [E/M] This is an AT&T case study applying a cost-based stopping decision with reliability growth models. I did not re-check the page numbers today.

---

## 4. Defects injected by fixes

**Jones, C.: bad-fix injection.** [P] Secondary: https://swreflections.blogspot.com/2011/11/incorrect-bug-fixes.html

Jones reports, in several books (*Applied Software Measurement*; *The Economics of Software Quality* with Bonsignour, 2011; and the essay "Geriatric Issues of Aging Software"), that roughly **7% of defect repairs introduce a new defect**, rising above **20%** in complex, poorly structured code. I found these figures only in a secondary quote and **did not verify them against Jones's text**. Jones's data comes from his consultancy and is not published in reviewable form. *Takeaway:* treat 7% as a practitioner order of magnitude. Even at that rate, a loop of k correction rounds expects about 0.07 × (fixes per round) new defects per round, so a loop whose exit is "zero findings" has a floor it cannot get below.

**Yin, Z., Yuan, D., Zhou, Y., Pasupathy, S., & Bairavasundaram, L. N. (2011). "How do fixes become bugs?" ESEC/FSE 2011, 26–36.** [E][V] https://www.eecg.utoronto.ca/~yuan/papers/incorrect_fix_abstract.html

At least **14.8–24.4%** of sampled post-release fixes in Linux, OpenSolaris, FreeBSD and a commercial OS were incorrect and affected users. **39%** of concurrency-bug fixes were incorrect. **27%** of incorrect fixes were written by developers who had never touched the files involved. *Takeaway:* the best measured bad-fix rate is well above Jones's 7% for hard classes of bugs. Fixes made without context are worse, and a correction agent working in a fresh context is in exactly that position. This supports giving the corrector the original finding's evidence and putting the fix diff itself under focused review.

**Park, J., Kim, M., Ray, B., & Bae, D.-H. (2012). "An empirical study of supplementary bug fixes." MSR 2012, 40–49. doi:10.1109/MSR.2012.6224298** [E][V] https://bibtex.github.io/MSR-2012-ParkKRB.html

In Eclipse JDT, SWT and Mozilla, **22–33%** of bugs needed more than one fix commit. In JDT, **91%** of supplementary fixes touched the *same lines* as the initial fix (72% in SWT). *Takeaway:* this is direct evidence for the fix churn tarlatan sees. Follow-up defects cluster *in the lines the previous fix just wrote*. A scoped re-review of the correction diff aims exactly where the next defect is most likely.

**Gu, Z., Barr, E. T., Hamilton, D. J., & Su, Z. (2010). "Has the bug really been fixed?" ICSE 2010.** [E/M] PDF: https://www.cs.ucdavis.edu/~su/publications/icse10-badfix.pdf

The paper defines bad fixes (fixes that fail to remove the bug, or that add new bugs) and checks fixes against the original failing input and nearby inputs. *Takeaway:* the practical check on a fix is to run it against the original failure *and its neighbors*. This supports requiring a failing input per finding, which can then be re-run after the fix.

**Śliwerski, J., Zimmermann, T., & Zeller, A. (2005). "When do changes induce fixes?" MSR 2005.** [E] This is the SZZ algorithm: trace fix commits back to the commits that introduced the bug. The paper also showed that fix-inducing changes are themselves often fixes. **Mockus, A., & Weiss, D. M. (2000). "Predicting risk of software changes." *Bell Labs Technical Journal* 5(2).** [E] **Kamei, Y., et al. (2013). "A large-scale empirical study of just-in-time quality assurance." *IEEE TSE* 39(6).** [E] *Takeaway:* risk rises with change size, the number of files touched, and lack of prior exposure to the files. Small, local corrections are safer, which argues for capping the size of each correction.

**Christenson, D. A., & Huang, S. T. (1996). "Estimating the fault content of software using the fix-on-fix model." *Bell Labs Technical Journal* 1(1).** [M][V, existence via secondary citation]

The paper estimates the remaining faults from the rate of *fix-on-fix* events, meaning fixes that themselves had to be fixed. *Takeaway:* tarlatan already records which gate findings land in code the previous correction wrote. That ratio is a measured fix-on-fix rate and could feed an estimate of what remains. I could not read the model's details.

**Practices that limit fix injection (summary).** Fagan's follow-up (verify each fix, re-inspect when rework is large); Gu et al. (re-run the original failing input and nearby inputs); Park et al. (focus on the same lines); the JIT-risk literature (keep fixes small); and the near-universal regression-test-per-bug practice, which is strong as practitioner guidance but sparse as controlled evidence. I know of no controlled study that isolates "a test required for each fix" as a cause of lower bad-fix rates. **The literature is thin here.**

---

## 5. LLM-specific: self-refinement, critics, judges, code review and debate

### Self-refinement and self-correction

**Madaan, A., et al. (2023). "Self-Refine: Iterative refinement with self-feedback." NeurIPS 2023.** [E] The model generates, critiques its own output and refines, up to a fixed number of iterations or until the model says to stop. Most of the gain came in the first one or two iterations, with diminishing returns after that. *Takeaway:* the published loops use a small *fixed cap* plus a self-declared stop, not a convergence proof. The early-heavy gain curve matches reliability growth.

**Shinn, N., et al. (2023). "Reflexion: Language agents with verbal reinforcement learning." NeurIPS 2023.** [E] Retries are driven by *external* signals (unit tests, environment rewards) and capped at a fixed number of trials. *Takeaway:* the iterative-repair successes depend on an external verifier.

**Gou, Z., et al. (2024). "CRITIC: Large language models can self-correct with tool-interactive critiquing." ICLR 2024.** [E] Self-correction works when the critique is grounded in tools (search, code execution) and degrades without them. *Takeaway:* a finding backed by a tool result, such as a failing test, is worth more than a finding asserted in prose.

**Huang, J., et al. (2024). "Large language models cannot self-correct reasoning yet." ICLR 2024.** [E] Without external feedback, *intrinsic* self-correction does not improve reasoning accuracy and often makes it worse, because models change correct answers to wrong ones. Earlier reported gains came from oracle stopping (stop when the answer is right). *Takeaway:* a loop that keeps asking "is anything wrong?" will produce changes whether or not anything is wrong. Correct-to-incorrect flips are the LLM version of bad fixes.

**Kamoi, R., et al. (2024). "When can LLMs actually correct their own mistakes? A critical survey of self-correction of LLMs." *TACL* 12.** [review] The survey concludes that self-correction works reliably mainly with reliable external feedback or in tasks where verification is much easier than generation. *Takeaway:* invest in verifiable evidence (tests, type errors, reproductions), not in more review rounds.

**Olausson, T. X., et al. (2024). "Is self-repair a silver bullet for code generation?" ICLR 2024.** [E][V] https://arxiv.org/abs/2306.09896

Once the cost of repair is counted, self-repair gains on HumanEval and APPS are modest, uneven and sometimes absent. The bottleneck is *feedback quality*: a stronger model's feedback improved results, and expert human feedback raised the number of repaired GPT-4 programs passing all tests by **1.58×**. *Takeaway:* the quality of each finding matters more than the number of rounds. A cross-family reviewer (Codex reviewing Claude's code, or the reverse) is the "stronger or different feedback" setting the paper found helpful. This is an analogy, not a test of it.

**Stechly, K., Valmeekam, K., & Kambhampati, S. (2024). "On the self-verification limitations of large language models on reasoning and planning tasks." arXiv:2402.08115.** [E] (Also Valmeekam, Marquez & Kambhampati 2023, "Can large language models really improve by self-critiquing their own plans?", arXiv:2310.08118.) With an LLM verifier, performance collapsed relative to a sound external verifier, largely because of false positives and false negatives in verification. *Takeaway:* an LLM gate is itself a noisy verifier, and its false positives drive needless corrections.

### LLM-as-judge variance and bias

**Zheng, L., et al. (2023). "Judging LLM-as-a-judge with MT-Bench and Chatbot Arena." NeurIPS 2023 Datasets and Benchmarks.** [E] The paper documents position bias, verbosity bias and self-enhancement bias, along with mitigations (swap positions, reference-guided grading). **Wang, P., et al. (2024). "Large language models are not fair evaluators." ACL 2024.** [E] Changing the order of candidates can flip verdicts, and the paper proposes calibration by swapping positions and sampling several times. **Panickssery, A., Bowman, S. R., & Feng, S. (2024). "LLM evaluators recognize and favor their own generations." NeurIPS 2024.** [E] Self-preference correlates with the model's ability to recognize its own outputs. *Takeaway:* same-family review is biased toward approval, which supports tarlatan's cross-family gate. Verdicts vary with framing, so one gate run is one draw from a distribution.

**Klishevich, E., et al. (2025). "Measuring determinism in large language models" (applied to code review). arXiv:2502.20747.** [E][V, abstract] Four LLMs were given 70 Java commits five times each at temperature 0, and their review outputs still varied. *Takeaway:* run-to-run variation in LLM code review is measured, not hypothetical, even at temperature 0. "Gate came back clean" partly reflects which sample was drawn.

### LLM and modern code review studies

**Mäntylä, M. V., & Lassenius, C. (2009). "What types of defects are really discovered in code reviews?" *IEEE TSE* 35(3), 430–448.** [E] **Beller, M., Bacchelli, A., Zaidman, A., & Juergens, E. (2014). "Modern code reviews in open-source projects: which problems do they fix?" MSR 2014.** [E] In both studies about **75%** of review-triggered changes are *evolvability* (readability, structure, documentation), not functional defects. **Bacchelli, A., & Bird, C. (2013). "Expectations, outcomes, and challenges of modern code review." ICSE 2013.** [E] **Czerwonka, J., Greiler, M., & Tilford, J. (2015). "Code reviews do not find bugs: how the current code review best practice slows us down." ICSE SEIP 2015.** [E/P] *Takeaway:* even human review mostly yields non-functional improvements. A late gate that yields small evolvability items is normal behavior for review, not a sign that the code is still defective.

**Cihan, U., et al. (2025). "Automated code review in practice." ICSE SEIP 2025. arXiv:2412.18531.** [E][V, abstract] https://arxiv.org/abs/2412.18531

This is an industrial study of an LLM reviewer (Qodo PR-Agent) at Beko covering 4,335 PRs. **73.8%** of automated comments were marked resolved. The average PR closure time rose from **5h52m to 8h20m**. Practitioners reported faulty reviews, unnecessary corrections and irrelevant comments. *Takeaway:* LLM review comments are often acted on, and acting on all of them costs real cycle time. "Resolved" measures uptake, not value.

**Sun, T., et al. (2025). "BitsAI-CR: Automated code review via LLM in practice." FSE 2025 Industry. arXiv:2501.15134.** [E][V, abstract] https://arxiv.org/abs/2501.15134

ByteDance's two-stage system pairs a RuleChecker (219 rules) with a separate *ReviewFilter* LLM that validates each candidate comment. It reached **75.0%** precision and a 26.7% "Outdated Rate" (the share of flagged lines later changed) for Go. Rules whose comments developers rarely act on are *pruned* using that rate. *Takeaway:* the production answer to LLM review noise is a *second-stage filter* that checks each finding, plus a feedback loop that retires low-value finding classes. Even after filtering, about one comment in four is wrong.

**Lin, H. Y., Liang, M., Thongtanunam, P., & Tantithamthavorn, K. (2026). "Is agentic code review helpful? Mining developers' feedback to CodeRabbit reviews in the wild." arXiv:2607.03316.** [E][V, abstract]

Across 31,073 review/feedback pairs from 10,191 PRs in 239 repositories, **36.4%** of comments were accepted, **7.3%** led to discussion and **56.3%** were rejected, mainly as invalid (false positives, redundant, out of scope). Agentic comments focused more on functional concerns than human reviews do, and functional comments were more likely to be invalid. A lightweight classifier predicted rejection with up to 76% F1. *Takeaway:* in the wild, most agentic review comments are rejected. The ones that look most like bug reports are the most likely to be invalid, so a gate finding needs evidence before it forces a correction.

**Sun, K., et al. (2025). "Does AI code review lead to code changes? A case study of GitHub Actions." arXiv:2508.18771.** [E][V, abstract] The study covers 16 AI review Actions, more than 22,000 comments and 178 repositories. Comments that are concise, include code snippets and are anchored to specific hunks are more likely to lead to changes. *Takeaway:* findings that are local and concrete get acted on. This indirectly supports proof-carrying findings.

### Debate and multi-agent convergence

**Du, Y., Li, S., Torralba, A., Tenenbaum, J. B., & Mordatch, I. (2024). "Improving factuality and reasoning in language models through multiagent debate." ICML 2024.** [E] Debate improves accuracy, and agents converge on an answer within a few rounds. The paper uses a fixed number of rounds.

**Liang, T., et al. (2024). "Encouraging divergent thinking in large language models through multi-agent debate." EMNLP 2024.** [E] The paper names "degeneration of thought" (a model locks onto its earlier view) and uses a judge that can *end debate early* once it is satisfied. *Takeaway:* a judge-driven early stop is the norm in practice.

**Smit, A., et al. (2024). "Should we be going MAD? A look at multi-agent debate strategies for LLMs." ICML 2024.** [E] Debate methods do not reliably beat cheaper ensembles like self-consistency, and they are sensitive to hyperparameters. *Takeaway:* more rounds of interaction are not reliably better than more independent samples. This favors *parallel independent reviews* (which support overlap and Good-Turing estimates) over long serial loops.

**Hu, T., Tan, Z., Wang, S., Qu, H., & Chen, T. (2025). "Multi-agent debate for LLM judges with adaptive stability detection." NeurIPS 2025. arXiv:2510.12697.** [E/M][V, abstract] https://arxiv.org/abs/2510.12697

Fixed-round debate either stops before consensus or wastes compute after it. The authors model the judges' collective correctness as a time-varying mixture of two Beta-Binomial distributions and stop when the fitted distribution stops changing between rounds, using a Kolmogorov-Smirnov test. Their abstract reports large cost savings with accuracy kept. *Takeaway:* this is the only published *statistical stopping rule for an LLM multi-round judging loop* I found. The idea transfers: stop when the distribution of verdicts is stable across rounds, not when one round is empty. It applies to judging a fixed artifact. tarlatan's artifact changes between rounds, so the transfer is partial.

**Wang, X., et al. (2023). "Self-consistency improves chain of thought reasoning in language models." ICLR 2023.** [E] Majority vote over independent samples beats a single sample. *Takeaway:* if a gate must be binary, k independent gate samples with a vote (or "a blocking finding confirmed by at least two samples") lowers the variance of the gate decision.

**Where the LLM literature is thin.** I found no peer-reviewed study of *stopping rules for iterative LLM code review on a changing codebase*, of bad-fix rates for LLM corrections in response to LLM review, or of capture-recapture or seeding applied to LLM reviewers. Everything in this section that applies to tarlatan is an inference from adjacent results.

---

## 6. Industry policies

**Google Engineering Practices, "The Standard of Code Review."** [P][V] https://google.github.io/eng-practices/review/reviewer/standard.html

Verbatim: reviewers "should favor approving a CL once it is in a state where it definitely improves the overall code health of the system being worked on, even if the CL isn't perfect"; "there is no such thing as 'perfect' code—there is only better code"; "Instead of seeking perfection, what a reviewer should seek is *continuous improvement*"; and for minor points, "prefix it with something like 'Nit: '". *Takeaway:* the most widely cited industry rule is an explicit *improvement threshold*, not a zero-findings threshold, with a defined way to raise non-blocking comments. Google's guide also lets a reviewer approve with comments when the author can be trusted to address them, and expects follow-up cleanups to be filed rather than blocking the change.

**Sadowski, C., Söderberg, E., Church, L., Sipko, M., & Bacchelli, A. (2018). "Modern code review: a case study at Google." ICSE SEIP 2018.** [E] Changes at Google are small and reviews are fast, mostly one reviewer with few iterations. *Takeaway:* the convergence comes from small changes and few rounds, not from exhaustive rounds.

**Rigby, P. C., & Bird, C. (2013). "Convergent contemporary software peer review practices." ESEC/FSE 2013.** [E] Across projects, review practice converged on small changes, early and frequent review, and about two reviewers. *Takeaway:* two reviewers is the empirical norm, and adding more has diminishing returns.

**Conventional Comments (conventionalcomments.org).** [P] Comments are labeled (`issue`, `suggestion`, `nitpick`, `question` and others) with decorations such as `(blocking)` and `(non-blocking)`. *Takeaway:* this is a lightweight, widely used schema that makes "does this gate?" explicit per comment. It maps directly onto structured gate output.

**SmartBear/Cisco study (Cohen, J., 2006, *Best Kept Secrets of Peer Code Review*).** [P/E, vendor] Review effectiveness falls beyond about 200–400 LOC per review and about 60–90 minutes per session. *Takeaway:* time-boxing and size-boxing reviews is standard advice. The evidence is vendor-collected, so treat it as weak.

**Approval with comments, follow-up bugs and backlogs.** This is common practice in GitHub, Gerrit and Phabricator workflows ("Approve" vs "Request changes"; Gerrit's +1/+2 split). The evidence is practitioner convention, not controlled study.

---

## Synthesis: candidate mechanisms for tarlatan

The literature agrees on four points. (a) Exit should be based on an *estimate of what remains that matters* compared with a threshold, not on "found zero" (Gilb & Graham; Dalal & Mallows; Okumoto & Goel; Google). (b) Re-inspection should be a *decision* driven by remaining majors and cost (Fagan; Biffl et al.; Petersson et al.), and restarting from scratch after a fix is not automatically conservative (Littlewood & Wright). (c) Fixes inject defects at 7–25% rates, concentrated in the lines just changed (Jones; Yin et al.; Park et al.), so a zero-findings exit has a floor it cannot reach. (d) LLM reviewers are noisy and biased verifiers, and grounded evidence matters more than more rounds (Huang; Olausson; CRITIC; Lin et al.; BitsAI-CR).

Ordered roughly by evidence strength and value per unit of cost:

### M1. Severity-gated exit
A gate passes when it reports no *blocking* findings. Findings tagged minor or nit are recorded and carried over without triggering a correction. Severity must be defined as concrete criteria (for example, wrong behavior on a reachable input, data loss, broken contract, failing check), not left to the reviewer's judgment.
- **Sources:** Gilb & Graham (only majors gate exit); Adams 1984 (consequence is highly skewed); Mäntylä & Lassenius and Beller et al. (about 75% of review output is evolvability); Google's standard and "Nit:"; Conventional Comments.
- **Evidence:** strong as practice. Empirical support for the skew of severity (Adams) and for the evolvability share. No controlled study of the exit rule itself.
- **Expected effect:** removes most late-round churn, since late gates mostly find small issues.
- **Cost:** low. One field in the finding schema and one rule. **Risk:** reviewers or correctors shading severity. Mitigate with M2, which makes "blocking" require evidence.

### M2. Proof-carrying findings
A blocking finding must carry a concrete witness: a failing test, a reproducing input and command, a type or check error, or a specific contract clause violated with the line quoted. Findings without a witness are downgraded to non-blocking. Where possible, the corrector must turn the witness into a committed test before fixing.
- **Sources:** CRITIC and Reflexion (tool-grounded feedback works); Huang et al. and Kamoi et al. (ungrounded self-critique does not); Gu et al. (re-run the original failing input and neighbors to detect bad fixes); Lin et al. 2026 (the majority of agentic comments are rejected, many as false positives); Sun et al. 2025 (concrete, code-anchored comments get acted on).
- **Evidence:** moderate. Consistent across the LLM self-correction literature. The specific "witness required to block" rule is not directly studied.
- **Expected effect:** cuts false-positive corrections, which also reduces the bad-fix injections they cause. The committed test guards against regression in later rounds. It also addresses problem (3): an empty gate is no longer cheaper than a gate that does the work, because blocking findings need work and so do the verifiers (M5).
- **Cost:** moderate. Reviewers spend more tokens. Some real defects (design flaws, races) are hard to witness. Allow a "witness: argument" category that a second reviewer must confirm (see M6).

### M3. Re-gate scoped to the correction diff, plus regression
After a correction, the next gate reviews the correction diff and its immediate dependents (callers, contracts touched), and the full check suite runs on the whole tree. A full-tree gate runs only when the correction exceeds a size threshold (changed lines or files touched) or crosses module boundaries.
- **Sources:** Fagan (re-inspect when rework is large; otherwise the moderator verifies the fixes); Park et al. 2012 (72–91% of follow-up fixes touch the same lines); Yin et al. 2011 (fixes made without context are more often wrong); Kemerer & Paulk (attention per unit of material drives yield); Littlewood & Wright (a full restart after a fix is not automatically the conservative choice).
- **Evidence:** moderate to strong for "defects cluster in the fix"; practitioner-level for the scoping rule.
- **Expected effect:** aims review where new defects are most likely and stops the whole-tree resampling that finds unrelated small issues on each pass.
- **Cost:** low to moderate. Needs a size threshold (pinned and owner-approved, in line with gate-integrity practice) and a dependency-expansion rule. **Blind spot:** the scoped gate cannot see interactions far from the diff. The full check suite covers some of that. A Good-Turing or overlap estimate (M5) on the *original* full gate tells you whether the first whole-tree review was itself saturated.

### M4. Round budget with carry-over to a backlog
Cap correction rounds (for example two corrections after the first gate). When the cap is reached with open blocking findings, the session ends with an explicit "not passed" status and the findings go to a tracked backlog. Non-blocking findings from every round go to the backlog by default.
- **Sources:** Self-Refine and Reflexion (fixed iteration caps; gains concentrated early); Porter et al. 1997 (extra rounds cost time and return little); Okumoto & Goel and Dalal & Mallows (stop when marginal cost exceeds expected value); Google (follow-up cleanups instead of blocking); Cohen 2006 (time-boxing).
- **Evidence:** strong that returns diminish. The cap value itself has no empirical basis and has to be tuned on tarlatan's own data.
- **Expected effect:** guarantees termination and makes residual work visible instead of silently looping.
- **Cost:** low. The real cost is the backlog discipline. Carried-over items must actually be tracked.

### M5. Treat review as sampling, and estimate what remains
Run k independent gate samples (k = 2: one Claude, one Codex, both against the same tree snapshot), deduplicate findings by location and cause, and compute (a) the overlap, (b) a Chao/Mt two-inspector estimate of total blocking defects, and (c) for k ≥ 3, the Good-Turing discovery probability f1/n. Use these as *signals*, not as a pass condition: low overlap or many singletons means "not saturated, do not stop on an empty sample." Optionally calibrate each reviewer's detection rate by seeding mutants (Mills).
- **Sources:** Eick et al. 1992; Briand et al. 2000; El Emam & Laitenberger 2001 (two-inspector case, use an Mt-type estimator); Petersson et al. 2004 (estimates as decision points); Böhme 2018 (Good-Turing residual risk); Mills 1972 (seeding); Wang et al. 2023 (independent samples beat one); Smit et al. 2024 (parallel samples rival debate).
- **Evidence:** strong *that the estimators are biased low with few inspectors*; no validation on LLM reviewers. Correlated LLM reviewers bias it further toward undercounting.
- **Expected effect:** directly addresses problem (2), the lucky clean pass, and gives an exit criterion that a reviewer cannot satisfy by not looking.
- **Cost:** high relative to the others: k gate runs per round, plus a dedup step that is itself an LLM judgment and therefore error-prone. Seeding needs a mutant generator and a way to keep planted defects out of the real tree.

### M6. Confirmation before a finding blocks
A blocking finding from one reviewer is checked by the other family (or a filter pass) before it triggers a correction. Two-of-two agreement, or a witness that passes mechanically (M2), makes it blocking.
- **Sources:** BitsAI-CR (a second-stage LLM filter raised precision to about 75%); Zheng et al., Wang et al. and Panickssery et al. (judge biases; cross-checking reduces them); Stechly et al. (LLM verifier false positives).
- **Evidence:** moderate. One industrial system plus consistent judge-bias findings.
- **Expected effect:** fewer false-positive corrections, and so fewer fixes that inject defects.
- **Cost:** one extra, cheap call per blocking finding. **Risk:** both families sharing a blind spot or a false belief. That is why mechanical witnesses still outrank agreement.

### M7. Cause-class sweeps and a fix-on-fix metric
Tag each finding with an ODC-style cause class. When a class recurs (for example two findings of the same class in a session), run a targeted sweep for that class across the tree, instead of letting later gates find the instances one at a time. Track the share of gate findings that land in lines the previous correction wrote, a measured fix-on-fix rate, as a health metric and a trigger for M3's scoping and M4's budget.
- **Sources:** Chillarege et al. 1992 (ODC); BitsAI-CR (retire low-value rule classes by their outcome data); Christenson & Huang 1996 (fix-on-fix as an estimator of fault content); Park et al. 2012.
- **Evidence:** ODC is established practice with industrial case studies. Class sweeps as a stopping aid are practitioner reasoning. Fix-on-fix estimation exists, but I could not read the model.
- **Expected effect:** turns a series of late single findings into one bounded sweep, and makes churn visible as a number.
- **Cost:** moderate. A taxonomy has to be maintained and applied consistently by LLM reviewers, which is itself noisy.

### M8 (research-grade). Sequential or stability-based stopping
Formalize "one more gate?" as SPRT (Wald; Musa's demonstration chart) over independent gate samples of a *frozen* tree, with α and β fixed by the owner. Or adopt Hu et al.'s stability test over the distribution of verdicts. Littlewood & Wright's Bayesian rules show how to carry evidence across a fix instead of resetting it.
- **Evidence:** strong mathematics; no application to LLM code review found. The frozen-tree assumption fails whenever a correction lands, so this fits a *final* acceptance stage after corrections stop, not the correction loop itself.
- **Cost:** high design cost. Probably worth it only once M1–M4 have produced data showing the residual false-accept rate matters.

### Suggested combination
M1 + M2 + M3 + M4 are cheap, mutually reinforcing, and supported by the strongest evidence. Together they make the exit rule "no *evidenced* *blocking* finding in a gate scoped to the last correction, within a round budget, with everything else carried to the backlog." M6 is a cheap add-on. M5 and M7 add measurement, worth collecting from the start so the thresholds in M1, M3 and M4 can be tuned on tarlatan's own data instead of borrowed numbers. M8 is a later research item.

### Where the literature is thin (summary)
- No study of stopping rules for iterative LLM review of a *changing* codebase.
- No measured bad-fix rate for LLM corrections in response to LLM review findings.
- No validation of capture-recapture, Good-Turing or seeding for LLM reviewers, and no measurement of how correlated Claude and Codex review findings are.
- No controlled study isolating "test required per fix" as a cause of lower bad-fix rates.
- Specific inspection thresholds (Gilb's remaining-majors-per-page figure, Fagan's 5% re-inspection trigger) and Jones's 7% bad-fix figure were **not verified against the primary text** in this session.
