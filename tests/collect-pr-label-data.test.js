const test = require("node:test");
const assert = require("node:assert/strict");

const { extractScript, repoPath, runGitHubScript } = require("./action-script");

const actionPath = repoPath("actions", "collect-pr-label-data", "action.yml");
const script = extractScript(actionPath, "Collect PR label input");

test("collect-pr-label-data fails outside pull_request events", async () => {
  const failures = [];

  await runGitHubScript(script, {
    core: { setFailed: (message) => failures.push(message) },
    github: {},
    context: { payload: {} },
    env: {},
  });

  assert.deepEqual(failures, ["This action only supports pull_request events."]);
});

test("collect-pr-label-data fails when PR head SHA is missing", async () => {
  const failures = [];

  await runGitHubScript(script, {
    core: { setFailed: (message) => failures.push(message) },
    github: {},
    context: { payload: { pull_request: { number: 7, head: { sha: "" } } } },
    env: {},
  });

  assert.deepEqual(failures, ["Missing PR head SHA."]);
});

test("collect-pr-label-data writes the expected payload", async () => {
  let writtenPath;
  let writtenData;
  let writtenOptions;

  await runGitHubScript(script, {
    core: { setFailed: (message) => assert.fail(`unexpected failure: ${message}`) },
    github: {},
    context: { payload: { pull_request: { number: 17, head: { sha: "abc123" } } } },
    env: {},
    requireMap: {
      fs: {
        writeFileSync: (filePath, data, options) => {
          writtenPath = filePath;
          writtenData = data;
          writtenOptions = options;
        },
      },
    },
  });

  assert.equal(writtenPath, "labeler-input.json");
  assert.deepEqual(JSON.parse(writtenData), {
    pr_number: 17,
    head_sha: "abc123",
    run_sha: "abc123",
  });
  assert.equal(writtenOptions.encoding, "utf8");
});
