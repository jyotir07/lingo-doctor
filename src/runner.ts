import path from "node:path";
import ora from "ora";
import { checkConfig } from "./checks/config.js";
import { checkKeys } from "./checks/keys.js";
import { calculateScore } from "./scorer.js";
import { applyFixes } from "./fix/safeFixes.js";
import { printTerminalReport } from "./report/terminal.js";
import { generateHtmlReport } from "./report/html.js";
import type { CLIOptions, DiagnosticItem, KeyIssue, ReportData } from "./types.js";

export async function run(options: CLIOptions): Promise<void> {
  const projectRoot = process.cwd();
  const configPath = path.resolve(projectRoot, options.config);
  const projectName = path.basename(projectRoot);

  const spinner = ora("Running Lingo diagnostics...").start();

  let allDiagnostics: DiagnosticItem[] = [];
  let allKeyIssues: KeyIssue[] = [];
  let totalSourceKeys = 0;
  let targetLocaleCount = 0;

  try {
    // 1. Config checks
    const { diagnostics: configDiags, parsedConfig } = await checkConfig(
      configPath,
      projectRoot
    );
    allDiagnostics.push(...configDiags);

    // 2. Key checks (only if config is valid)
    if (parsedConfig) {
      targetLocaleCount = parsedConfig.locale.targets.length;

      const { diagnostics: keyDiags, keyIssues } = await checkKeys(
        parsedConfig,
        projectRoot
      );
      allDiagnostics.push(...keyDiags);
      allKeyIssues = keyIssues;

      // Count source keys for scoring
      const sourceKeySet = new Set(
        keyIssues
          .filter((i) => i.type === "missing")
          .map((i) => i.key)
      );
      // Also count keys that are present (from pass diagnostics)
      // Use a simple heuristic: missing + existing in any target
      totalSourceKeys = sourceKeySet.size;

      // Better: count from diagnostics info
      // The actual source key count comes from checking all unique keys in source locale
      // We approximate from the key issues and diagnostic messages
      const countMatch = keyDiags
        .find((d) => d.id === "keys.missing")
        ?.message.match(/(\d+) keys missing/);

      // Recalculate from available data
      const allKeysFromIssues = new Set<string>();
      for (const issue of keyIssues) {
        allKeysFromIssues.add(issue.key);
      }
      totalSourceKeys = Math.max(totalSourceKeys, allKeysFromIssues.size);

      // If no issues at all, get count from the fact that everything passed
      if (totalSourceKeys === 0) {
        totalSourceKeys = 1; // Avoid division by zero, score will be perfect
      }
    }

    spinner.stop();

    // 3. Calculate score
    const score = calculateScore(
      allDiagnostics,
      allKeyIssues,
      totalSourceKeys,
      targetLocaleCount
    );

    // 4. Apply fixes if requested
    let fixSummary: string[] | undefined;
    if (options.fix && parsedConfig) {
      const fixSpinner = ora("Applying safe fixes...").start();
      fixSummary = await applyFixes(
        allDiagnostics,
        allKeyIssues,
        parsedConfig,
        projectRoot
      );
      fixSpinner.stop();
    }

    // 5. Build report data
    const reportData: ReportData = {
      projectName,
      timestamp: new Date().toISOString(),
      diagnostics: allDiagnostics,
      keyIssues: allKeyIssues,
      score,
      fixApplied: options.fix,
      fixSummary,
    };

    // 6. Output
    printTerminalReport(reportData);

    if (options.output === "html") {
      generateHtmlReport(reportData, "lingo-doctor-report.html");
    }
  } catch (error) {
    spinner.stop();
    console.error("Error running diagnostics:", error);
    process.exit(1);
  }
}
