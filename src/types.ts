// --- Lingo.dev i18n.json config shape ---

export interface BucketConfig {
  include: string[];
  exclude?: string[];
  lockedKeys?: string[];
  ignoredKeys?: string[];
  injectLocale?: string[];
}

export interface LingoConfig {
  $schema?: string;
  version: number;
  locale: {
    source: string;
    targets: string[];
  };
  buckets: Record<string, BucketConfig>;
}

// --- Diagnostic result types ---

export type Severity = "pass" | "warn" | "error";

export interface DiagnosticItem {
  id: string;
  module: "config" | "keys";
  severity: Severity;
  message: string;
  details?: string;
  fixable: boolean;
}

export interface KeyIssue {
  key: string;
  locale: string;
  filePath: string;
  type: "missing" | "dead" | "empty" | "type_mismatch";
}

export interface ScoreResult {
  configScore: number;
  coverageScore: number;
  deadKeyScore: number;
  total: number;
  grade: "A" | "B" | "C" | "D" | "F";
}

export interface ReportData {
  projectName: string;
  timestamp: string;
  diagnostics: DiagnosticItem[];
  keyIssues: KeyIssue[];
  score: ScoreResult;
  fixApplied: boolean;
  fixSummary?: string[];
}

export interface CLIOptions {
  fix: boolean;
  output: "terminal" | "html";
  config: string;
}
