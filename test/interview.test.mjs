import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, cp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chooseOutputPolicy } from '../output-policy.mjs';
import { normalizeMcpUrl } from '../project-library.mjs';

async function start(t, live = false) {
  const temp = await mkdtemp(join(process.cwd(), '.local.test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await cp(process.cwd() + '/public', join(temp, 'public'), { recursive: true });
  for (const file of await import('node:fs/promises').then((fs) => fs.readdir('.'))) {
    if (file.endsWith('.mjs')) await cp(file, join(temp, file));
  }
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['--import', '../test/offline.mjs', 'server.mjs'], {
    cwd: temp,
    env: {
      PORT: String(port),
      INTERVIEW_MODE: live ? 'live' : 'demo',
      BAILIAN_API_KEY: 'fixture',
      BAILIAN_WORKSPACE_ID: 'fixture',
      MCP_TOKEN: 'fixture',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const end = once(child, 'exit');
      child.kill();
      await end;
    }
  });
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('startup failed');
    }),
  ]);
  const get = (path) => fetch(base + path);
  const post = (data, origin = base) =>
    fetch(base + '/api/chat', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  const chat = async (data) => {
    const r = await post(data);
    assert.equal(r.status, 200);
    const events = (await r.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.equal(events.at(-1).type, 'done');
    return events;
  };
  return { get, post, chat };
}

test('two turns, report updates and history', async (t) => {
  const { get, chat } = await start(t);
  const first = await chat({ text: '装夹时间太长' });
  const sessionId = first[0].id;
  const last = await chat({ text: '找工具要十分钟', sessionId });
  assert.equal(last[0].id, sessionId);
  assert.ok(last.find((x) => x.type === 'answer_segments').segments.some((s) => s.text.includes('找工具')));
  const saved = await (await get('/api/session?id=' + sessionId)).json();
  assert.equal(saved.turns.length, 2);
  assert.equal(saved.messages, undefined);
});
test('local boundaries and secret isolation', async (t) => {
  const { get, post } = await start(t);
  assert.deepEqual(await (await get('/api/config')).json(), { demo: true });
  assert.equal((await post({ text: 'hello' }, 'https://example.org')).status, 403);
  assert.equal((await post({ text: ' ' })).status, 400);
  assert.equal((await get('/.env')).status, 404);
  assert.equal((await get('/api/session?id=unknown')).status, 404);
  assert.equal((await get('/api/tts?id=introduction')).status, 400);
});
test('live adapter uses Flash 1017, with simulated provider', async (t) => {
  const { chat } = await start(t, true);
  const events = await chat({ text: '你好' });
  assert.equal(events.at(-1).reply, '请先说说想解决的企业难题。');
});
test('sparse input and project library boundary', () => {
  assert.equal(chooseOutputPolicy().mode, 'brief');
  assert.throws(() => normalizeMcpUrl('https://example.org/'));
});
