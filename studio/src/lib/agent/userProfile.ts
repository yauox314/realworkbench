export type UserExpertiseLevel = "non-tech" | "junior" | "mid" | "lead";

export interface UserExpertiseProfile {
  level: UserExpertiseLevel;
  confidence: "low" | "medium" | "high";
  signals: string[];
  turnCount: number;
}

const LEAD_SIGNALS = [
  "interrealm",
  "composability",
  "cross-realm",
  "assertorigincall",
  "avl",
  "threat model",
  "entry-point",
  "invariant",
  "checks-effects-interactions",
  "multi-file",
  "rbac",
  "gas",
  "audit",
  "first-depositor",
  "slippage",
  "staleness",
  "circuit breaker",
  "architecture",
  "benchmark",
  "migration",
  "protocol",
];

const MID_SIGNALS = [
  "cur realm",
  "banker",
  "grc20",
  "grc721",
  "erc20",
  "erc721",
  "oracle",
  "collateral",
  "quorum",
  "pagination",
  "abci",
  "rpc",
  "gnomod",
  "unit test",
  "revive",
  "panic",
  "state",
  "contract",
  "smart contract",
  "amm",
  "cdp",
  "liquidation",
  "allowance",
  "api",
];

const JUNIOR_SIGNALS = [
  "function",
  "struct",
  "map",
  "slice",
  "test",
  "code",
  "bug",
  "error",
  "fix",
  "deploy",
  "wallet",
  "ugnot",
  "endpoint",
  "json",
  "svg",
  "markdown",
  "repo",
  "github",
  "variable",
];

const SIMPLICITY_OVERRIDE_RE =
  /\b(explain\s+(?:this\s+)?simply|non[- ]?tech(?:nical)?|beginner|plain\s+(?:words|english|language)|like\s+i(?:'|’)m\s+5|eli5|no\s+jargon|simple\s+terms|for\s+beginners)\b/i;

function matchesSignal(textLower: string, sig: string): boolean {
  if (/^[a-z0-9]{1,4}$/.test(sig)) {
    const escaped = sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(textLower);
  }
  return textLower.includes(sig);
}

/**
 * Infers the user's technical depth dynamically across all user turns in the
 * conversation, weighting recent messages higher and honoring explicit
 * simplicity requests on the latest turn.
 */
export function inferUserExpertise(userMessages: string[]): UserExpertiseProfile {
  const cleanMessages = userMessages.map((m) => m.trim()).filter(Boolean);
  const turnCount = cleanMessages.length;
  if (turnCount === 0) {
    return { level: "non-tech", confidence: "low", signals: [], turnCount: 0 };
  }

  const latest = cleanMessages[turnCount - 1];
  if (SIMPLICITY_OVERRIDE_RE.test(latest)) {
    return {
      level: "non-tech",
      confidence: "high",
      signals: ["simplicity-override"],
      turnCount,
    };
  }

  let totalScore = 0;
  let leadWeighted = 0;
  const matchedSignals = new Set<string>();
  const leadSignalSet = new Set<string>();
  const midSignalSet = new Set<string>();

  cleanMessages.forEach((msg, idx) => {
    const lower = msg.toLowerCase();
    const recencyWeight = 0.6 + 1.0 * ((idx + 1) / turnCount);

    for (const sig of LEAD_SIGNALS) {
      if (matchesSignal(lower, sig)) {
        totalScore += 4.0 * recencyWeight;
        leadWeighted += 4.0 * recencyWeight;
        matchedSignals.add(sig);
        leadSignalSet.add(sig);
      }
    }
    for (const sig of MID_SIGNALS) {
      if (matchesSignal(lower, sig)) {
        totalScore += 2.5 * recencyWeight;
        matchedSignals.add(sig);
        midSignalSet.add(sig);
      }
    }
    for (const sig of JUNIOR_SIGNALS) {
      if (matchesSignal(lower, sig)) {
        totalScore += 1.2 * recencyWeight;
        matchedSignals.add(sig);
      }
    }
  });

  let level: UserExpertiseLevel = "non-tech";
  if (leadSignalSet.size >= 2 && leadWeighted >= 6.5) {
    level = "lead";
  } else if (leadSignalSet.size === 1 && leadWeighted >= 5.5 && midSignalSet.size >= 2) {
    level = "lead";
  } else if (totalScore >= 8.0 && (midSignalSet.size >= 2 || leadSignalSet.size >= 1)) {
    level = "mid";
  } else if (totalScore >= 1.5) {
    level = "junior";
  }

  let confidence: "low" | "medium" | "high" = "medium";
  if (turnCount === 1 && matchedSignals.size <= 1) {
    confidence = "low";
  } else if (matchedSignals.size >= 4 || (level === "non-tech" && turnCount >= 2)) {
    confidence = "high";
  }

  return {
    level,
    confidence,
    signals: Array.from(matchedSignals).slice(0, 8),
    turnCount,
  };
}

/**
 * Formats inferred expertise level into soft system-prompt guidance so the
 * agent calibrates depth smoothly without ignoring explicit user cues.
 */
export function formatUserExpertiseContext(profile: UserExpertiseProfile): string {
  const guidanceMap: Record<UserExpertiseLevel, string> = {
    "non-tech":
      "Lead with everyday outcomes and user actions; keep architecture single-file/simple unless asked, and avoid jargon.",
    junior:
      "Use approachable developer explanations, clear function summaries, and clean starter files with brief rationale.",
    mid:
      "Discuss Gno contract structure, crossing auth, banker accounting, and test edge cases concisely.",
    lead:
      "Operate peer-to-peer at Technical Lead depth: favor multi-file decomposition, entry-point threat matrices, AVL vs slice trade-offs, and composability precision.",
  };

  const signalNote = profile.signals.length > 0 ? profile.signals.join(", ") : "none yet";
  return [
    "Rolling User Expertise Profile (Dynamic Across Turns):",
    `- Inferred Level: ${profile.level} (confidence: ${profile.confidence}, turns observed: ${profile.turnCount}, signals: ${signalNote})`,
    `- Calibration: ${guidanceMap[profile.level]}`,
    "- Soft-Signal Rule: Immediately honor the user's latest prompt if they ask for simpler wording or deeper technical detail.",
  ].join("\n");
}
