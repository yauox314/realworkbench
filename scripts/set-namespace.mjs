#!/usr/bin/env node
/**
 * Updates the Gno.land namespace across gno/ modules and .env.example
 * from the default placeholder ("realmworkbench") to a bech32 address (e.g., g1...).
 *
 * Usage:
 *   node scripts/set-namespace.mjs g1yourbech32addresshere
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const targetNamespace = process.argv[2]?.trim();

if (!targetNamespace) {
  console.error("Usage: node scripts/set-namespace.mjs <bech32_g1_address_or_namespace>");
  process.exit(1);
}

if (!/^[a-z0-9_]{3,64}$/.test(targetNamespace)) {
  console.error(
    `Invalid namespace "${targetNamespace}". Expected lowercase alphanumeric/underscore (e.g. a g1... bech32 address).`
  );
  process.exit(1);
}

const filesToUpdate = [
  "gno/p/blueprint/gnomod.toml",
  "gno/p/blueprint/blueprint.gno",
  "gno/p/blueprint/blueprint_test.gno",
  "gno/r/realmworkbench/gnomod.toml",
  "gno/r/realmworkbench/registry.gno",
  "gno/r/realmworkbench/render.gno",
  "gno/r/realmworkbench/registry_test.gno",
  "gno/r/demo_guestbook/gnomod.toml",
  "gno/r/demo_guestbook/guestbook.gno",
  "gno/r/demo_guestbook/guestbook_test.gno",
  ".env.example",
  "docker-compose.yml",
  "studio/src/components/RegistryPane.tsx",
  "studio/src/components/DeployModal.tsx",
];

const pattern = /(gno\.land\/[pr]\/)([a-z0-9_]+)(\/(?:blueprint|registry|demo_guestbook))/g;
const relativeRenderPattern = /(\/r\/)([a-z0-9_]+)(\/registry)/g;

let updatedCount = 0;

for (const relPath of filesToUpdate) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    console.warn(`Skipped missing file: ${relPath}`);
    continue;
  }

  const original = fs.readFileSync(fullPath, "utf8");
  const updated = original
    .replace(pattern, `$1${targetNamespace}$3`)
    .replace(relativeRenderPattern, `$1${targetNamespace}$3`);

  if (updated !== original) {
    fs.writeFileSync(fullPath, updated, "utf8");
    updatedCount += 1;
    console.log(`Updated: ${relPath}`);
  }
}

console.log(`Done. Updated ${updatedCount} file(s) to namespace "${targetNamespace}".`);
