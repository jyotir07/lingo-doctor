import fs from "node:fs";
import Handlebars from "handlebars";
import type { ReportData } from "../types.js";

// Register helpers
Handlebars.registerHelper("eq", (a: unknown, b: unknown) => a === b);
Handlebars.registerHelper("severityClass", (severity: string) => {
  switch (severity) {
    case "pass":
      return "severity-pass";
    case "warn":
      return "severity-warn";
    case "error":
      return "severity-error";
    default:
      return "";
  }
});
Handlebars.registerHelper("severityIcon", (severity: string) => {
  switch (severity) {
    case "pass":
      return "\u2705";
    case "warn":
      return "\u26a0\ufe0f";
    case "error":
      return "\ud83d\udd34";
    default:
      return "";
  }
});
Handlebars.registerHelper("gradeClass", (grade: string) => {
  if (grade === "A" || grade === "B") return "grade-good";
  if (grade === "C") return "grade-ok";
  return "grade-bad";
});
Handlebars.registerHelper(
  "scorePercent",
  (score: number) => (score / 100) * 360
);

const HTML_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Lingo Doctor Report - {{projectName}}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      padding: 2rem;
      line-height: 1.6;
    }
    .container { max-width: 900px; margin: 0 auto; }
    header {
      text-align: center;
      margin-bottom: 2rem;
      padding-bottom: 1.5rem;
      border-bottom: 1px solid #334155;
    }
    header h1 { font-size: 1.8rem; color: #f8fafc; margin-bottom: 0.25rem; }
    header .meta { color: #94a3b8; font-size: 0.9rem; }

    .score-section {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 2rem;
      margin: 2rem 0;
      padding: 2rem;
      background: #1e293b;
      border-radius: 12px;
    }
    .score-gauge {
      width: 150px;
      height: 150px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 2.5rem;
      font-weight: bold;
      background: conic-gradient(
        {{#if (eq score.grade "A")}}#22c55e{{/if}}
        {{#if (eq score.grade "B")}}#22c55e{{/if}}
        {{#if (eq score.grade "C")}}#eab308{{/if}}
        {{#if (eq score.grade "D")}}#ef4444{{/if}}
        {{#if (eq score.grade "F")}}#ef4444{{/if}}
        {{score.total}}%,
        #334155 0
      );
      position: relative;
    }
    .score-gauge::after {
      content: '';
      position: absolute;
      width: 120px;
      height: 120px;
      border-radius: 50%;
      background: #1e293b;
    }
    .score-gauge span {
      z-index: 1;
      color: #f8fafc;
    }
    .score-breakdown { text-align: left; }
    .score-breakdown h2 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    .score-breakdown .grade {
      font-size: 3rem;
      font-weight: bold;
      line-height: 1;
    }
    .grade-good { color: #22c55e; }
    .grade-ok { color: #eab308; }
    .grade-bad { color: #ef4444; }
    .score-detail { color: #94a3b8; font-size: 0.9rem; margin-top: 0.5rem; }

    .section {
      background: #1e293b;
      border-radius: 12px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
    }
    .section h2 {
      font-size: 1.2rem;
      margin-bottom: 1rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid #334155;
    }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; color: #94a3b8; font-weight: 600; padding: 0.5rem; font-size: 0.85rem; }
    td { padding: 0.5rem; border-top: 1px solid #334155; font-size: 0.9rem; }
    .severity-pass { color: #22c55e; }
    .severity-warn { color: #eab308; }
    .severity-error { color: #ef4444; }

    .fix-section { background: #14532d; border-radius: 12px; padding: 1.5rem; margin-bottom: 1.5rem; }
    .fix-section h2 { color: #22c55e; border-bottom-color: #166534; }
    .fix-item { padding: 0.3rem 0; color: #bbf7d0; }

    footer {
      text-align: center;
      color: #64748b;
      font-size: 0.8rem;
      margin-top: 2rem;
      padding-top: 1rem;
      border-top: 1px solid #334155;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>\ud83e\ude7a Lingo Doctor Report</h1>
      <div class="meta">{{projectName}} &middot; {{timestamp}}</div>
    </header>

    <div class="score-section">
      <div class="score-gauge">
        <span>{{score.total}}</span>
      </div>
      <div class="score-breakdown">
        <h2>i18n Health Score</h2>
        <div class="grade {{gradeClass score.grade}}">{{score.grade}}</div>
        <div class="score-detail">
          Config: {{score.configScore}}/20 &middot;
          Coverage: {{score.coverageScore}}/40 &middot;
          Clean: {{score.deadKeyScore}}/40
        </div>
      </div>
    </div>

    <div class="section">
      <h2>Config &amp; Setup</h2>
      <table>
        <thead><tr><th>Status</th><th>Check</th></tr></thead>
        <tbody>
          {{#each configDiagnostics}}
          <tr>
            <td class="{{severityClass this.severity}}">{{severityIcon this.severity}}</td>
            <td>{{this.message}}</td>
          </tr>
          {{/each}}
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Translation Keys</h2>
      <table>
        <thead><tr><th>Status</th><th>Check</th></tr></thead>
        <tbody>
          {{#each keyDiagnostics}}
          <tr>
            <td class="{{severityClass this.severity}}">{{severityIcon this.severity}}</td>
            <td>{{this.message}}</td>
          </tr>
          {{/each}}
        </tbody>
      </table>
    </div>

    {{#if keyIssues.length}}
    <div class="section">
      <h2>Key Issues Detail</h2>
      <table>
        <thead><tr><th>Key</th><th>Locale</th><th>Type</th><th>File</th></tr></thead>
        <tbody>
          {{#each keyIssues}}
          <tr>
            <td><code>{{this.key}}</code></td>
            <td>{{this.locale}}</td>
            <td class="severity-{{#if (eq this.type "missing")}}warn{{else if (eq this.type "dead")}}error{{else if (eq this.type "empty")}}warn{{else}}error{{/if}}">{{this.type}}</td>
            <td style="font-size:0.8rem;color:#94a3b8">{{this.filePath}}</td>
          </tr>
          {{/each}}
        </tbody>
      </table>
    </div>
    {{/if}}

    {{#if fixApplied}}
    <div class="fix-section">
      <h2>\u2714 Fixes Applied</h2>
      {{#each fixSummary}}
      <div class="fix-item">\u2714 {{this}}</div>
      {{/each}}
    </div>
    {{/if}}

    <footer>
      Generated by lingo-doctor v0.1.0
    </footer>
  </div>
</body>
</html>`;

const template = Handlebars.compile(HTML_TEMPLATE);

export function generateHtmlReport(
  data: ReportData,
  outputPath: string
): void {
  const html = template({
    ...data,
    configDiagnostics: data.diagnostics.filter((d) => d.module === "config"),
    keyDiagnostics: data.diagnostics.filter((d) => d.module === "keys"),
  });

  fs.writeFileSync(outputPath, html);
  console.log(`\nHTML report saved to ${outputPath}`);
}
