import type { ReactNode } from 'react';

/** Bộ hiển thị Markdown giới hạn: tiêu đề, đậm, nghiêng, danh sách, bảng. Không nhận HTML, không có liên kết. */
function inline(s: string, find: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((p, i) => (p.startsWith('**') ? <b key={i} className="font-semibold">{mark(p.slice(2, -2), find)}</b> : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <i key={i}>{mark(p.slice(1, -1), find)}</i> : <span key={i}>{mark(p, find)}</span>));
}
function mark(s: string, find: string): ReactNode {
  const f = find.trim().toLocaleLowerCase('vi');
  if (f.length < 2) return s;
  const out: ReactNode[] = []; let at = 0;
  for (let i = s.toLocaleLowerCase('vi').indexOf(f); i >= 0; i = s.toLocaleLowerCase('vi').indexOf(f, at)) { out.push(s.slice(at, i), <mark key={i} className="bg-sun text-ink">{s.slice(i, i + f.length)}</mark>); at = i + f.length; }
  return [...out, s.slice(at)];
}
export const slug = (s: string) => 'm-' + s.normalize('NFD').replace(/[\u0300-\u036f*]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export interface Head { id: string; text: string; level: 1 | 2 }
const headOf = (line: string): Head | null => { const t = line.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim(); if (/^CHƯƠNG\s/i.test(t)) return { id: slug(t), text: t, level: 1 }; if (/^Điều \d+/.test(t) && /^(\*\*|#)/.test(line.trim())) return { id: slug(t), text: t, level: 2 }; return null; };
export const headings = (md: string) => md.split('\n').map(headOf).filter((h): h is Head => !!h);

export function Markdown({ md, find = '' }: { md: string; find?: string }) {
  const lines = md.replace(/\r/g, '').split('\n'), out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim();
    if (!t) continue;
    const h = headOf(raw);
    if (h) { out.push(h.level === 1 ? <h2 key={i} id={h.id} className="scroll-mt-4 pt-5 text-lg font-extrabold">{mark(h.text, find)}</h2> : <h3 key={i} id={h.id} className="scroll-mt-4 pt-3 font-semibold">{mark(h.text, find)}</h3>); continue; }
    if (t.startsWith('#')) { out.push(<h2 key={i} className="pt-4 text-lg font-semibold">{inline(t.replace(/^#+\s*/, ''), find)}</h2>); continue; }
    if (t.startsWith('|')) {
      const rows: string[][] = [];
      for (; lines[i]?.trim().startsWith('|'); i++) if (!/^\|[\s:|-]+\|$/.test(lines[i].trim())) rows.push(lines[i].trim().slice(1, -1).split('|').map((c) => c.trim()));
      i--;
      out.push(<div key={i} className="overflow-x-auto"><table className="w-full min-w-[34rem] border-collapse text-sm"><thead><tr>{rows[0].map((c, k) => <th key={k} className="border border-line bg-sky p-2 text-left font-semibold">{inline(c, find)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className="border border-line p-2 align-top">{inline(c, find)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    const li = raw.match(/^(\s*)(\d+\.|[-•])\s+(.*)$/);
    if (li) { out.push(<p key={i} className={`flex gap-2 ${li[1].length ? 'pl-7' : ''}`}><span aria-hidden={li[2] === '-'} className="num shrink-0">{li[2] === '-' ? '•' : li[2]}</span><span className="min-w-0">{inline(li[3], find)}</span></p>); continue; }
    out.push(<p key={i}>{inline(t, find)}</p>);
  }
  return <div className="space-y-2 [overflow-wrap:anywhere]">{out}</div>;
}
