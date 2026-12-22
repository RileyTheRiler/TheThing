#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runZeroSpendAudit } from './check-zero-spend.mjs';

const DOC_LINE_LIMITS = [
  { file: 'NOW.md', maxExclusive: 50 },
  { file: 'AGENTS.md', maxExclusive: 40 },
];

const INTEGRATION_PATHS = [
  /^(NOW|AGENTS)\.md$/,
  /^\.github\/workflows\//,
  /^scripts\//,
  /^Unity\/Tools\//,
  /^Unity\/Project\/(Packages|ProjectSettings)\//,
  /^Unity\/Project\/Assets\/Rose\/(Editor|EditTests|PlayTests)(\/|\.meta$)/,
  /^(Reference\/HTML\/)?tests\/e2e\//,
  /^notes\/integrator\.md$/,
  /\.py$/i,
  /^src\/(systems|core|audio|entities)\//,
  /^web\//,
];

const SYSTEMS_PATHS = [
  /^Unity\/Project\/Assets\/Rose\/(Public|Simulation|Persistence)(\/|\.meta$)/,
  /^Unity\/Reference\//,
  /^(Reference\/HTML\/)?(src|tests)\/sim\//,
];

const PRESENTATION_PATHS = [
  /^Unity\/Project\/Assets\/(Rose\/(Shell|Presentation)|Resources)(\/|\.meta$)/,
  /^(Reference\/HTML\/)?(src\/ui\/|index\.html$)/,
];

const ROLE_RULES = {
  claude: {
    label: 'Claude (Systems & Simulation)',
    branchMatch: (b) => /^(claude|sim)\//i.test(b) || /^feat\/.*-sim$/i.test(b),
    forbidden: [...PRESENTATION_PATHS, ...INTEGRATION_PATHS, /^notes\/chatgpt\.md$/],
  },
  chatgpt: {
    label: 'ChatGPT (Unity presentation and controls)',
    branchMatch: (b) => /^(codex|ui)\//i.test(b) || /^feat\/.*-ui$/i.test(b),
    forbidden: [...SYSTEMS_PATHS, ...INTEGRATION_PATHS, /^notes\/claude\.md$/],
  },
};

function parseArgs(argv) {
  const args = { branch: process.env.GITHUB_HEAD_REF || '', base: '', files: null };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--branch' && argv[i + 1]) args.branch = argv[++i];
    else if (token === '--base' && argv[i + 1]) args.base = argv[++i];
    else if (token === '--files' && argv[i + 1]) {
      args.files = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return args;
}

function getChangedFiles(rootDir, baseRef) {
  if (!baseRef) return [];
  const diffRange = `${baseRef}...HEAD`;
  const out = execFileSync('git', ['diff', '--name-only', diffRange], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function detectRole(branch) {
  for (const [key, rule] of Object.entries(ROLE_RULES)) {
    if (rule.branchMatch(branch)) return { key, ...rule };
  }
  return null;
}

export function runGuardrails(rootDir, options = {}) {
  const errors = [];
  const warnings = [];

  // 1. Doc line limits
  for (const { file, maxExclusive } of DOC_LINE_LIMITS) {
    const abs = path.join(rootDir, file);
    if (!fs.existsSync(abs)) {
      errors.push(`Missing required doc: ${file}`);
      continue;
    }
    const raw = fs.readFileSync(abs, 'utf8');
    const lineCount = raw === '' ? 0 : raw.replace(/\r?\n$/, '').split(/\r?\n/).length;
    if (lineCount >= maxExclusive) {
      errors.push(`${file} has ${lineCount} lines (must be strictly under ${maxExclusive}).`);
    }
  }

  // 2. Stray scratch directory check
  const simTmp = path.join(rootDir, 'Reference', 'HTML', 'tests', 'sim', '_tmp');
  if (fs.existsSync(simTmp)) {
    errors.push('Remove stray scratch folder Reference/HTML/tests/sim/_tmp/ before committing.');
  }

  // 3. Zero-spend audit
  const zeroSpend = runZeroSpendAudit(rootDir);
  for (const err of zeroSpend.errors) {
    errors.push(`zero-spend: ${err}`);
  }

  // 4. Role ownership boundary checks (when branch + changed files are available)
  const branch = options.branch || '';
  let changedFiles = options.files;
  if (!changedFiles && options.base) {
    try {
      changedFiles = getChangedFiles(rootDir, options.base);
    } catch (err) {
      errors.push(`Failed to diff against base '${options.base}': ${err.message}`);
      changedFiles = [];
    }
  }
  changedFiles = changedFiles ?? [];

  if (branch && changedFiles.length > 0) {
    const role = detectRole(branch);
    if (role) {
      for (const file of changedFiles) {
        const normalized = file.replace(/\\/g, '/');
        if (role.forbidden.some((re) => re.test(normalized))) {
          errors.push(`Ownership violation on '${branch}' (${role.label}): cannot modify '${normalized}'.`);
        }
      }
    } else {
      const touchesSim = changedFiles.some(file => SYSTEMS_PATHS.some(rule => rule.test(file)));
      const touchesUi = changedFiles.some(file => PRESENTATION_PATHS.some(rule => rule.test(file)));
      if (touchesSim && touchesUi) {
        warnings.push(`Branch '${branch}' touches both simulation and presentation. Verify intentional integration.`);
      }
    }
  }

  return {
    checkedFiles: zeroSpend.checkedFiles,
    changedFilesCount: changedFiles.length,
    errors,
    warnings,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const result = runGuardrails(process.cwd(), args);

  for (const warn of result.warnings) {
    console.warn(`WARN: ${warn}`);
  }
  if (result.errors.length > 0) {
    console.error(`PR guardrails FAILED (${result.errors.length} issue(s)):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `PR guardrails PASS (${result.checkedFiles} active files audited, ${result.changedFilesCount} changed files checked).`,
  );
}
