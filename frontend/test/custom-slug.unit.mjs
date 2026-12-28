import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadCustomSlugModule() {
  const filePath = new URL('../src/lib/custom-slug.ts', import.meta.url);
  const source = fs.readFileSync(filePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const testModule = { exports: {} };
  vm.runInNewContext(compiled, {
    module: testModule,
    exports: testModule.exports,
    process,
    encodeURIComponent,
  });

  return testModule.exports;
}

const { sanitizeSlugInput, validateCustomSlug } = loadCustomSlugModule();

test('allows empty custom slug so system can auto-generate', () => {
  const result = validateCustomSlug('');
  assert.equal(result.valid, true);
  assert.equal(result.reasonCode, 'EMPTY');
});

test('rejects slugs shorter than 3 or longer than 32 characters', () => {
  const tooShort = validateCustomSlug('ab');
  assert.equal(tooShort.valid, false);
  assert.equal(tooShort.reasonCode, 'INVALID_FORMAT');

  const tooLong = validateCustomSlug('a'.repeat(33));
  assert.equal(tooLong.valid, false);
  assert.equal(tooLong.reasonCode, 'INVALID_FORMAT');

  const minBound = validateCustomSlug('abc');
  assert.equal(minBound.valid, true);

  const maxBound = validateCustomSlug('a'.repeat(32));
  assert.equal(maxBound.valid, true);
});

test('rejects reserved system routes and forbidden keywords', () => {
  for (const reserved of ['admin', 'ADMIN', 'login', 'api', 'tools', 'url-shortener']) {
    const result = validateCustomSlug(reserved);
    assert.equal(result.valid, false);
    assert.equal(result.reasonCode, 'FORBIDDEN_WORD');
  }

  for (const bad of ['my-phishing-link', 'scam-offer', 'free-malware']) {
    const result = validateCustomSlug(bad);
    assert.equal(result.valid, false);
    assert.equal(result.reasonCode, 'FORBIDDEN_WORD');
  }
});

test('sanitizes input to lowercase alphanumeric, dash, and underscore within 32 chars', () => {
  const sanitized = sanitizeSlugInput('  Promo_2026!@# $%^&*()' + 'x'.repeat(30));
  assert.equal(sanitized.length, 32);
  assert.match(sanitized, /^[a-z0-9-_]{1,32}$/);
});
