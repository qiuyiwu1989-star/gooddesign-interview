import { toolData } from './catalog.mjs';
import { groupAnswerDirections } from './public/answer-layout.js';

// Accessed means the requested archive was actually returned, not expert approval.
export function registerProjectRead(verified, name, args, result) {
  if (name !== 'inno_read_project' || result?.isError || !args?.project_id) return false;
  let data;
  try {
    data = toolData(result);
  } catch {
    return false;
  }
  const section = args.section || 'overview';
  const matches =
    section === 'overview'
      ? data.project?.id === args.project_id
      : section === 'records' &&
        Array.isArray(data.data) &&
        data.data.some((r) => r.project_id === args.project_id);
  if (matches) verified.add(args.project_id);
  return !!matches;
}
const normalized = (text) =>
  String(text || '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
export function attachProjectReferences(segments, projects, verified) {
  const available = projects.filter((p) => verified.has(p.id));
  // 好设计馆托管（2026-11-26）：带要点标题的增量段落不再按“方向一/二”拆合，原样保留 topic/change
  if (segments.length && segments.every((s) => typeof s.topic === 'string' && s.topic)) {
    return segments.map((s) => {
      const text = normalized(s.text);
      const own = available.filter((p) => (s.project_ids || []).includes(p.id));
      const explicit = available.filter((p) => {
        const name = normalized(p.name);
        return name.length >= 4 && text.includes(name);
      });
      return {
        text: s.text,
        topic: s.topic,
        change: s.change,
        section: s.section,
        projects: [...new Map([...own, ...explicit].map((p) => [p.id, p])).values()],
      };
    });
  }
  return groupAnswerDirections(
    segments.map((s) => ({
      text: s.text,
      projects: available.filter((p) => (s.project_ids || []).includes(p.id)),
    })),
  ).map((segment) => {
    const text = normalized(segment.text);
    const explicit = available.filter((p) => {
      const name = normalized(p.name);
      return name.length >= 4 && text.includes(name);
    });
    return {
      ...segment,
      projects: [...new Map([...segment.projects, ...explicit].map((p) => [p.id, p])).values()],
    };
  });
}
