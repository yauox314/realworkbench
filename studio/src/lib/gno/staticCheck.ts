export interface PackageFile {
  name: string;
  body: string;
}

export interface StaticIssue {
  level: "error" | "warning";
  file: string;
  message: string;
}

export interface StaticCheckResult {
  passed: boolean;
  issues: StaticIssue[];
}

const FORBIDDEN_IMPORTS = [
  "\"fmt\"",
  "\"os\"",
  "\"net/http\"",
  "\"io/ioutil\"",
  "\"reflect\"",
  "\"unsafe\"",
  "\"std\"",
];

const LEGACY_PATTERNS: { pattern: RegExp; message: string }[] = [
  {
    pattern: /\bstd\.(PrevRealm|GetOrigCaller|GetBanker|CurrentRealm|GetHeight|AssertOriginCall)\b/,
    message: "Legacy std.* API detected; use chain/runtime or chain/banker for Onyx 2026.",
  },
  {
    pattern: /\bgo\s+[a-zA-Z_]/,
    message: "Goroutines are not supported in deterministic GnoVM.",
  },
  {
    pattern: /\bchan\s+/,
    message: "Channels are not supported in deterministic GnoVM.",
  },
];

export function runStaticCheck(modulePath: string, files: PackageFile[]): StaticCheckResult {
  const issues: StaticIssue[] = [];

  const trimmedPath = modulePath.trim();
  if (!/^gno\.land\/[pr]\/[a-z0-9_]+\/[a-z0-9_]+(?:\/[a-z0-9_]+)*$/.test(trimmedPath)) {
    issues.push({
      level: "error",
      file: "gnomod.toml",
      message: "Module path must match gno.land/r/<namespace>/<name> or gno.land/p/<namespace>/<name>.",
    });
  } else {
    const leaf = trimmedPath.split("/").pop() ?? "";
    if (leaf.startsWith("gno")) {
      issues.push({
        level: "error",
        file: "gnomod.toml",
        message: "Hackathon naming rule: leaf package name must not start with 'gno'.",
      });
    }
  }

  const gnomod = files.find((f) => f.name === "gnomod.toml");
  if (!gnomod) {
    issues.push({
      level: "error",
      file: "gnomod.toml",
      message: "Missing gnomod.toml manifest.",
    });
  } else if (!gnomod.body.includes("gno = \"0.9\"")) {
    issues.push({
      level: "warning",
      file: "gnomod.toml",
      message: "Expected gno = \"0.9\" for Onyx compatibility.",
    });
  }

  const gnoFiles = files.filter((f) => f.name.endsWith(".gno"));
  const nonTestFiles = gnoFiles.filter((f) => !f.name.endsWith("_test.gno"));
  const testFiles = gnoFiles.filter((f) => f.name.endsWith("_test.gno"));

  if (nonTestFiles.length === 0) {
    issues.push({
      level: "error",
      file: "package",
      message: "At least one .gno implementation file is required.",
    });
  }
  if (testFiles.length === 0) {
    issues.push({
      level: "warning",
      file: "*_test.gno",
      message: "Add a *_test.gno file so gno test can verify your contract.",
    });
  }

  const isRealm = trimmedPath.startsWith("gno.land/r/");
  let foundRender = false;

  for (const file of gnoFiles) {
    if (!file.name.endsWith("_test.gno") && file.body.includes("func Render(")) {
      foundRender = true;
    }

    for (const badImp of FORBIDDEN_IMPORTS) {
      if (file.body.includes(badImp)) {
        issues.push({
          level: "error",
          file: file.name,
          message: `Forbidden import ${badImp} for Onyx GnoVM.`,
        });
      }
    }

    for (const rule of LEGACY_PATTERNS) {
      if (rule.pattern.test(file.body)) {
        issues.push({
          level: "error",
          file: file.name,
          message: rule.message,
        });
      }
    }

    // Check balanced curly braces as a quick syntax smoke check.
    let depth = 0;
    for (let i = 0; i < file.body.length; i++) {
      if (file.body[i] === "{") depth++;
      else if (file.body[i] === "}") depth--;
      if (depth < 0) break;
    }
    if (depth !== 0) {
      issues.push({
        level: "error",
        file: file.name,
        message: "Unbalanced curly braces detected.",
      });
    }
  }

  if (isRealm && !foundRender) {
    issues.push({
      level: "warning",
      file: "render",
      message: "Realm is missing func Render(path string) string for gnoweb preview.",
    });
  }

  const hasError = issues.some((i) => i.level === "error");
  return {
    passed: !hasError,
    issues,
  };
}
