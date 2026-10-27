# Accumulated skills and plugins

Copied from the local Codex installation on 27 October 2026.

## Contents

- `accumulated/codex-skills/` — 82 Codex skill files
- `accumulated/agent-skills/` — 147 agent skill files
- `accumulated/plugins/` — 335 plugin skill files and 4,354 total plugin files

The trees are kept separate so duplicate skill names from different sources are preserved. The plugin directory includes the installed plugin bundles, metadata, runtime files, and cached assets—not only their `SKILL.md` files.

## Rebuild / refresh

```sh
rsync -a /Users/zain/.codex/skills/ accumulated/codex-skills/
rsync -a /Users/zain/.agents/skills/ accumulated/agent-skills/
rsync -a /Users/zain/.codex/plugins/ accumulated/plugins/
```
