export type Wish = { id: string; unitId: string; sessionId: string; preferredCarts: number[]; flexible: boolean; seq: number };
export type Slot = { sessionId: string; cartId: number };
export type Placement = { wishId: string; slot: Slot | null; reason: '' | 'SESSION_FULL' | 'WEEK_FULL' | 'LIMIT' | 'SESSION_LOCKED' };

export function proposeAssignment(input: {
  sessions: string[];                                 // theo thứ tự thời gian
  carts: number[];
  blocked: Set<string>;                               // 'sessionId|cartId' đã có đơn vị, xe sửa, buổi khóa
  lockedSessions: Set<string>;
  existing: { unitId: string; sessionId: string }[];  // chỗ đơn vị đã có trong tuần
  wishes: Wish[];
  maxPerSession: number; maxPerWeek: number | null;
  order: 'first_come' | 'balanced';
}): Placement[] {
  const taken = new Set(input.blocked);
  const own = new Map<string, number>();              // số chỗ đang có, theo 'đơn vị' và 'đơn vị|buổi'
  const count = (u: string, s?: string) => own.get(s ? `${u}|${s}` : u) ?? 0;
  const add = (u: string, s: string) => { own.set(u, count(u) + 1); own.set(`${u}|${s}`, count(u, s) + 1); };
  for (const x of input.existing) add(x.unitId, x.sessionId);
  const left = [...input.wishes];
  const out: Placement[] = [];
  while (left.length) {
    // balanced: đơn vị đang có ít buổi hơn được xét trước; bằng nhau thì ai đăng ký trước xét trước
    left.sort((a, b) => (input.order === 'balanced' ? count(a.unitId) - count(b.unitId) : 0) || a.seq - b.seq);
    const w = left.shift()!;
    const at = input.sessions.indexOf(w.sessionId);
    const tryOrder = w.flexible
      ? input.sessions.map((s, i) => ({ s, i })).sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at) || a.i - b.i).map(x => x.s)
      : [w.sessionId];
    let slot: Slot | null = null;
    let reason: Placement['reason'] = w.flexible ? 'WEEK_FULL' : 'SESSION_FULL';
    if (input.maxPerWeek !== null && count(w.unitId) >= input.maxPerWeek) reason = 'LIMIT';
    else for (const s of tryOrder) {
      if (input.lockedSessions.has(s)) { if (!w.flexible) reason = 'SESSION_LOCKED'; continue; }
      if (count(w.unitId, s) >= input.maxPerSession) { if (!w.flexible) reason = 'LIMIT'; continue; }
      const carts = [...w.preferredCarts, ...input.carts.filter(c => !w.preferredCarts.includes(c))];
      const c = carts.find(c => !taken.has(`${s}|${c}`));
      if (c !== undefined) { slot = { sessionId: s, cartId: c }; break; }
    }
    if (slot) { taken.add(`${slot.sessionId}|${slot.cartId}`); add(w.unitId, slot.sessionId); reason = ''; }
    out.push({ wishId: w.id, slot, reason });
  }
  return out;
}
