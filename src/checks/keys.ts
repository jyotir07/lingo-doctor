import fs from "node:fs";
import path from "node:path";
import { glob } from "glob";
import type { DiagnosticItem, KeyIssue, LingoConfig } from "../types.js";

// Flatten nested JSON to dot-notation keys
function flattenObject(
  obj: Record<string, unknown>,
  prefix = ""
): Map<string, unknown> {
  const result = new Map<string, unknown>();

  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      const nested = flattenObject(value as Record<string, unknown>, fullKey);
      for (const [k, v] of nested) {
        result.set(k, v);
      }
    } else {
      result.set(fullKey, value);
    }
  }

  return result;
}

// Check if a value is an object (has nested children)
function isNestedObject(value: unknown): boolean {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Get raw (unflattened) value at a dot path
function getNestedValue(
  obj: Record<string, unknown>,
  keyPath: string
): unknown {
  const parts = keyPath.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

interface LocaleData {
  locale: string;
  filePath: string;
  raw: Record<string, unknown>;
  keys: Map<string, unknown>;
}

async function loadLocaleFiles(
  config: LingoConfig,
  projectRoot: string
): Promise<LocaleData[]> {
  const allLocales = [config.locale.source, ...config.locale.targets];
  const results: LocaleData[] = [];

  for (const bucket of Object.values(config.buckets)) {
    for (const pattern of bucket.include) {
      for (const locale of allLocales) {
        const resolved = pattern.replace("[locale]", locale);
        const matches = await glob(resolved, { cwd: projectRoot });

        for (const match of matches) {
          const filePath = path.resolve(projectRoot, match);
          try {
            const content = fs.readFileSync(filePath, "utf-8");
            const raw = JSON.parse(content) as Record<string, unknown>;
            const keys = flattenObject(raw);
            results.push({ locale, filePath, raw, keys });
          } catch {
            // Skip files that can't be parsed
          }
        }
      }
    }
  }

  return results;
}

function findMissingKeys(
  sourceData: LocaleData[],
  targetData: LocaleData[]
): KeyIssue[] {
  const issues: KeyIssue[] = [];

  for (const source of sourceData) {
    for (const target of targetData) {
      for (const key of source.keys.keys()) {
        if (!target.keys.has(key)) {
          issues.push({
            key,
            locale: target.locale,
            filePath: target.filePath,
            type: "missing",
          });
        }
      }
    }
  }

  return issues;
}

function findEmptyValues(allData: LocaleData[]): KeyIssue[] {
  const issues: KeyIssue[] = [];

  for (const data of allData) {
    for (const [key, value] of data.keys) {
      if (value === "" || value === null || value === undefined) {
        issues.push({
          key,
          locale: data.locale,
          filePath: data.filePath,
          type: "empty",
        });
      }
    }
  }

  return issues;
}

function findTypeMismatches(
  sourceData: LocaleData[],
  targetData: LocaleData[]
): KeyIssue[] {
  const issues: KeyIssue[] = [];

  for (const source of sourceData) {
    for (const target of targetData) {
      // Check all keys in the source's raw structure
      const allPaths = new Set<string>();
      collectAllPaths(source.raw, "", allPaths);

      for (const keyPath of allPaths) {
        const sourceVal = getNestedValue(source.raw, keyPath);
        const targetVal = getNestedValue(target.raw, keyPath);

        if (targetVal === undefined) continue;

        const sourceIsObj = isNestedObject(sourceVal);
        const targetIsObj = isNestedObject(targetVal);

        if (sourceIsObj !== targetIsObj) {
          issues.push({
            key: keyPath,
            locale: target.locale,
            filePath: target.filePath,
            type: "type_mismatch",
          });
        }
      }
    }
  }

  return issues;
}

function collectAllPaths(
  obj: Record<string, unknown>,
  prefix: string,
  paths: Set<string>
): void {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    paths.add(fullKey);
    if (isNestedObject(value)) {
      collectAllPaths(value as Record<string, unknown>, fullKey, paths);
    }
  }
}

async function findDeadKeys(
  allKeys: Set<string>,
  projectRoot: string
): Promise<KeyIssue[]> {
  const issues: KeyIssue[] = [];

  // Find all source code files
  const sourceFiles = await glob("**/*.{ts,tsx,js,jsx,vue,svelte}", {
    cwd: projectRoot,
    ignore: ["node_modules/**", "dist/**", ".next/**", "build/**", "coverage/**"],
  });

  // Read all source files content
  const fileContents: string[] = [];
  for (const file of sourceFiles) {
    try {
      const content = fs.readFileSync(path.resolve(projectRoot, file), "utf-8");
      fileContents.push(content);
    } catch {
      // Skip unreadable files
    }
  }

  const allContent = fileContents.join("\n");

  for (const key of allKeys) {
    // Check if the key or any parent key is referenced in source code
    const keyParts = key.split(".");
    let found = false;

    // Check the full key
    if (allContent.includes(key)) {
      found = true;
    }

    // Check if any parent is used (e.g., t("header") covers "header.title")
    if (!found) {
      for (let i = keyParts.length - 1; i >= 1; i--) {
        const parentKey = keyParts.slice(0, i).join(".");
        if (allContent.includes(parentKey)) {
          found = true;
          break;
        }
      }
    }

    if (!found) {
      issues.push({
        key,
        locale: "all",
        filePath: "",
        type: "dead",
      });
    }
  }

  return issues;
}

export async function checkKeys(
  config: LingoConfig,
  projectRoot: string
): Promise<{
  diagnostics: DiagnosticItem[];
  keyIssues: KeyIssue[];
  sourceKeyCount: number;
}> {
  const diagnostics: DiagnosticItem[] = [];
  const keyIssues: KeyIssue[] = [];

  // Load all locale files
  const allData = await loadLocaleFiles(config, projectRoot);

  if (allData.length === 0) {
    diagnostics.push({
      id: "keys.no_locale_files",
      module: "keys",
      severity: "warn",
      message: "No locale files found matching config patterns",
      fixable: true,
    });
    return { diagnostics, keyIssues, sourceKeyCount: 0 };
  }

  const sourceData = allData.filter((d) => d.locale === config.locale.source);
  const targetData = allData.filter((d) => d.locale !== config.locale.source);

  // 1. Missing keys
  const missingKeys = findMissingKeys(sourceData, targetData);
  keyIssues.push(...missingKeys);

  // Summarize by locale
  const missingByLocale = new Map<string, number>();
  for (const issue of missingKeys) {
    missingByLocale.set(issue.locale, (missingByLocale.get(issue.locale) || 0) + 1);
  }
  for (const [locale, count] of missingByLocale) {
    diagnostics.push({
      id: "keys.missing",
      module: "keys",
      severity: "warn",
      message: `${count} keys missing in ${locale}`,
      details: locale,
      fixable: true,
    });
  }

  if (missingKeys.length === 0) {
    diagnostics.push({
      id: "keys.all_present",
      module: "keys",
      severity: "pass",
      message: "All keys present across locales",
      fixable: false,
    });
  }

  // 2. Dead keys
  const allUniqueKeys = new Set<string>();
  for (const data of sourceData) {
    for (const key of data.keys.keys()) {
      allUniqueKeys.add(key);
    }
  }

  const deadKeys = await findDeadKeys(allUniqueKeys, projectRoot);
  keyIssues.push(...deadKeys);

  if (deadKeys.length > 0) {
    diagnostics.push({
      id: "keys.dead",
      module: "keys",
      severity: "error",
      message: `${deadKeys.length} dead keys detected`,
      fixable: false,
    });
  } else {
    diagnostics.push({
      id: "keys.no_dead",
      module: "keys",
      severity: "pass",
      message: "No dead keys detected",
      fixable: false,
    });
  }

  // 3. Empty values
  const emptyKeys = findEmptyValues(allData);
  keyIssues.push(...emptyKeys);

  if (emptyKeys.length > 0) {
    diagnostics.push({
      id: "keys.empty",
      module: "keys",
      severity: "warn",
      message: `${emptyKeys.length} empty or null values found`,
      fixable: true,
    });
  } else {
    diagnostics.push({
      id: "keys.no_empty",
      module: "keys",
      severity: "pass",
      message: "No empty values found",
      fixable: false,
    });
  }

  // 4. Count mismatch
  for (const target of targetData) {
    const matchingSource = sourceData.find((s) => {
      // Match by bucket pattern (same relative path structure)
      const sRel = path.relative(projectRoot, s.filePath);
      const tRel = path.relative(projectRoot, target.filePath);
      return sRel.replace(s.locale, "") === tRel.replace(target.locale, "");
    });

    if (matchingSource && matchingSource.keys.size !== target.keys.size) {
      diagnostics.push({
        id: "keys.count_mismatch",
        module: "keys",
        severity: "warn",
        message: `Key count mismatch: source (${matchingSource.keys.size}) vs ${target.locale} (${target.keys.size})`,
        fixable: false,
      });
    }
  }

  // 5. Type mismatches
  const typeMismatches = findTypeMismatches(sourceData, targetData);
  keyIssues.push(...typeMismatches);

  if (typeMismatches.length > 0) {
    diagnostics.push({
      id: "keys.type_mismatch",
      module: "keys",
      severity: "error",
      message: `${typeMismatches.length} nested key inconsistencies found`,
      fixable: false,
    });
  }

  return { diagnostics, keyIssues, sourceKeyCount: allUniqueKeys.size };
}
