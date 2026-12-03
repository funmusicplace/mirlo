import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { ESLint } from "eslint";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: "string", default: "HEAD" },
    fix: { type: "boolean", default: false },
  },
});

const LINTABLE = /\.[cm]?[jt]sx?$/;
const RATCHETED_RULES = new Set(["complexity", "max-params"]);

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });

const root = git("rev-parse", "--show-toplevel").trim();
process.chdir(root);
const mergeBase = git("merge-base", options.base, "HEAD").trim();

const lines = (output) => output.split("\n").filter(Boolean);

const listFiles = () => {
  if (positionals.length) {
    return positionals.map((file) =>
      path.relative(root, path.resolve(file)).split(path.sep).join("/")
    );
  }
  return [
    ...lines(git("diff", "--name-only", "--diff-filter=ACMR", mergeBase)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ];
};

const readBase = (file) => {
  try {
    return git("show", `${mergeBase}:${file}`);
  } catch {
    return null;
  }
};

const changedLines = (file) => {
  const changed = new Set();
  const diff = git("diff", "-U0", "--no-color", "--no-ext-diff", mergeBase, "--", file);
  for (const [, start, count = "1"] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    for (let i = 0; i < Number(count); i++) changed.add(Number(start) + i);
  }
  return changed;
};

const measure = (message) => {
  const [subject] = message.message.split(". Maximum allowed");
  const [, name, value] = subject.match(/^(.*\D)(\d+)\)?$/);
  return [name, Number(value)];
};

const gotWorse = (message, baseMessages) => {
  const [name, value] = measure(message);
  const before = baseMessages
    .filter((m) => m.ruleId === message.ruleId && measure(m)[0] === name)
    .map((m) => measure(m)[1]);
  return before.length === 0 || value > Math.max(...before);
};

let fixableLines = new Set();
const fixer = new ESLint({
  fix: options.fix && ((message) => fixableLines.has(message.line)),
});
const checker = new ESLint();

const lintFile = async (file) => {
  const base = readBase(file);
  let source = readFileSync(file, "utf8");
  const allLines = () => new Set(source.split("\n").map((_, i) => i + 1));
  const changed = () => (base === null ? allLines() : changedLines(file));

  if (options.fix) {
    fixableLines = changed();
    const [fixed] = await fixer.lintText(source, { filePath: file });
    if (fixed.output !== undefined) {
      writeFileSync(file, fixed.output);
      source = fixed.output;
    }
  }

  const [result] = await checker.lintText(source, { filePath: file });
  const touched = changed();
  const needsBase = result.messages.some(
    (m) => RATCHETED_RULES.has(m.ruleId) && !touched.has(m.line)
  );
  const baseMessages =
    needsBase && base !== null
      ? (await checker.lintText(base, { filePath: file }))[0].messages
      : [];

  const messages = result.messages.filter(
    (m) =>
      m.fatal ||
      touched.has(m.line) ||
      (RATCHETED_RULES.has(m.ruleId) && gotWorse(m, baseMessages))
  );
  const count = (severity, fixable) =>
    messages.filter((m) => m.severity === severity && (!fixable || m.fix)).length;

  return {
    ...result,
    messages,
    suppressedMessages: [],
    errorCount: count(2),
    fatalErrorCount: messages.filter((m) => m.fatal).length,
    warningCount: count(1),
    fixableErrorCount: count(2, true),
    fixableWarningCount: count(1, true),
  };
};

const results = [];
for (const file of listFiles()) {
  if (!LINTABLE.test(file) || (await checker.isPathIgnored(file))) continue;
  results.push(await lintFile(file));
}

const formatter = await checker.loadFormatter("stylish");
const output = await formatter.format(results);
if (output) console.log(output);
process.exitCode = results.some((r) => r.errorCount > 0) ? 1 : 0;
