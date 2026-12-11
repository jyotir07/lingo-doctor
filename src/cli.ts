#!/usr/bin/env node

import { Command, Option } from "commander";
import { run } from "./runner.js";

const program = new Command();

program
  .name("lingo-doctor")
  .description(
    "Diagnose the health of your Lingo.dev i18n setup and get an actionable score"
  )
  .version("0.1.0")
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
