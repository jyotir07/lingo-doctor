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

      const { diagnostics: keyDiags, keyIssues, sourceKeyCount } =
        await checkKeys(parsedConfig, projectRoot);
      allDiagnostics.push(...keyDiags);
      allKeyIssues = keyIssues;
      totalSourceKeys = sourceKeyCount;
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
