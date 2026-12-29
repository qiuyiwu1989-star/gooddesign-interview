// Offline walkthrough. Nothing here represents evidence from the live archive.
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { saveSession, loadSession, acquire, release, sessionLimit } from './hosted.mjs';

export const demoCatalog = {
  projects: [
    '快换夹具',
    '机床换型',
    '柔性装配线',
    '自动检测设备',
    '智能搬运机器人',
    '仓储物流系统',
    '便携医疗设备',
    '模块化座椅',
    '风力发电机',
    '农业采摘设备',
    '新能源汽车',
    '自动包装机',
  ].map((name, i) => ({ id: 'demo-' + i, name: '示例 · ' + name })),
  methods: [{ id: 'demo-method', name: '示例 · 流程分解', category: '分析' }],
};

export async function demoChat({ text, sessionId }, res, json) {
  if (typeof text !== 'string' || !text.trim() || text.length > 6000)
    return json(res, 400, { error: '请输入 1 到 6000 字' });
  const id = sessionId || randomUUID();
  const refused = acquire(id);
  if (refused) return json(res, 409, { error: refused });
  try {
    const r = sessionId ? await loadSession(id) : { id, created: Date.now(), turns: [] };
    if (!r) return json(res, 404, { error: '演示访谈不存在，请新开一场' });
    if (sessionLimit(r)) return json(res, 429, { error: sessionLimit(r) });
    const first = r.turns.length === 0;
    const reply = first
      ? '这是离线演示。请回忆最近一次发生这个问题的情形，哪个环节最耗时？'
      : '下一步可以记录一次完整过程，比较等待和实际操作各占多少时间。怎样判断改进有效？';
    const need = (first ? text : r.turns[0].user).trim().slice(0, 120);
    const segments = [
      { section: '现状与问题', topic: '企业自述', text: '本地演示记录，未经独立核实。\n' + need },
      { section: '风险与待确认', topic: '需要追问', text: reply },
    ];
    if (!first)
      segments.push({
        section: '落地路径',
        topic: '小范围验证',
        text:
          '补充描述：' +
          text.trim().slice(0, 160) +
          '\n演示建议：选一个工位记录操作步骤、等待时间与返工次数，每次只改变一个条件，再核对效果。',
      });
    const turn = {
      ts: Date.now(),
      user: text.trim(),
      reply,
      need,
      segments,
      summary: '离线演示 · 访谈纪要',
      reportMode: first ? 'brief' : 'partial',
    };
    const send = (type, data = {}) => res.write(JSON.stringify({ type, ...data }) + '\n');
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    send('session', { id });
    send('work_started', { text: '离线演示 · 不调用模型或项目库' });
    await delay(250);
    send('association', {
      need,
      routes: [{ function: '拆解作业流程', projects: demoCatalog.projects.slice(0, 2) }],
      unknowns: ['最耗时的环节'],
    });
    await delay(400);
    r.turns.push(turn);
    await saveSession(r);
    send('answer_reply', { text: reply });
    send('answer_segments', turn);
    send('done', { reply });
    res.end();
  } finally {
    release(id);
  }
}
