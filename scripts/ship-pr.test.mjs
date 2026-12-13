import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, parseOptions, shipPr } from "./ship-pr.mjs";

const sha = "a".repeat(40);
const baseSha = "b".repeat(40);
const mergeSha = "c".repeat(40);
const options = {
  title: "Ship 'literal' $(text)",
  bodyFile: "/tmp/body.md",
  reviewFile: "/tmp/review.json",
};

function harness({ existing = true } = {}) {
  const calls = [];
  const statuses = [];
  const logs = [];
  const state = {
    sha,
    baseSha,
    remoteBase: baseSha,
    branch: "codex/delete-account",
    dirty: false,
    review: {
      sha,
      baseSha,
      reviewer: "independent-agent",
      verdict: "pass",
      blockers: [],
      summary: "Reviewed account deletion safeguards.",
    },
    pr: {
      number: 12,
      url: "https://github.com/owner/repo/pull/12",
      state: "OPEN",
      headRefOid: sha,
      headRefName: "codex/delete-account",
      baseRefName: BASE,
      baseRefOid: baseSha,
      isCrossRepository: false,
      isDraft: false,
      reviewDecision: "",
      mergeStateStatus: "CLEAN",
      latestReviews: [],
    },
    merged: {
      state: "MERGED",
      mergeCommit: { oid: mergeSha },
      headRefOid: sha,
      baseRefName: BASE,
      url: "https://github.com/owner/repo/pull/12",
    },
  };
  const exec = (program, args, config) => {
    calls.push([program, args, config]);
    if (program === "git") {
      if (args[0] === "status") return state.dirty ? " M changed.mjs" : "";
      if (args[0] === "rev-parse")
        return args[1] === "HEAD" ? state.sha : state.baseSha;
      if (args[0] === "branch") return state.branch;
      if (args[0] === "ls-remote")
        return `${args.at(-1) === `refs/heads/${BASE}` ? state.remoteBase : sha}\t${args.at(-1)}`;
      if (args[0] === "push") return "";
    }
    if (program === "gh") {
      if (args[0] === "repo")
        return JSON.stringify({ nameWithOwner: "owner/repo" });
      if (args[0] === "api") {
        statuses.push({ path: args[1], ...JSON.parse(config.input) });
        return "";
      }
      if (args[1] === "list") return JSON.stringify(existing ? [state.pr] : []);
      if (args[1] === "create" || args[1] === "merge") return "";
      if (args[1] === "view")
        return JSON.stringify(
          args.at(-1).includes("mergeCommit") ? state.merged : state.pr,
        );
    }
    throw new Error(`Unexpected command: ${program} ${args.join(" ")}`);
  };
  const deps = {
    exec,
    verify: ({ exec: supplied }) => {
      assert.equal(supplied, exec);
      calls.push(["verify"]);
    },
    read: (path) =>
      path === options.bodyFile ? "PR body" : JSON.stringify(state.review),
    log: (line) => logs.push(line),
  };
  return {
    state,
    calls,
    statuses,
    logs,
    deps,
    run: () => shipPr(options, deps),
  };
}

const merges = (h) =>
  h.calls.filter(([program, args]) => program === "gh" && args[1] === "merge");

test("CLI requires exactly the three supported options and preserves literal arguments", () => {
  assert.deepEqual(
    parseOptions([
      "--title",
      options.title,
      "--body-file",
      options.bodyFile,
      "--review-file",
      options.reviewFile,
    ]),
    options,
  );
  for (const args of [
    [],
    ["--title"],
    ["--admin", "true"],
    ["--title", " "],
    [
      "--title",
      "one",
      "--title",
      "two",
      "--body-file",
      "/tmp/b",
      "--review-file",
      "/tmp/r",
    ],
  ])
    assert.throws(() => parseOptions(args));
});

test("invalid, stale or blocked local reviews fail before pushing or contacting GitHub", () => {
  for (const review of [
    null,
    {},
    { sha: mergeSha },
    { baseSha: mergeSha },
    { verdict: "fail" },
    { blockers: ["missing coverage"] },
    { blockers: null },
    { reviewer: " " },
    { summary: "" },
  ]) {
    const h = harness();
    h.state.review = review === null ? null : { ...h.state.review, ...review };
    if (review && !Object.keys(review).length) h.state.review = {};
    assert.throws(h.run, /passing local agent review/);
    assert.equal(
      h.calls.some(([p, a]) => p === "gh" || a[0] === "push"),
      false,
    );
  }
  const h = harness();
  h.deps.read = () => "{malformed JSON";
  assert.throws(h.run, SyntaxError);
  assert.equal(merges(h).length, 0);
});

test("dirty, protected, detached or stale-base checkouts never ship", () => {
  for (const change of [
    { dirty: true },
    { branch: "" },
    { branch: "main" },
    { branch: "V1-WEBSITE" },
    { remoteBase: mergeSha },
  ]) {
    const h = harness();
    Object.assign(h.state, change);
    assert.throws(h.run);
    assert.equal(
      h.calls.some(([p, a]) => p === "gh" || a[0] === "push"),
      false,
    );
  }
});

