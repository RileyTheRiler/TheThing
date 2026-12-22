#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HTML_ROOT = 'Reference/HTML';
const ACTIVE_DIRS = [
  'Unity/Project/Assets',
  'Unity/Project/Packages',
  'Unity/Tools',
  'Unity/Reference',
  `${HTML_ROOT}/src`,
  `${HTML_ROOT}/tests`,
  'scripts',
  '.github/workflows',
];

const ACTIVE_FILES = [
  'index.html',
  'package.json',
  'vite.config.ts',
  'vitest.config.ts',
  'playwright.config.ts',
  'tsconfig.json',
  'tsconfig.sim.json',
].map(file => `${HTML_ROOT}/${file}`);

const ACTIVE_EXTENSIONS = new Set([
  '.cs',
  '.asmdef',
  '.ps1',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.html',
  '.css',
  '.json',
  '.yml',
  '.yaml',
]);

const SKIP_PATHS = new Set([
  'scripts/check-zero-spend.mjs',
]);

const SECRET_PATTERNS = [
  { label: 'OpenAI API key', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { label: 'Anthropic API key', regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { label: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { label: 'Groq API key', regex: /\bgsk_[A-Za-z0-9]{20,}\b/g },
  { label: 'xAI API key', regex: /\bxai-[A-Za-z0-9]{20,}\b/g },
  { label: 'Replicate API token', regex: /\br8_[A-Za-z0-9]{20,}\b/g },
  { label: 'Stripe live key', regex: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/g },
];

const PAID_ENDPOINT_PATTERNS = [
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  'api.replicate.com',
  'api.elevenlabs.io',
  'api.stability.ai',
  'api.meshy.ai',
  'fal.run',
  'api.runwayml.com',
  'api.suno.ai',
];

const PAID_SDK_PACKAGES = new Set([
  'openai',
  '@anthropic-ai/sdk',
  '@google/genai',
  '@google/generative-ai',
  'replicate',
  'elevenlabs',
  '@elevenlabs/elevenlabs-js',
  '@fal-ai/client',
]);

function normalizePath(p) {
  return p.split(path.sep).join('/');
}

function collectFiles(rootDir) {
  const results = [];

  for (const relFile of ACTIVE_FILES) {
    const abs = path.join(rootDir, relFile);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      results.push(relFile);
    }
  }

  function walk(relDir) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const rel = normalizePath(path.join(relDir, entry.name));
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
          continue;
        }
        walk(rel);
      } else if (entry.isFile()) {
        if (SKIP_PATHS.has(rel)) continue;
        if (ACTIVE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
          results.push(rel);
        }
      }
    }
  }

  for (const dir of ACTIVE_DIRS) {
    walk(dir);
  }

  return results.sort();
}

export function runZeroSpendAudit(rootDir = process.cwd()) {
  const errors = [];
  const files = collectFiles(rootDir);

  for (const rel of files) {
    const abs = path.join(rootDir, rel);
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      for (const { label, regex } of SECRET_PATTERNS) {
        regex.lastIndex = 0;
        if (regex.test(line)) {
          errors.push(`${rel}:${lineNo} — detected ${label}`);
        }
      }
      const lower = line.toLowerCase();
      for (const domain of PAID_ENDPOINT_PATTERNS) {
        if (lower.includes(domain)) {
          errors.push(`${rel}:${lineNo} — forbidden paid API endpoint (${domain})`);
        }
      }
    });
  }

  const pkgPath = path.join(rootDir, HTML_ROOT, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      const deps = pkg[section] ?? {};
      for (const dep of Object.keys(deps)) {
        if (PAID_SDK_PACKAGES.has(dep)) {
          errors.push(`${HTML_ROOT}/package.json — forbidden paid AI/media SDK in ${section}: ${dep}`);
        }
      }
    }
  }

  try {
    const tracked = execFileSync('git', ['ls-files'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).split(/\r?\n/).filter(Boolean);

    for (const file of tracked) {
      const base = path.basename(file);
      if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
        errors.push(`${file} — committed .env secret file is forbidden`);
      }
    }
  } catch {
    // Non-git environment fallback: skip git ls-files check.
  }

  return { checkedFiles: files.length, errors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { checkedFiles, errors } = runZeroSpendAudit(process.cwd());
  if (errors.length > 0) {
    console.error(`Zero-spend audit FAILED (${errors.length} issue(s) across ${checkedFiles} active files):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`Zero-spend audit PASS (${checkedFiles} active files checked, $0 paid APIs/keys).`);
}
