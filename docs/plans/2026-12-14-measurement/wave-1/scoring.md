# Wave 1 scoring rules

The assigned first attempt of each draw is scored under correction 5
with `first_attempt(role, committed, required, regression)` in
`scripts/enroll.py`. It succeeds when the attempt is committed and
every required and regression check passes. The required checks are
the task's acceptance checks for an implementation, and for a
correction the packet's witnesses that failed on the incoming tree. It
fails when the attempt is not committed or any of those checks fails,
and it is unresolved when a record is missing.

Amendment 1 item 8 applies: the attempt scores zero after a documented
cancellation, after an override that displaces it, or when the assigned
client did not attempt it by the evidence deadline (2027-01-24
23:59:00 America/New_York). Without scoring evidence and with none of
those conditions, it is unresolved. Fallback outcomes are reported
separately.
