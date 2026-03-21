import chalk from "chalk";
import type { ReportData } from "../types.js";

function severityIcon(severity: string): string {
  switch (severity) {
    case "pass":
      return chalk.green("\u2705");
    case "warn":
      return chalk.yellow("\u26a0\ufe0f ");
    case "error":
      return chalk.red("\ud83d\udd34");
    default:
      return " ";
  }
}

function gradeColor(grade: string): string {
  switch (grade) {
    case "A":
    case "B":
      return chalk.green.bold(grade);
    case "C":
      return chalk.yellow.bold(grade);
    case "D":
    case "F":
      return chalk.red.bold(grade);
    default:
      return grade;
  }
}

function scoreColor(score: number): string {
  if (score >= 75) return chalk.green.bold(String(score));
  if (score >= 60) return chalk.yellow.bold(String(score));
  return chalk.red.bold(String(score));
}

export function printTerminalReport(data: ReportData): void {
  console.log();

  // Config & Setup section
  const configDiags = data.diagnostics.filter((d) => d.module === "config");
  if (configDiags.length > 0) {
    console.log(chalk.bold("Config & Setup"));
    for (const d of configDiags) {
      console.log(`  ${severityIcon(d.severity)} ${d.message}`);
    }
    console.log();
  }

  // Translation Keys section
  const keyDiags = data.diagnostics.filter((d) => d.module === "keys");
  if (keyDiags.length > 0) {
    console.log(chalk.bold("Translation Keys"));
    for (const d of keyDiags) {
      console.log(`  ${severityIcon(d.severity)} ${d.message}`);
    }
    console.log();
  }

  // Score
  console.log(chalk.dim("\u2500".repeat(35)));
  console.log(
    `i18n Health Score: ${scoreColor(data.score.total)}/100 (${gradeColor(data.score.grade)})`
  );

  // Score breakdown
  console.log(
    chalk.dim(
      `  Config: ${data.score.configScore}/20  Coverage: ${data.score.coverageScore}/40  Clean: ${data.score.deadKeyScore}/40`
    )
  );

  // Fix suggestions
  if (!data.fixApplied) {
    const fixableCount = data.diagnostics.filter((d) => d.fixable).length;
    if (fixableCount > 0) {
      console.log(
        chalk.cyan(`Run --fix to auto-resolve ${fixableCount} safe issues`)
      );
    }
  }

  // Fix results
  if (data.fixApplied && data.fixSummary && data.fixSummary.length > 0) {
    console.log();
    console.log(chalk.bold.green("Fixes Applied:"));
    for (const fix of data.fixSummary) {
      console.log(chalk.green(`  \u2714 ${fix}`));
    }
  }

  console.log();
}
