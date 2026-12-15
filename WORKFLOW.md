# Workflow: merge queue

Mergify runs the merge queue (.mergify.yml). The lead never merges by hand.

## Who can enter the queue

A PR enters the queue when all of these hold:

- its base is main;
- its head branch is el/*, or it is a Dependabot PR (author = dependabot[bot]);
- it carries the el-approved label;
- it is not a draft and has no conflict.

## The gate comes first

The lead adds el-approved only after the merge gate passes at the current head SHA: required CI checks green on the PR head with real test counts, plus the other gate checks that apply to the change. This is the same for Dependabot PRs. Dependabot PRs queue once they carry el-approved, which the lead adds after the gate. Green CI alone is not enough.

Every push removes el-approved again (.github/workflows/unapprove-on-push.yml), so a Dependabot rebase or a new commit needs a fresh gate and a fresh label.

## What the queue does

Mergify builds a batch of up to 4 queued PRs on top of current main in a draft PR. CI (build, review-static) re-tests that exact result, and only then does the Mergify app squash-merge each PR.
