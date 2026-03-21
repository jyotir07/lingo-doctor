import type { DiagnosticItem, KeyIssue, ScoreResult } from "./types.js";

function getGrade(total: number): ScoreResult["grade"] {
  if (total >= 90) return "A";
  if (total >= 75) return "B";
  if (total >= 60) return "C";
  if (total >= 40) return "D";
  return "F";
}

export function calculateScore(
  diagnostics: DiagnosticItem[],
  keyIssues: KeyIssue[],
  totalSourceKeys: number,
  targetLocaleCount: number
): ScoreResult {
  // Config score (20 pts)
  let configScore = 20;
  const configDiags = diagnostics.filter((d) => d.module === "config");
  for (const d of configDiags) {
    if (d.severity === "error") configScore -= 5;
    if (d.severity === "warn") configScore -= 2;
  }
  configScore = Math.max(0, configScore);

  // Coverage score (40 pts)
  const missingCount = keyIssues.filter((i) => i.type === "missing").length;
  const emptyCount = keyIssues.filter((i) => i.type === "empty").length;
  const totalExpected = totalSourceKeys * targetLocaleCount;

  let coverageScore = 40;
  if (totalExpected > 0) {
    const coverageRatio = 1 - (missingCount + emptyCount) / totalExpected;
    coverageScore = Math.round(Math.max(0, coverageRatio) * 40);
  }

  // Dead key score (40 pts)
  const deadCount = keyIssues.filter((i) => i.type === "dead").length;
  const mismatchCount = keyIssues.filter((i) => i.type === "type_mismatch").length;

  let deadKeyScore = 40;
  if (totalSourceKeys > 0) {
    const cleanlinessRatio =
      1 - (deadCount + mismatchCount) / totalSourceKeys;
    deadKeyScore = Math.round(Math.max(0, cleanlinessRatio) * 40);
  }

  const total = configScore + coverageScore + deadKeyScore;

  return {
    configScore,
    coverageScore,
    deadKeyScore,
    total,
    grade: getGrade(total),
  };
}
