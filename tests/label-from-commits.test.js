const test = require("node:test");
const assert = require("node:assert/strict");

const { extractScript, repoPath, runGitHubScript } = require("./action-script");

const actionPath = repoPath("actions", "label-from-commits", "action.yml");
const script = extractScript(actionPath, "Label from commit emojis");

test("label-from-commits rejects invalid PR numbers", async () => {
  const failures = [];

  await runGitHubScript(script, {
    core: { setFailed: (message) => failures.push(message) },
    github: {},
    context: { repo: { owner: "octo", repo: "demo" } },
    env: { PR_NUMBER: "not-a-number" },
  });

  assert.deepEqual(failures, ["Invalid PR number."]);
});

test("label-from-commits adds matching labels once", async () => {
  const paginateCalls = [];
  const addedLabels = [];
  const github = {
    rest: {
      issues: {
        listLabelsForRepo: Symbol("listLabelsForRepo"),
        addLabels: async (payload) => addedLabels.push(payload),
      },
      pulls: {
        listCommits: Symbol("listCommits"),
      },
    },
    paginate: async (endpoint, params) => {
      paginateCalls.push({ endpoint, params });
      if (endpoint === github.rest.issues.listLabelsForRepo) {
        return [
          { name: "✨ Add feature" },
          { name: "📝 Add docs" },
          { name: "plain-label" },
        ];
      }
      if (endpoint === github.rest.pulls.listCommits) {
        return [
          { commit: { message: "✨ add endpoint" } },
          { commit: { message: "📝 document endpoint" } },
          { commit: { message: "✨ follow-up tweak" } },
          { commit: { message: "refactor without emoji" } },
        ];
      }
      throw new Error("unexpected paginate call");
    },
  };

  await runGitHubScript(script, {
    core: { setFailed: (message) => assert.fail(`unexpected failure: ${message}`) },
    github,
    context: { repo: { owner: "octo", repo: "demo" } },
    env: { PR_NUMBER: "42" },
  });

  assert.equal(paginateCalls.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(addedLabels)), [
    {
      owner: "octo",
      repo: "demo",
      issue_number: 42,
      labels: ["✨ Add feature", "📝 Add docs"],
    },
  ]);
});

test("label-from-commits skips addLabels when nothing matches", async () => {
  let addLabelsCalled = false;
  const github = {
    rest: {
      issues: {
        listLabelsForRepo: Symbol("listLabelsForRepo"),
        addLabels: async () => {
          addLabelsCalled = true;
        },
      },
      pulls: {
        listCommits: Symbol("listCommits"),
      },
    },
    paginate: async (endpoint) => {
      if (endpoint === github.rest.issues.listLabelsForRepo) {
        return [{ name: "✨ Add feature" }];
      }
      return [{ commit: { message: "no emoji prefix here" } }];
    },
  };

  await runGitHubScript(script, {
    core: { setFailed: (message) => assert.fail(`unexpected failure: ${message}`) },
    github,
    context: { repo: { owner: "octo", repo: "demo" } },
    env: { PR_NUMBER: "42" },
  });

  assert.equal(addLabelsCalled, false);
});
