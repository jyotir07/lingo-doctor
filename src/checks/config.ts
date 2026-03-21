import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { z } from "zod";
import { glob } from "glob";
import type { DiagnosticItem, LingoConfig } from "../types.js";

const BucketSchema = z.object({
  include: z.array(z.string()).min(1),
  exclude: z.array(z.string()).optional(),
  lockedKeys: z.array(z.string()).optional(),
  ignoredKeys: z.array(z.string()).optional(),
  injectLocale: z.array(z.string()).optional(),
});

const LingoConfigSchema = z.object({
  $schema: z.string().optional(),
  version: z.number(),
  locale: z.object({
    source: z.string().min(1),
    targets: z.array(z.string()).min(1),
  }),
  buckets: z.record(z.string(), BucketSchema),
});

const LOCALE_REGEX = /^[a-z]{2}(-[A-Z]{2})?$/;

export async function checkConfig(
  configPath: string,
  projectRoot: string
): Promise<{ diagnostics: DiagnosticItem[]; parsedConfig: LingoConfig | null }> {
  const diagnostics: DiagnosticItem[] = [];
  let parsedConfig: LingoConfig | null = null;

  // 1. File existence
  if (!fs.existsSync(configPath)) {
    diagnostics.push({
      id: "config.file_missing",
      module: "config",
      severity: "error",
      message: "i18n.json config file not found",
      details: configPath,
      fixable: false,
    });
    return { diagnostics, parsedConfig };
  }

  diagnostics.push({
    id: "config.file_found",
    module: "config",
    severity: "pass",
    message: "i18n.json found",
    fixable: false,
  });

  // 2. JSON parse
  let raw: unknown;
  try {
    const content = fs.readFileSync(configPath, "utf-8");
    raw = JSON.parse(content);
  } catch {
    diagnostics.push({
      id: "config.invalid_json",
      module: "config",
      severity: "error",
      message: "i18n.json contains invalid JSON",
      details: configPath,
      fixable: false,
    });
    return { diagnostics, parsedConfig };
  }

  // 3. Schema validation
  const result = LingoConfigSchema.safeParse(raw);
  if (!result.success) {
    for (const issue of result.error.issues) {
      diagnostics.push({
        id: "config.schema_invalid",
        module: "config",
        severity: "error",
        message: `Schema error: ${issue.message} at ${issue.path.join(".")}`,
        details: issue.path.join("."),
        fixable: true,
      });
    }
    return { diagnostics, parsedConfig };
  }

  parsedConfig = result.data as LingoConfig;

  diagnostics.push({
    id: "config.schema_valid",
    module: "config",
    severity: "pass",
    message: "Schema valid",
    fixable: false,
  });

  // 4. Locale validation
  if (!LOCALE_REGEX.test(parsedConfig.locale.source)) {
    diagnostics.push({
      id: "config.invalid_source_locale",
      module: "config",
      severity: "warn",
      message: `Source locale "${parsedConfig.locale.source}" may not be a valid BCP 47 tag`,
      fixable: false,
    });
  }

  for (const target of parsedConfig.locale.targets) {
    if (!LOCALE_REGEX.test(target)) {
      diagnostics.push({
        id: "config.invalid_target_locale",
        module: "config",
        severity: "warn",
        message: `Target locale "${target}" may not be a valid BCP 47 tag`,
        details: target,
        fixable: false,
      });
    }
  }

  diagnostics.push({
    id: "config.locales_defined",
    module: "config",
    severity: "pass",
    message: `Source: ${parsedConfig.locale.source}, Targets: ${parsedConfig.locale.targets.join(", ")}`,
    fixable: false,
  });

  // 5. Bucket include patterns contain [locale]
  for (const [name, bucket] of Object.entries(parsedConfig.buckets)) {
    for (const pattern of bucket.include) {
      if (!pattern.includes("[locale]")) {
        diagnostics.push({
          id: "config.bucket_missing_locale_placeholder",
          module: "config",
          severity: "warn",
          message: `Bucket "${name}" include pattern missing [locale] placeholder: ${pattern}`,
          fixable: false,
        });
      }
    }
  }

  // 6. Source locale files exist
  for (const [name, bucket] of Object.entries(parsedConfig.buckets)) {
    for (const pattern of bucket.include) {
      const resolved = pattern.replace("[locale]", parsedConfig.locale.source);
      const matches = await glob(resolved, { cwd: projectRoot });
      if (matches.length === 0) {
        diagnostics.push({
          id: "config.source_files_missing",
          module: "config",
          severity: "warn",
          message: `No source locale files found for bucket "${name}": ${resolved}`,
          fixable: true,
        });
      }
    }
  }

  // 7. Lingo CLI installed
  try {
    const version = execSync("npx lingo.dev --version", {
      timeout: 15000,
      stdio: ["pipe", "pipe", "pipe"],
    })
      .toString()
      .trim();
    diagnostics.push({
      id: "config.cli_installed",
      module: "config",
      severity: "pass",
      message: `Lingo CLI installed (${version})`,
      fixable: false,
    });
  } catch {
    diagnostics.push({
      id: "config.cli_not_installed",
      module: "config",
      severity: "warn",
      message: "Lingo CLI not found or not installed",
      fixable: false,
    });
  }

  // 8. API key
  const hasApiKey =
    !!process.env.LINGO_API_KEY ||
    (fs.existsSync(path.join(projectRoot, ".env")) &&
      fs.readFileSync(path.join(projectRoot, ".env"), "utf-8").includes("LINGO_API_KEY"));

  if (hasApiKey) {
    diagnostics.push({
      id: "config.api_key_found",
      module: "config",
      severity: "pass",
      message: "LINGO_API_KEY configured",
      fixable: false,
    });
  } else {
    diagnostics.push({
      id: "config.api_key_missing",
      module: "config",
      severity: "warn",
      message: "LINGO_API_KEY not found in environment or .env",
      fixable: true,
    });
  }

  // 9. Folder structure — check target locale directories exist
  for (const bucket of Object.values(parsedConfig.buckets)) {
    for (const pattern of bucket.include) {
      for (const target of parsedConfig.locale.targets) {
        const resolved = pattern.replace("[locale]", target);
        const dir = path.dirname(path.resolve(projectRoot, resolved));
        if (!fs.existsSync(dir)) {
          diagnostics.push({
            id: "config.target_dir_missing",
            module: "config",
            severity: "warn",
            message: `Target locale directory missing: ${path.relative(projectRoot, dir)}`,
            details: dir,
            fixable: true,
          });
        }
      }
    }
  }

  return { diagnostics, parsedConfig };
}
