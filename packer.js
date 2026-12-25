// Repo2Prompt Local — pure deterministic codebase filter, secret redactor,
// token estimator, and XML / Markdown prompt packer (100% browser-local, MIT).

export const DEFAULT_IGNORE_DIRS = new Set([
  'node_modules', '.git', '.next', '.nuxt', '.svelte-kit', '.venv', 'venv', '__pycache__',
  'dist', 'build', 'out', 'coverage', 'target', '.cache', '.turbo', '.idea', '.vscode'
]);

export const DEFAULT_IGNORE_FILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'poetry.lock', 'Cargo.lock', '.DS_Store'
]);

export const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.svgz', '.pdf', '.zip', '.tar', '.gz',
  '.7z', '.exe', '.dll', '.so', '.dylib', '.wasm', '.mp3', '.mp4', '.mov', '.avi', '.woff', '.woff2',
  '.ttf', '.otf', '.eot', '.sqlite', '.db', '.pyc', '.class', '.jar'
]);

const SECRET_RULES = [
  { name: 'Private Key Block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, rep: '[REDACTED_PRIVATE_KEY]' },
  { name: 'OpenAI/Anthropic Key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/g, rep: '[REDACTED_API_KEY]' },
  { name: 'GitHub Token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, rep: '[REDACTED_GITHUB_TOKEN]' },
  { name: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/g, rep: '[REDACTED_AWS_KEY]' },
  { name: 'Bearer Token', re: /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi, rep: '$1[REDACTED_BEARER]' },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, rep: '[REDACTED_JWT]' },
  {
    name: 'Env Secret Assignment',
    re: /^(\s*(?:[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|DATABASE_URL)[A-Z0-9_]*)\s*=\s*)(['"]?)([^\s'"#\r\n]{6,})\2/gm,
    rep: '$1$2[REDACTED_ENV_SECRET]$2'
  }
];

export function shouldIgnorePath(relPath = '') {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm) return true;
  const parts = norm.split('/');
  const fileName = parts[parts.length - 1];

  for (let i = 0; i < parts.length - 1; i++) {
    if (DEFAULT_IGNORE_DIRS.has(parts[i])) return true;
  }
  if (DEFAULT_IGNORE_FILES.has(fileName)) return true;

  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx > 0) {
    const ext = fileName.slice(dotIdx).toLowerCase();
    if (BINARY_EXTS.has(ext)) return true;
  }
  return false;
}

export function redactSecrets(text = '') {
  let out = String(text || '');
  let redactedCount = 0;
  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    const matches = out.match(rule.re);
    if (matches && matches.length) {
      redactedCount += matches.length;
      out = out.replace(rule.re, rule.rep);
    }
  }
  return { text: out, redactedCount };
}

export function estimateTokens(text = '') {
  const str = String(text || '');
  if (!str) return 0;
  const cjk = (str.match(/[\u3000-\u303F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g) || []).length;
  const syms = (str.match(/[{}[\]()=;:<>./\\+\-*&|!@#$%^~`,"\x27]/g) || []).length;
  const nonCjk = Math.max(str.length - cjk, 0);
  return Math.max(1, Math.round(nonCjk / 4.0 + syms * 0.18 + cjk * 1.45));
}

export function buildDirectoryTree(paths = []) {
  const sorted = [...paths].map((p) => String(p).replace(/\\/g, '/')).sort();
  return sorted.map((p) => `- ${p}`).join('\n');
}

export function packFilesToPrompt(files = [], {
  format = 'xml',
  enableRedaction = true,
  includeTree = true,
  instruction = 'Review this codebase and answer my question below with concrete file paths and minimal diffs.'
} = {}) {
  const selected = files.filter((f) => f && f.included !== false);
  let totalRedactions = 0;
  const processed = selected.map((f) => {
    const raw = String(f.content ?? '');
    const res = enableRedaction ? redactSecrets(raw) : { text: raw, redactedCount: 0 };
    totalRedactions += res.redactedCount;
    return {
      path: String(f.path || 'untitled.txt').replace(/\\/g, '/'),
      content: res.text,
      tokens: estimateTokens(res.text),
      redactedCount: res.redactedCount
    };
  });

  const tree = buildDirectoryTree(processed.map((f) => f.path));
  let output = '';

  if (format === 'xml') {
    const blocks = processed.map((f) =>
      `  <file path="${escapeXmlAttr(f.path)}">\n${f.content}\n  </file>`
    );
    output = [
      '<codebase_context>',
      instruction ? `  <instruction>${escapeXmlText(instruction)}</instruction>` : '',
      includeTree ? `  <directory_tree>\n${tree}\n  </directory_tree>` : '',
      '  <files>',
      ...blocks,
      '  </files>',
      '</codebase_context>'
    ].filter(Boolean).join('\n');
  } else {
    const blocks = processed.map((f) => `### \`${f.path}\`\n\`\`\`\n${f.content}\n\`\`\``);
    output = [
      instruction ? `${instruction}\n` : '',
      includeTree ? `## File Tree\n${tree}\n` : '',
      '## Files\n',
      blocks.join('\n\n')
    ].filter(Boolean).join('\n');
  }

  const totalTokens = estimateTokens(output);
  return {
    output,
    fileCount: processed.length,
    totalTokens,
    totalRedactions,
    sonnetInputCostUsd: round4((totalTokens / 1_000_000) * 3.0),
    flashInputCostUsd: round4((totalTokens / 1_000_000) * 0.15)
  };
}

function escapeXmlAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function round4(n) {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}
