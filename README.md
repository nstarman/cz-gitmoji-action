# cz-gitmoji-action

GitHub Actions and shared configuration for repositories using [gitmoji](https://gitmoji.dev) commit conventions. Centralises label definitions, release changelog categories, and PR labeling workflows so individual repositories don't have to maintain them.

## What's in this repo

| Path | Purpose |
|------|---------|
| [`.github/labels.yml`](.github/labels.yml) | Canonical gitmoji label definitions (name, color, description) |
| [`.github/release.yml`](.github/release.yml) | Canonical GitHub release changelog categories |
| [`actions/sync-labels/`](actions/sync-labels/) | Composite action: sync gitmoji labels into your repo |
| [`actions/collect-pr-label-data/`](actions/collect-pr-label-data/) | Composite action: capture PR metadata as an artifact (untrusted context) |
| [`actions/label-pr/`](actions/label-pr/) | Composite action: apply path-based and commit-emoji labels to a PR (trusted context) |
| [`actions/label-from-commits/`](actions/label-from-commits/) | Composite action: label a PR from commit emoji prefixes only |
| [`skills/gitmoji-commit/`](skills/gitmoji-commit/) | AI agent skill: write gitmoji commit messages via Claude Code |

---

## Quick start

Most repositories need three things: synced labels, automatic PR labeling from file paths, and automatic PR labeling from commit emojis. The sections below cover each.

---

## 1. Sync labels

Add a workflow that keeps your repository's labels in sync with the canonical gitmoji set defined here.

**`.github/workflows/sync-labels.yml`**

```yaml
name: Sync labels

on:
  workflow_dispatch:
  schedule:
    - cron: "0 0 1 * *"  # re-sync monthly

permissions:
  issues: write
  contents: read

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: nstarman/cz-gitmoji-action/actions/sync-labels@main
```

### Adding repo-specific labels

If your repository has labels beyond the gitmoji set (e.g. package names in a monorepo), put them in a separate file and pass it via `extra-labels-file`. They are appended to the gitmoji labels before syncing.

**`.github/extra-labels.yml`**

```yaml
- name: "🧩 my-package"
  color: "0366d6"
  description: "Issues/PRs affecting my-package"
```

**`.github/workflows/sync-labels.yml`**

```yaml
    steps:
      - uses: actions/checkout@v4
      - uses: nstarman/cz-gitmoji-action/actions/sync-labels@main
        with:
          extra-labels-file: .github/extra-labels.yml
          delete-other-labels: true
```

> **Note:** `delete-other-labels: true` removes any labels not in the synced set. Default is `false`.

### Inputs

| Input | Default | Description |
|-------|---------|-------------|
| `token` | `github.token` | Token with `issues: write` |
| `extra-labels-file` | `""` | Path to repo-specific labels YAML to append |
| `delete-other-labels` | `"false"` | Remove labels absent from the synced set |
| `ref` | `"main"` | Ref of this repo to fetch `labels.yml` from |

---

## 2. Release changelog

Copy [`.github/release.yml`](.github/release.yml) into your repository. GitHub reads this file directly from your repo, so it cannot be referenced remotely — but you only need to copy it once and update it when this repo's version changes.

```sh
curl -fsSL \
  https://raw.githubusercontent.com/nstarman/cz-gitmoji-action/main/.github/release.yml \
  -o .github/release.yml
```

Or re-fetch it with a scheduled workflow if you want to stay up to date automatically.

---

## 3. Auto-label PRs

PR labeling uses a two-workflow pattern that keeps write permissions out of the untrusted `pull_request` context:

1. **Collect** — runs on `pull_request`, captures PR number and SHA into an artifact (no write permissions needed).
2. **Label** — runs on `workflow_run` after Collect succeeds, downloads the artifact, validates it, and applies labels (write permissions here are safe because the code comes from the default branch, not the PR).

### Workflow files

**`.github/workflows/collect-pr-label-data.yml`**

```yaml
name: Collect PR labels

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: read

jobs:
  collect:
    runs-on: ubuntu-latest
    steps:
      - uses: nstarman/cz-gitmoji-action/actions/collect-pr-label-data@main
```

**`.github/workflows/labeler.yml`**

```yaml
name: Auto-label PRs

on:
  workflow_run:
    workflows: ["Collect PR labels"]
    types: [completed]

permissions:
  actions: read
  contents: read
  pull-requests: write
  issues: write

jobs:
  label:
    if: |
      github.event.workflow_run.conclusion == 'success' &&
      github.event.workflow_run.event == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.repository.default_branch }}
          persist-credentials: false
      - uses: nstarman/cz-gitmoji-action/actions/label-pr@main
```

The `label-pr` action applies two kinds of labels:

- **Path-based labels** via [`actions/labeler`](https://github.com/actions/labeler), using your repo's own `.github/labeler.yml` (checked out in the step above).
- **Commit-emoji labels** by reading each commit message and matching its leading emoji against your repo's labels.

### Repo-specific path rules

Each repository keeps its own `.github/labeler.yml` for file-path → label mappings. The gitmoji labels it refers to must exist in your repo (i.e. synced via `sync-labels`).

**`.github/labeler.yml`** (example)

```yaml
"🙈 Add / update .gitignore":
  - changed-files:
      - any-glob-to-any-file: "**/.gitignore"

"👷 Add / update CI build system":
  - changed-files:
      - any-glob-to-any-file: ".github/workflows/**"

"🔧 Add / update configuration":
  - changed-files:
      - any-glob-to-any-file:
          - "pyproject.toml"
          - "conftest.py"

"📝 Add / update documentation":
  - changed-files:
      - any-glob-to-any-file:
          - "README.md"
          - "docs/**"

"✅ Add / update / pass tests":
  - changed-files:
      - any-glob-to-any-file: "tests/**"
```

### `label-pr` inputs

| Input | Default | Description |
|-------|---------|-------------|
| `github-token` | `github.token` | Token with `pull-requests: write` and `issues: write` |
| `labeler-config-path` | `".github/labeler.yml"` | Path to the path-based labeler config |

---

## 4. Label from commit emojis only

If you don't need path-based labeling and just want commit-emoji labels, use the `label-from-commits` action directly in any workflow that already has a PR number available.

```yaml
- uses: nstarman/cz-gitmoji-action/actions/label-from-commits@main
  with:
    pr-number: ${{ steps.pr.outputs.pr_number }}
```

### Inputs

| Input | Default | Description |
|-------|---------|-------------|
| `github-token` | `github.token` | Token with `pull-requests: write` and `issues: write` |
| `pr-number` | — | **Required.** The pull request number to label |

---

## Pinning to a release

Replace `@main` with a tag or commit SHA to pin to a specific version:

```yaml
uses: nstarman/cz-gitmoji-action/actions/sync-labels@v1
```

---

## How it works

### Security model for PR labeling

GitHub Actions restricts `GITHUB_TOKEN` write permissions in workflows triggered by `pull_request` from forks, to prevent privilege escalation. The two-workflow pattern works around this safely:

- The `pull_request` workflow (Collect) runs with **read-only** permissions and only writes an artifact containing the PR number and head SHA.
- The `workflow_run` workflow (Label) runs in the context of the **default branch** (not the PR branch), so write permissions are safe. It validates the artifact before using its contents.

This is the same pattern recommended by GitHub in their [security hardening guide](https://securitylab.github.com/research/github-actions-preventing-pwn-requests/).

### Commit emoji detection

The `label-from-commits` action fetches all commits on the PR and checks whether each message starts with an emoji that matches a label name in the repository. The label name is expected to begin with the emoji (which is how all labels in `.github/labels.yml` are structured). Only labels already present in the repository are matched — no labels are created automatically.

---

## 5. AI agent skill: gitmoji commit messages

[`skills/gitmoji-commit/`](skills/gitmoji-commit/) is a Claude Code skill that helps an AI agent write commit messages in the `cz_gitmoji` format. It includes a full type reference table and a script to keep that table in sync with the installed version of `cz-conventional-gitmoji`.

### Installing the skill

Copy the skill directory into your repository:

```sh
mkdir -p .github/skills
curl -fsSL https://github.com/nstarman/cz-gitmoji-action/archive/refs/heads/main.tar.gz \
  | tar -xz --strip-components=2 \
      cz-gitmoji-action-main/skills/gitmoji-commit \
      -C .github/skills/
```

Or via `gh`:

```sh
gh repo clone nstarman/cz-gitmoji-action /tmp/cz-gitmoji-action
cp -r /tmp/cz-gitmoji-action/skills/gitmoji-commit .github/skills/
```

The skill will live at `.github/skills/gitmoji-commit/` in your repository, which is where Claude Code discovers it.

### Using the skill

With the skill installed, tell Claude Code to commit your staged changes:

> "commit staged changes"  
> "ready to commit"  
> "make a commit"

Claude Code will load the skill, inspect `git diff --staged`, choose the right gitmoji type and scope, and run `git commit` for you.

### Keeping the type reference up to date

The file `references/types.md` is a lookup table generated from the `cz-conventional-gitmoji` package. Regenerate it whenever the package version changes in your repo:

```sh
# Check whether the reference is stale
uv run --group dev python .github/skills/gitmoji-commit/scripts/update_types_reference.py --check

# Regenerate if stale
uv run --group dev python .github/skills/gitmoji-commit/scripts/update_types_reference.py --write
```

The script reads `pyproject.toml` and `uv.lock` from the repository root (found via `git rev-parse --show-toplevel`) and writes the updated table to `references/types.md` next to the script.
