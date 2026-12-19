import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

import app from '../app.js';
import env from '../config/env.js';
import { evaluateMathExpression } from '../services/toolService.js';
import { validateEmail, validatePassword, sanitizeTags, isValidObjectId } from '../utils/validators.js';
import { performWebSearch } from '../services/searchService.js';
import { buildSystemPrompt, pickFallbackProactiveQuestion } from '../services/aiService.js';
import { extractTextFromFile } from '../services/fileService.js';
import { cleanTextForSpeech, buildTtsSegments, synthesizeSpeechBuffer } from '../services/ttsService.js';
import { transcribeAudioBuffer } from '../services/sttService.js';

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
  const prevTavily = env.tavilyApiKey;
  const prevSerper = env.serperApiKey;
  env.tavilyApiKey = '';
  env.serperApiKey = '';
  try {
    const result = await performWebSearch('latest node release');
    assert.equal(result.configured, false);
    assert.equal(result.results.length, 0);
    assert.ok(result.error);
  } finally {
    env.tavilyApiKey = prevTavily;
    env.serperApiKey = prevSerper;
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

    const ttsUnauthRes = await fetch(`${baseUrl}/api/ai/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'হ্যালো জার্ভিস' }),
    });
    assert.equal(ttsUnauthRes.status, 401);

    const sttUnauthRes = await fetch(`${baseUrl}/api/ai/stt`, {
      method: 'POST',
    });
    assert.equal(sttUnauthRes.status, 401);

    const proactiveUnauthRes = await fetch(`${baseUrl}/api/ai/proactive-question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(proactiveUnauthRes.status, 401);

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

test('TTS service cleans markdown, tags Bangla/English segments, and chunks long text', async () => {
  const cleaned = cleanTextForSpeech('**হ্যালো** `world` [link](https://example.com) ```js\nconsole.log(1)\n```');
  assert.equal(cleaned.includes('**'), false);
  assert.equal(cleaned.includes('https://'), false);
  assert.match(cleaned, /হ্যালো/);

  const segments = buildTtsSegments('হ্যালো, কেমন আছেন? Hello JARVIS! ' + 'ক'.repeat(250), 'auto');
  assert.ok(segments.length >= 3);
  assert.equal(segments[0].lang, 'bn');
  assert.equal(segments[1].lang, 'en');
  assert.ok(segments.every((s) => s.text.length <= 180));

  const seenCalls = [];
  const { buffer, contentType } = await synthesizeSpeechBuffer(
    'হ্যালো জার্ভিস। Hello friend.',
    'auto',
    async (text, lang) => {
      seenCalls.push({ text, lang });
      return Buffer.from(`${lang}:`);
    }
  );
  assert.equal(contentType, 'audio/mpeg');
  assert.equal(buffer.toString(), 'bn:en:');
  assert.equal(seenCalls.length, 2);
});

test('STT service passes bilingual prompt, normalizes language, and validates empty buffer', async () => {
  await assert.rejects(
    () => transcribeAudioBuffer({ buffer: Buffer.alloc(0) }),
    /Audio recording is empty/
  );

  let capturedPayload = null;
  const mockClient = {
    audio: {
      transcriptions: {
        create: async (payload) => {
          capturedPayload = payload;
          return { text: 'হ্যালো নেক্সাস, কেমন আছো?' };
        },
      },
    },
  };

  const resAuto = await transcribeAudioBuffer(
    { buffer: Buffer.from('RIFFfakewav'), originalName: 'speech.wav', mimeType: 'audio/wav', lang: 'auto' },
    mockClient
  );
  assert.equal(resAuto.text, 'হ্যালো নেক্সাস, কেমন আছো?');
  assert.equal(resAuto.language, 'auto');
  assert.equal(capturedPayload.language, undefined);
  assert.match(capturedPayload.prompt, /Bangla/);

  const resBn = await transcribeAudioBuffer(
    { buffer: Buffer.from('RIFFfakewav'), originalName: 'speech.wav', mimeType: 'audio/wav', lang: 'bn-BD' },
    mockClient
  );
  assert.equal(resBn.language, 'bn');
  assert.equal(capturedPayload.language, 'bn');
});

test('Proactive idle-question selector avoids repeating previously asked questions', () => {
  const first = pickFallbackProactiveQuestion([]);
  assert.ok(first && first.length > 5);

  const seen = [first];
  for (let i = 0; i < 6; i += 1) {
    const next = pickFallbackProactiveQuestion(seen);
    assert.equal(seen.includes(next), false);
    seen.push(next);
  }
});
