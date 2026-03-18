# 🩺 lingo-doctor — Project Plan

An npm CLI tool that diagnoses the health of your Lingo.dev i18n setup and gives you an actionable score.

---

## Core Concept

Run `npx lingo-doctor` in any project and it diagnoses the health of your entire Lingo.dev setup — like `npm doctor` but specifically for your i18n/localization layer.

---

## Core Diagnostic Modules

### 1. Config & Setup Validation
- Does `lingo.config.json` exist?
- Is the config schema valid (correct fields, no typos)?
- Are source and target locales defined?
- Is Lingo CLI installed and what version?
- Are environment variables (API key) present — warn if missing but don't fail
- Is the locale folder structure matching the config?

### 2. Missing / Dead Translation Keys
- Keys present in source locale but missing in target locales
- Keys defined in locale files but never used anywhere in code (dead keys)
- Empty or null values in any locale file
- Mismatched key count between locales
- Nested key inconsistencies (key is object in one locale, string in another)

---

## `--fix` Flag (Safe Fixes Only)

Safe means **non-destructive** — it never deletes or overwrites existing content.

**What gets auto-fixed:**
- Auto-fill missing keys using Lingo pseudotranslator (no API key needed)
- Create missing locale files with empty structure
- Fix malformed config schema issues
- Add missing environment variable placeholders to `.env.example`

**What does NOT get auto-fixed (too risky):**
- Dead keys — flagged only, user deletes manually
- Actual translation quality issues

> **Note:** The Lingo pseudotranslator is instant, free, and requires no API key — making the `--fix` flag fully accessible to everyone.

---

## Output

### Terminal Output

```bash
npx lingo-doctor

🩺 Running Lingo diagnostics...

Config & Setup
  ✅ lingo.config.json found
  ✅ Schema valid
  ❌ LINGO_API_KEY missing in .env
  ✅ CLI installed (v2.1.0)

Translation Keys
  ⚠️  8 keys missing in fr.json
  ⚠️  3 keys missing in de.json
  🔴 5 dead keys detected
  ✅ No empty values found

─────────────────────────────
i18n Health Score: 67/100 (C)
Run --fix to auto-resolve 4 safe issues
```

### HTML Report
- Full breakdown of every issue with file paths and line numbers
- Visual score gauge (like a speedometer)
- Color coded per module (green / yellow / red)
- Timestamp + project name in header
- Exportable and shareable — great for team leads

---

## Scoring Breakdown

| Module | Points |
|---|---|
| Config & Setup health | 20 pts |
| Translation coverage | 40 pts |
| Dead keys & code cleanliness | 40 pts |
| **Total** | **100 pts** |

Letter grades: **A** (90–100) · **B** (75–89) · **C** (60–74) · **D** (40–59) · **F** (below 40)

---

## CLI Commands

| Command | Description |
|---|---|
| `npx lingo-doctor` | Full diagnosis with score |
| `npx lingo-doctor --fix` | Diagnose + auto-resolve safe issues |
| `npx lingo-doctor --output html` | Generate HTML report |
| `npx lingo-doctor --config ./path` | Custom config file path |

---

## Folder Structure

```
lingo-doctor/
├── src/
│   ├── cli.ts              # Entry point, Commander.js setup
│   ├── runner.ts           # Orchestrates all checks
│   ├── checks/
│   │   ├── config.ts       # Config validation logic
│   │   └── keys.ts         # Missing/dead key detection
│   ├── fix/
│   │   └── safeFixes.ts    # --fix logic
│   ├── report/
│   │   ├── terminal.ts     # Chalk/Ora terminal output
│   │   └── html.ts         # HTML report generator
│   └── scorer.ts           # Calculates final score
├── package.json
└── README.md
```

---

## Tech Stack

| Tool | Purpose |
|---|---|
| TypeScript | Type safety for parsing locale files |
| Commander.js | CLI arguments (`--fix`, `--output`, `--config`) |
| Chalk + Ora | Beautiful terminal output and spinners |
| Lingo.dev Compiler | Pseudotranslator for safe fixes (free, no API key) |
| Handlebars / HTML template | HTML report generation |

---

## API Keys

- **Core diagnostics** — completely free, no API key needed
- **`--fix` flag** — uses Lingo pseudotranslator (free) or the free Hobby plan (10,000 words/month)
- **Optional** — users can bring their own LLM key (OpenAI, Anthropic, Groq, etc.) for higher quality fixes via Lingo Compiler

---

## Why This Scores Well

| Judging Criteria | Why lingo-doctor wins |
|---|---|
| Execution & effort (40 pts) | Modular diagnostic system shows real engineering depth |
| Presentation & socials (20 pts) | Terminal output + HTML report = great demo video material |
| Originality & real-world utility (40 pts) | No one has built a dedicated health checker for Lingo — every team using it would actually run this |