test("failed verification never merges", () => {
  for (const failure of ["local Dagger failed", "GitHub checks failed"]) {
    const h = harness();
    h.deps.verify = () => {
      throw new Error(failure);
    };
    assert.throws(h.run, new RegExp(failure));
    assert.equal(merges(h).length, 0);
  }
});

test("code, review or PR base changes during checks never merge", () => {
  for (const mutate of [
    (s) => {
      s.dirty = true;
    },
    (s) => {
      s.sha = mergeSha;
    },
    (s) => {
      s.branch = "codex/other";
    },
    (s) => {
      s.remoteBase = mergeSha;
    },
    (s) => {
      s.baseSha = s.remoteBase = mergeSha;
    },
    (s) => {
      s.review.verdict = "fail";
    },
    (s) => {
      s.review.blockers.push("new blocker");
    },
    (s) => {
      s.review.reviewer = "replacement-agent";
    },
    (s) => {
      s.review.summary = "changed after publication";
    },
  ]) {
    const h = harness();
    h.deps.verify = () => mutate(h.state);
    assert.throws(h.run);
    assert.equal(merges(h).length, 0);
  }
});

test("empty or approved review decisions are accepted; missing or malformed decisions fail closed", () => {
  for (const reviewDecision of ["", "APPROVED", null, undefined, false, " "]) {
    const h = harness();
    h.state.pr.reviewDecision = reviewDecision;
    if (reviewDecision === "" || reviewDecision === "APPROVED") {
      h.run();
      assert.equal(merges(h).length, 1);
    } else {
      assert.throws(h.run, /PR is not mergeable/);
      assert.equal(merges(h).length, 0);
    }
  }
});

test("required reviews, requested changes, drafts and blocked PRs never merge", () => {
  for (const change of [
    { reviewDecision: "REVIEW_REQUIRED" },
    { reviewDecision: "CHANGES_REQUESTED" },
    { reviewDecision: "UNKNOWN" },
    { isDraft: true },
    { mergeStateStatus: "BLOCKED" },
    { mergeStateStatus: "UNKNOWN" },
    { mergeStateStatus: "UNSTABLE" },
    { state: "CLOSED" },
    { latestReviews: [{ state: "CHANGES_REQUESTED" }] },
    { baseRefOid: mergeSha },
    { baseRefName: "feature-course-branch" },
    { headRefOid: mergeSha },
    { isCrossRepository: true },
  ]) {
    const h = harness();
    h.deps.verify = () => Object.assign(h.state.pr, change);
    assert.throws(h.run);
    assert.equal(merges(h).length, 0);
  }
});

test("an existing PR against any other base is never retargeted or merged", () => {
  const h = harness();
  h.state.pr.baseRefName = "feature-course-branch";
  assert.throws(h.run, /targeting main only/);
  assert.equal(merges(h).length, 0);
  assert.equal(
    h.calls.some(([p, a]) => p === "gh" && ["edit", "create"].includes(a[1])),
    false,
  );
});

test("successful pipelines create or reuse a PR against main and merge only the checked head", () => {
  for (const existing of [false, true]) {
    const h = harness({ existing });
    const result = h.run();
    assert.equal(result.mergeCommit.oid, mergeSha);
    assert.deepEqual(merges(h)[0][1], [
      "pr",
      "merge",
      "12",
      "--merge",
      "--match-head-commit",
      sha,
    ]);
    const create = h.calls.find(([p, a]) => p === "gh" && a[1] === "create");
    assert.equal(Boolean(create), !existing);
    if (create)
      assert.deepEqual(create[1], [
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        "codex/delete-account",
        "--title",
        options.title,
        "--body-file",
        options.bodyFile,
      ]);
    assert.equal(h.statuses.length, 1);
    assert.equal(h.statuses[0].context, "review/local");
    assert.equal(h.statuses[0].state, "success");
    assert.equal(h.statuses[0].path, `repos/owner/repo/statuses/${sha}`);
    assert.ok(h.statuses[0].description.includes(h.state.review.reviewer));
    assert.ok(h.statuses[0].description.includes(h.state.review.summary));
    assert.ok(
      h.calls.findIndex(([p]) => p === "verify") <
        h.calls.findIndex(([p, a]) => p === "gh" && a[1] === "merge"),
    );
    assert.equal(
      h.calls.some(
        ([p, a]) =>
          p === "gh" &&
          (a.includes("--admin") ||
            a.includes("--approve") ||
            a[1] === "review"),
      ),
      false,
    );
    assert.match(h.logs[0], new RegExp(mergeSha));
  }
});

test("queued, unconfirmed or mismatched merges never report success", () => {
  for (const change of [
    { state: "OPEN" },
    { mergeCommit: null },
    { headRefOid: mergeSha },
    { baseRefName: "feature-course-branch" },
  ]) {
    const h = harness();
    Object.assign(h.state.merged, change);
    assert.throws(h.run, /Merge was not confirmed/);
    assert.equal(h.logs.length, 0);
  }
});
