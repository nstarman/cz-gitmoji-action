const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function extractScript(actionPath, stepName) {
  const source = fs.readFileSync(actionPath, "utf8").split("\n");
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] !== `    - name: ${stepName}`) continue;

    for (let j = i + 1; j < source.length; j += 1) {
      const line = source[j];
      if (j > i + 1 && line.startsWith("    - name: ")) break;
      if (line === "        script: |") {
        const scriptLines = [];
        for (let k = j + 1; k < source.length; k += 1) {
          const scriptLine = source[k];
          if (scriptLine.startsWith("          ")) {
            scriptLines.push(scriptLine.slice(10));
            continue;
          }
          if (scriptLine === "") {
            scriptLines.push("");
            continue;
          }
          return scriptLines.join("\n");
        }
        return scriptLines.join("\n");
      }
    }
  }

  throw new Error(`Script not found for step "${stepName}" in ${actionPath}`);
}

async function runGitHubScript(script, { core, github, context, env, requireMap }) {
  const previousEnv = { ...process.env };
  Object.assign(process.env, env);

  const sandbox = {
    core,
    github,
    context,
    process,
    console,
    Buffer,
    setTimeout,
    clearTimeout,
    require: (specifier) => {
      if (requireMap && specifier in requireMap) return requireMap[specifier];
      return require(specifier);
    },
  };

  try {
    return await vm.runInNewContext(`(async () => {\n${script}\n})()`, sandbox);
  } finally {
    process.env = previousEnv;
  }
}

module.exports = {
  extractScript,
  runGitHubScript,
  repoPath: (...parts) => path.join(__dirname, "..", ...parts),
};
