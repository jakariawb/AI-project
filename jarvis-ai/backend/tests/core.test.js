import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

import app from '../app.js';
import { evaluateMathExpression } from '../services/toolService.js';
import { validateEmail, validatePassword, sanitizeTags, isValidObjectId } from '../utils/validators.js';
import { performWebSearch } from '../services/searchService.js';
import { buildSystemPrompt } from '../services/aiService.js';
import { extractTextFromFile } from '../services/fileService.js';

const startEphemeralServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

test('Safe math evaluator handles arithmetic and blocks arbitrary code', () => {
  assert.equal(evaluateMathExpression('(42 * 18) + sqrt(625)'), 781);
  assert.equal(Math.round(evaluateMathExpression('2 ^ 10')), 1024);
  assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
  assert.throws(() => evaluateMathExpression('process.exit(1)'), /Unexpected|Unknown/);
});

test('Validators enforce email, password strength, ObjectId, and tags', () => {
  assert.equal(validateEmail('user@example.com'), true);
  assert.equal(validateEmail('invalid-email'), false);

  assert.equal(validatePassword('short1').valid, false);
  assert.equal(validatePassword('onlyletters').valid, false);
  assert.equal(validatePassword('SecurePass1').valid, true);

  assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
  assert.equal(isValidObjectId('not-an-id'), false);

  assert.deepEqual(sanitizeTags([' React ', 'node', 'react', '']), ['react', 'node']);
});

test('Web search returns unconfigured cleanly instead of fabricating results', async () => {
  const result = await performWebSearch('latest node release');
  if (!result.configured) {
    assert.equal(result.results.length, 0);
    assert.ok(result.error);
  } else {
    assert.ok(Array.isArray(result.results));
  }
});

test('buildSystemPrompt includes user profile, approved memories, and safety rules', () => {
  const prompt = buildSystemPrompt(
    {
      name: 'Jakaria',
      preferredLanguage: 'English',
      assistantSettings: { personality: 'technical', customInstructions: 'Use TypeScript.' },
    },
    [{ memoryType: 'project', content: 'Building JARVIS AI workspace' }]
  );

  assert.match(prompt, /Jakaria/);
  assert.match(prompt, /Building JARVIS AI workspace/);
  assert.match(prompt, /Use TypeScript\./);
  assert.match(prompt, /Never claim you searched the web/);
});

test('extractTextFromFile extracts UTF-8 text from txt files', async () => {
  const tmpFile = path.join(os.tmpdir(), `jarvis-test-${Date.now()}.txt`);
  await fs.writeFile(tmpFile, 'JARVIS diagnostic log\nStatus: OK', 'utf8');
  try {
    const extracted = await extractTextFromFile(tmpFile, 'diag.txt', 'text/plain');
    assert.equal(extracted, 'JARVIS diagnostic log\nStatus: OK');
  } finally {
    await fs.unlink(tmpFile);
  }
});

test('Express API health, protected routes, validation, and 404 handling', async () => {
  const { server, baseUrl } = await startEphemeralServer();
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.service, 'J.A.R.V.I.S. AI Backend');

    const protectedPaths = [
      '/api/auth/me',
      '/api/conversations',
      '/api/memories',
      '/api/tasks',
      '/api/notes',
      '/api/files',
      '/api/settings',
    ];

    for (const p of protectedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${p}`);
    }

    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'bad', password: '123' }),
    });
    assert.equal(badReg.status, 400);

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
