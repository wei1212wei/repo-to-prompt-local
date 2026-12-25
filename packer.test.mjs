import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldIgnorePath,
  redactSecrets,
  estimateTokens,
  packFilesToPrompt
} from './packer.js';

test('shouldIgnorePath skips node_modules, .git, lockfiles, and binaries while keeping source files', () => {
  assert.equal(shouldIgnorePath('app/node_modules/lodash/index.js'), true);
  assert.equal(shouldIgnorePath('.git/HEAD'), true);
  assert.equal(shouldIgnorePath('package-lock.json'), true);
  assert.equal(shouldIgnorePath('assets/logo.png'), true);
  assert.equal(shouldIgnorePath('src/index.ts'), false);
  assert.equal(shouldIgnorePath('.env.example'), false);
});

test('redactSecrets strips API keys, GitHub tokens, JWTs, and .env secrets cleanly', () => {
  const dirty = [
    'OPENAI_API_KEY=sk-proj-1234567890abcdefghij',
    'GITHUB_TOKEN=ghp_1234567890abcdefghij123456',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123456',
    'DATABASE_URL="postgres://admin:supersecret@db.local/prod"'
  ].join('\n');

  const res = redactSecrets(dirty);
  assert.ok(res.redactedCount >= 4, `expected >=4 redactions, got ${res.redactedCount}`);
  assert.ok(!res.text.includes('sk-proj-1234567890abcdefghij'));
  assert.ok(!res.text.includes('ghp_1234567890abcdefghij123456'));
  assert.ok(!res.text.includes('supersecret'));
});

test('packFilesToPrompt builds XML and Markdown contexts with accurate counts and redaction', () => {
  const files = [
    { path: 'src/app.js', content: 'export const x = 42;', included: true },
    { path: '.env', content: 'API_KEY=sk-ant-abcdef1234567890xyz', included: true },
    { path: 'ignored.js', content: 'console.log("skip");', included: false }
  ];

  const xml = packFilesToPrompt(files, { format: 'xml', enableRedaction: true });
  assert.equal(xml.fileCount, 2);
  assert.ok(xml.totalRedactions >= 1);
  assert.ok(xml.output.includes('<file path="src/app.js">'));
  assert.ok(!xml.output.includes('ignored.js'));
  assert.ok(!xml.output.includes('sk-ant-abcdef1234567890xyz'));
  assert.ok(xml.totalTokens > 20);

  const md = packFilesToPrompt(files, { format: 'md', enableRedaction: true });
  assert.ok(md.output.includes('### `src/app.js`'));
  assert.ok(estimateTokens(md.output) > 20);
});
