# RealmWorkbench Dynamic Skill Engine

This directory houses modular Gno.land skill packs loaded dynamically by `studio/src/lib/agent/skillEngine.ts`.

## Adding a Drop-In Local Skill

Create any new `.md` file in this directory with YAML-style top frontmatter:

```markdown
---
id: my-custom-skill
title: My Custom Gno Skill
version: 1.0.0
layer: auto
priority: 80
chains: onyx-1, gno-0.9
summary: One-line summary shown in the Dynamic Skill Catalog Index.
triggers: keyword1, keyword2, keyword3
---
# Skill Instructions...
```

- `layer: always` — Always injected into the base system prompt (`core-guardrails`, `product-architect`).
- `layer: auto` — Automatically selected and injected when the user prompt or workspace state matches `triggers`.
- `layer: on-demand` — Listed in the compact Skill Catalog Index and loaded via `load_gno_skill(topic)` when needed.
- `chains` — Comma-separated chain IDs or Gno versions (`all` applies everywhere; specific values allow filtering skills per chain upgrade).

## Hot-Reloading via Remote Skill Registry (`SKILL_REGISTRY_URL`)

To push new Gno language rules or chain upgrade patches without redeploying the Studio app, set `SKILL_REGISTRY_URL` to an HTTPS JSON manifest URL:

```json
{
  "version": "2026.12",
  "skills": [
    {
      "id": "core-guardrails",
      "title": "Core Gno.land Guardrails",
      "version": "2.1.0",
      "layer": "always",
      "priority": 100,
      "chains": ["onyx-1", "mainnet-1"],
      "summary": "Updated chain guardrails hot-reloaded without redeploy.",
      "triggers": ["gno", "realm"],
      "content": "--- full markdown body ---"
    }
  ]
}
```

Remote entries override local skills sharing the same `id`, or add brand-new skill IDs automatically within `SKILL_CACHE_TTL_MS` (default `600000` ms / 10 minutes).
