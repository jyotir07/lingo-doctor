#!/usr/bin/env node

import { createRequire } from "node:module";
import { Command, Option } from "commander";
import { run } from "./runner.js";

// package.json sits outside rootDir, so it can't be imported; require it at runtime instead.
const { version } = createRequire(import.meta.url)("../package.json") as {
  version: string;
};

const program = new Command();

program
  .name("lingo-doctor")
  .description(
    "Diagnose the health of your Lingo.dev i18n setup and get an actionable score"
  )
  .version(version)
  .option("--fix", "Auto-resolve safe issues", false)
  .addOption(
    new Option("--output <format>", "Output format")
      .choices(["terminal", "html"])
      .default("terminal")
  )
  .option("--config <path>", "Path to i18n.json config file", "./i18n.json")
  .action(async (options) => {
    await run({
      fix: options.fix,
      output: options.output as "terminal" | "html",
      config: options.config,
    });
  });

program.parse();
