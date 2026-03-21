import fs from "node:fs";
import path from "node:path";
import { glob } from "glob";
import type { DiagnosticItem, KeyIssue, LingoConfig } from "../types.js";

const CHAR_MAP: Record<string, string> = {
  a: "\u00e0",
  e: "\u00e9",
  i: "\u00ee",
  o: "\u00f4",
  u: "\u00fc",
  A: "\u00c0",
  E: "\u00c9",
  I: "\u00ce",
  O: "\u00d4",
  U: "\u00dc",
};

function pseudoTranslate(text: string): string {
  // Preserve interpolation tokens like {{name}}, {count}, %{name}
  const tokens: string[] = [];
  const stripped = text.replace(/(\{\{\w+\}\}|\{\w+\}|%\{\w+\})/g, (match) => {
    tokens.push(match);
    return `__TOKEN_${tokens.length - 1}__`;
  });

  // Replace vowels but skip token placeholders
  const converted = stripped.replace(
    /__TOKEN_\d+__|[aeiouAEIOU]/g,
    (match) => {
      if (match.startsWith("__TOKEN_")) return match;
      return CHAR_MAP[match] || match;
    }
  );
  let result = `[${converted}]`;

  tokens.forEach((token, i) => {
    result = result.replace(`__TOKEN_${i}__`, token);
  });

  return result;
}

// Rebuild a nested object from flat dot-notation keys
function unflattenObject(flat: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split(".");
    let current = result;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!(parts[i] in current) || typeof current[parts[i]] !== "object") {
        current[parts[i]] = {};
      }
      current = current[parts[i]] as Record<string, unknown>;
    }
    current[parts[parts.length - 1]] = value;
  }

  return result;
}

// Flatten nested object to dot-notation
function flattenObject(
  obj: Record<string, unknown>,
  prefix = ""
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(
        result,
        flattenObject(value as Record<string, unknown>, fullKey)
      );
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

export async function applyFixes(
  diagnostics: DiagnosticItem[],
  keyIssues: KeyIssue[],
  config: LingoConfig,
  projectRoot: string
): Promise<string[]> {
  const fixSummary: string[] = [];

  // Fix 1: Create missing locale directories and files
  for (const bucket of Object.values(config.buckets)) {
    for (const pattern of bucket.include) {
      // Find the source file to use as template
      const sourcePattern = pattern.replace("[locale]", config.locale.source);
      const sourceMatches = await glob(sourcePattern, { cwd: projectRoot });

      let sourceContent: Record<string, unknown> = {};
      if (sourceMatches.length > 0) {
        try {
          const raw = fs.readFileSync(
            path.resolve(projectRoot, sourceMatches[0]),
            "utf-8"
          );
          sourceContent = JSON.parse(raw);
        } catch {
          // Use empty object if source can't be read
        }
      }

      for (const target of config.locale.targets) {
        const resolved = pattern.replace("[locale]", target);
        const targetPath = path.resolve(projectRoot, resolved);
        const targetDir = path.dirname(targetPath);

        // Create directory if missing
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
          fixSummary.push(`Created directory: ${path.relative(projectRoot, targetDir)}`);
        }

        // Create file if missing
        if (!fs.existsSync(targetPath)) {
          // Create with source key structure + pseudotranslated values
          const flat = flattenObject(sourceContent);
          const translated: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(flat)) {
            translated[key] =
              typeof value === "string" ? pseudoTranslate(value) : value;
          }
          const nested = unflattenObject(translated);
          fs.writeFileSync(targetPath, JSON.stringify(nested, null, 2) + "\n");
          fixSummary.push(
            `Created locale file: ${path.relative(projectRoot, targetPath)}`
          );
        }
      }
    }
  }

  // Fix 2: Fill missing keys in existing target files
  const missingByFile = new Map<string, KeyIssue[]>();
  for (const issue of keyIssues) {
    if (issue.type === "missing" && issue.filePath) {
      const existing = missingByFile.get(issue.filePath) || [];
      existing.push(issue);
      missingByFile.set(issue.filePath, existing);
    }
  }

  for (const [filePath, issues] of missingByFile) {
    if (!fs.existsSync(filePath)) continue;

    try {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      const flat = flattenObject(raw);

      // Find the source value for each missing key
      const sourcePattern = Object.values(config.buckets)[0]?.include[0];
      if (!sourcePattern) continue;

      const sourceResolved = sourcePattern.replace(
        "[locale]",
        config.locale.source
      );
      const sourceMatches = await glob(sourceResolved, { cwd: projectRoot });

      let sourceFlat: Record<string, unknown> = {};
      if (sourceMatches.length > 0) {
        try {
          const sourceRaw = JSON.parse(
            fs.readFileSync(
              path.resolve(projectRoot, sourceMatches[0]),
              "utf-8"
            )
          );
          sourceFlat = flattenObject(sourceRaw);
        } catch {
          // Skip
        }
      }

      let addedCount = 0;
      for (const issue of issues) {
        if (!(issue.key in flat)) {
          const sourceValue = sourceFlat[issue.key];
          flat[issue.key] =
            typeof sourceValue === "string"
              ? pseudoTranslate(sourceValue)
              : sourceValue ?? "";
          addedCount++;
        }
      }

      if (addedCount > 0) {
        const nested = unflattenObject(flat);
        fs.writeFileSync(filePath, JSON.stringify(nested, null, 2) + "\n");
        fixSummary.push(
          `Added ${addedCount} missing keys to ${path.relative(projectRoot, filePath)}`
        );
      }
    } catch {
      // Skip files that can't be processed
    }
  }

  // Fix 3: Config schema fixes
  const configPath = path.resolve(projectRoot, "i18n.json");
  if (fs.existsSync(configPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      let modified = false;

      if (!raw.$schema) {
        raw.$schema = "https://lingo.dev/schema/i18n.json";
        modified = true;
      }
      if (raw.version === undefined) {
        raw.version = 1;
        modified = true;
      }

      if (modified) {
        fs.writeFileSync(configPath, JSON.stringify(raw, null, 2) + "\n");
        fixSummary.push("Fixed config schema (added $schema and/or version)");
      }
    } catch {
      // Skip
    }
  }

  // Fix 4: Add LINGO_API_KEY to .env.example
  const apiKeyMissing = diagnostics.some(
    (d) => d.id === "config.api_key_missing"
  );
  if (apiKeyMissing) {
    const envExamplePath = path.join(projectRoot, ".env.example");
    if (fs.existsSync(envExamplePath)) {
      const content = fs.readFileSync(envExamplePath, "utf-8");
      if (!content.includes("LINGO_API_KEY")) {
        fs.appendFileSync(envExamplePath, "\nLINGO_API_KEY=\n");
        fixSummary.push("Added LINGO_API_KEY placeholder to .env.example");
      }
    } else {
      fs.writeFileSync(envExamplePath, "LINGO_API_KEY=\n");
      fixSummary.push("Created .env.example with LINGO_API_KEY placeholder");
    }
  }

  return fixSummary;
}
