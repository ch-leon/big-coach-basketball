# Independent review when only one provider is available

**21 December 2026 · Approved by Leon**

## Context and decision

Provider access can lapse. Prefer a different provider for review. If none is
available, a new session from the same provider can approve the current commit
only if it took no part in building it. Switching models within the builder's
conversation does not qualify. Follow [the delivery rules](../../../../AGENTS.md#development-process)
for evidence, rechecks and merging. CI, QA and release controls remain unchanged.

## Rationale and evidence

Leon requested a separate session as the minimum during the 21 December Orca
setup discussion and approved the fallback ahead of losing access to Claude.
Separating the reviewer from implementation preserves an independent check
when only one provider is available. The first Claude Cloud review of the
draft identified conflicting review and merge instructions.

## Merge responsibility

On 21 December Leon confirmed that the Grok PM bot would also lose access
at month end and requested removal of that dependency. Any authorised agent
or maintainer may merge after checking the current commit against the same
independent approval and CI/QA requirements. This replaces the named merger
in [PR #592](https://github.com/ch-leon/nrl-sim/pull/592). It grants no new
GitHub permissions and does not schedule an automatic merge.

## Superseded guidance

This replaces the mandatory different-tool rule in the previous AGENTS.md
and related delivery checklists. Historical review records retain their original
meaning. Existing approvals do not transfer to new commits.
