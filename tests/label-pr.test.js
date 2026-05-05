const test = require("node:test");
const assert = require("node:assert/strict");

const { extractScript, repoPath, runGitHubScript } = require("./action-script");

const actionPath = repoPath("actions", "label-pr", "action.yml");
const discoverScript = extractScript(actionPath, "Discover PR label input artifact");
const validateScript = extractScript(actionPath, "Validate artifact and extract PR number");

test("label-pr artifact discovery requires exactly one matching artifact", async () => {
  const failures = [];
  const outputs = [];
  const github = {
    rest: {
      actions: {
        listWorkflowRunArtifacts: Symbol("listWorkflowRunArtifacts"),
      },
    },
    paginate: async () => [{ name: "artifact-a" }, { name: "artifact-b" }],
  };

  await runGitHubScript(discoverScript, {
    core: {
      setFailed: (message) => failures.push(message),
      setOutput: (name, value) => outputs.push([name, value]),
    },
    github,
    context: {
      repo: { owner: "octo", repo: "demo" },
      payload: { workflow_run: { id: 99 } },
    },
    env: {},
  });

  assert.equal(outputs.length, 0);
  assert.match(failures[0], /Expected exactly 1 PR label input artifact/);
});

test("label-pr artifact discovery outputs the single matching artifact", async () => {
  const outputs = [];
  const github = {
    rest: {
      actions: {
        listWorkflowRunArtifacts: Symbol("listWorkflowRunArtifacts"),
      },
    },
    paginate: async () => [
      { name: "coverage" },
      { name: "pr-labeler-input-17" },
    ],
  };

  await runGitHubScript(discoverScript, {
    core: {
      setFailed: (message) => assert.fail(`unexpected failure: ${message}`),
      setOutput: (name, value) => outputs.push([name, value]),
    },
    github,
    context: {
      repo: { owner: "octo", repo: "demo" },
      payload: { workflow_run: { id: 99 } },
    },
    env: {},
  });

  assert.deepEqual(outputs, [["artifact_name", "pr-labeler-input-17"]]);
});

test("label-pr validation rejects mismatched workflow run SHAs", async () => {
  const failures = [];

  await runGitHubScript(validateScript, {
    core: {
      setFailed: (message) => failures.push(message),
      setOutput: () => assert.fail("setOutput should not be called"),
      warning: () => assert.fail("warning should not be called"),
    },
    github: {},
    context: {
      repo: { owner: "octo", repo: "demo" },
      payload: {
        workflow_run: {
          head_sha: "def456",
          pull_requests: [{ number: 7, head: { sha: "abc123" } }],
        },
      },
    },
    env: {},
    requireMap: {
      fs: {
        existsSync: () => true,
        readFileSync: () =>
          JSON.stringify({ pr_number: 7, head_sha: "abc123", run_sha: "abc123" }),
      },
    },
  });

  assert.deepEqual(failures, ["Artifact run SHA does not match workflow_run head SHA."]);
});

test("label-pr validation falls back to direct PR lookup when workflow_run.pull_requests is empty", async () => {
  const outputs = [];
  const warnings = [];
  let requestedPull;
  const github = {
    rest: {
      pulls: {
        get: async (payload) => {
          requestedPull = payload;
          return { data: { head: { sha: "abc123" } } };
        },
      },
    },
  };

  await runGitHubScript(validateScript, {
    core: {
      setFailed: (message) => assert.fail(`unexpected failure: ${message}`),
      setOutput: (name, value) => outputs.push([name, value]),
      warning: (message) => warnings.push(message),
    },
    github,
    context: {
      repo: { owner: "octo", repo: "demo" },
      payload: {
        workflow_run: {
          head_sha: "abc123",
          pull_requests: [],
        },
      },
    },
    env: {},
    requireMap: {
      fs: {
        existsSync: () => true,
        readFileSync: () =>
          JSON.stringify({ pr_number: 7, head_sha: "abc123", run_sha: "abc123" }),
      },
    },
  });

  assert.deepEqual(JSON.parse(JSON.stringify(requestedPull)), {
    owner: "octo",
    repo: "demo",
    pull_number: 7,
  });
  assert.deepEqual(outputs, [["pr_number", "7"]]);
  assert.deepEqual(warnings, [
    "workflow_run.pull_requests did not include the PR; validated via direct PR lookup.",
  ]);
});
