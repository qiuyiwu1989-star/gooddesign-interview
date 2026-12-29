import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const demo = process.env.INTERVIEW_MODE !== 'live';
const DATA = fileURLToPath(new URL(demo ? './.local/demo/' : './.local/live/', import.meta.url));
const LIMITS = {
  concurrent: Number(process.env.INTERVIEW_MAX_CONCURRENT || 3),
  daily: Number(process.env.INTERVIEW_DAILY_RUNS || 150),
  turns: Number(process.env.INTERVIEW_MAX_TURNS || 12),
  tokens: Number(process.env.INTERVIEW_SESSION_TOKENS || 800000),
};
export const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---------- 限额 ----------
const running = new Set();
let day = '',
  runsToday = 0;
export function acquire(sessionId) {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) {
    day = today;
    runsToday = 0;
  }
  if (running.has(sessionId)) return '这场访谈的上一轮还在分析，请稍候';
  if (running.size >= LIMITS.concurrent) return '同时进行的访谈较多，请一两分钟后再试';
  if (runsToday >= LIMITS.daily) return '今日访谈次数已达上限，请明天再试';
  running.add(sessionId);
  runsToday++;
  return null;
}
export function release(sessionId) {
  running.delete(sessionId);
}
export function sessionLimit(record) {
  if (!record) return null;
  if ((record.turns || []).length >= LIMITS.turns) return `这场访谈已进行 ${LIMITS.turns} 轮，请新开一场访谈`;
  if ((record.tokens || 0) >= LIMITS.tokens) return '这场访谈的模型用量已达上限，请新开一场访谈';
  return null;
}
export function runningCount() {
  return running.size;
}
export function todayRuns() {
  return day === new Date().toISOString().slice(0, 10) ? runsToday : 0;
}
export const limits = LIMITS;

// ---------- 会话存盘 ----------
const dir = () => path.join(DATA, 'sessions');
export async function loadSession(id) {
  if (!ID_RE.test(id || '')) return null;
  try {
    return JSON.parse(await readFile(path.join(dir(), id + '.json'), 'utf8'));
  } catch {
    return null;
  }
}
export async function saveSession(record) {
  await mkdir(dir(), { recursive: true, mode: 0o700 });
  record.updated = Date.now();
  const tmp = path.join(dir(), record.id + '.tmp');
  await writeFile(tmp, JSON.stringify(record), { mode: 0o600 });
  await rename(tmp, path.join(dir(), record.id + '.json'));
}
// 给前端：只返回企业看到的内容（不含系统提示、工具原始结果）
export function publicSession(record) {
  return {
    id: record.id,
    created: record.created,
    updated: record.updated,
    turns: (record.turns || []).map((t) => ({
      ts: t.ts,
      user: t.user,
      reply: t.reply || '',
      summary: t.summary || '',
      light: !!t.light,
      engagement: t.engagement || '',
      segments: t.segments || [],
      reportMode: t.reportMode || null,
      failed: t.failed || null,
      need: t.need || '',
      unknowns: t.unknowns || [],
      functions: t.functions || [],
      tokens: t.tokens || 0,
    })),
    limits: {
      turns: LIMITS.turns,
      turnsUsed: (record.turns || []).length,
      tokensUsed: record.tokens || 0,
      tokens: LIMITS.tokens,
    },
  };
}
