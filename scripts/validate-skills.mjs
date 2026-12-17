import fs from "node:fs";
import path from "node:path";

const SKILLS_DIR = path.resolve(process.cwd(), "studio", "skills");
const REQUIRED_IDS = ["core-guardrails", "product-architect"];
const VALID_LAYERS = new Set(["always", "auto", "on-demand"]);
const VALID_AXES = new Set(["domain", "primitive", "security", "lifecycle", "reference"]);

function splitCsv(raw) {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;

  const meta = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key) meta[key] = val;
  }
  return { meta, body: match[2].trim() };
}

function main() {
  if (!fs.existsSync(SKILLS_DIR)) {
    console.error(`[error] Skills directory not found: ${SKILLS_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(SKILLS_DIR)
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .sort();

  if (files.length === 0) {
    console.error("[error] No skill markdown files found in studio/skills/");
    process.exit(1);
  }

  const errors = [];
  const seenIds = new Set();
  const parsedSkills = [];

  for (const file of files) {
    const fullPath = path.join(SKILLS_DIR, file);
    const raw = fs.readFileSync(fullPath, "utf8");
    const parsed = parseFrontmatter(raw);
    if (!parsed) {
      errors.push(`${file}: missing valid --- YAML frontmatter block.`);
      continue;
    }

    const { meta, body } = parsed;
    for (const reqField of ["id", "title", "version", "layer", "priority", "chains", "axis", "tags", "summary"]) {
      if (!meta[reqField]) {
        errors.push(`${file}: missing required frontmatter field "${reqField}".`);
      }
    }

    if (meta.id) {
      if (seenIds.has(meta.id)) {
        errors.push(`${file}: duplicate skill id "${meta.id}".`);
      }
      seenIds.add(meta.id);
    }

    if (meta.layer && !VALID_LAYERS.has(meta.layer.toLowerCase())) {
      errors.push(`${file}: invalid layer "${meta.layer}" (expected always | auto | on-demand).`);
    }

    if (meta.axis && !VALID_AXES.has(meta.axis.toLowerCase())) {
      errors.push(`${file}: invalid axis "${meta.axis}" (expected domain | primitive | security | lifecycle | reference).`);
    }

    if (meta.priority !== undefined) {
      const p = Number(meta.priority);
      if (!Number.isFinite(p) || p < 1 || p > 100) {
        errors.push(`${file}: priority must be a number between 1 and 100.`);
      }
    }

    if (body.length < 100) {
      errors.push(`${file}: markdown body is unexpectedly short (${body.length} chars < 100).`);
    }

    parsedSkills.push({
      file,
      id: meta.id,
      requires: meta.requires ? splitCsv(meta.requires) : [],
      excludes: meta.excludes ? splitCsv(meta.excludes) : [],
    });
  }

  for (const reqId of REQUIRED_IDS) {
    if (!seenIds.has(reqId)) {
      errors.push(`Missing core required skill id "${reqId}".`);
    }
  }

  // Validate dependency graph references (zero dangling requires/excludes)
  for (const s of parsedSkills) {
    for (const reqId of s.requires) {
      if (!seenIds.has(reqId)) {
        errors.push(`${s.file}: dangling requires reference "${reqId}".`);
      }
      if (reqId === s.id) {
        errors.push(`${s.file}: self-referential requires "${reqId}".`);
      }
    }
    for (const exId of s.excludes) {
      if (!seenIds.has(exId)) {
        errors.push(`${s.file}: dangling excludes reference "${exId}".`);
      }
      if (exId === s.id) {
        errors.push(`${s.file}: self-referential excludes "${exId}".`);
      }
    }
  }

  if (errors.length > 0) {
    console.error("[fail] Skill validation failed:");
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(`[ok] Validated ${files.length} skills & dependency graph cleanly: ${Array.from(seenIds).join(", ")}`);
}

main();
