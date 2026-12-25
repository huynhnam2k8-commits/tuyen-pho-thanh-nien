import { beforeEach, expect, test } from 'vitest';
import { AppError } from '../../src/data/errors';
import { outbox } from '../../src/data/outbox';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } }); });

test('rớt mạng, quá tải, hết phiên thì giữ; bị từ chối dứt khoát thì bỏ và báo; gửi được thì xóa', async () => {
  const answer: Record<string, string> = { a: 'NETWORK', b: 'BUYER_CLOSED', c: '', d: 'BUSY', e: 'SESSION_EXPIRED' };
  const box = outbox<{ k: string }>('tptn-thu', (x) => x.k, async (x) => { if (answer[x.k]) throw new AppError(answer[x.k]); });
  for (const k of 'abcde') box.add({ k });
  expect((await box.flush()).map((e) => (e as AppError).code)).toEqual(['BUYER_CLOSED']);
  expect(box.get().map((x) => x.k)).toEqual(['a', 'd', 'e']);
  for (const k of 'ade') answer[k] = '';
  expect(await box.flush()).toEqual([]); expect(kept.has('tptn-thu')).toBe(false);
});
test('việc thêm vào trong lúc đang gửi không bị mất, hai lần gửi chồng nhau không gửi trùng', async () => {
  const sent: string[] = [];
  const box = outbox<{ k: string }>('tptn-thu', (x) => x.k, async (x) => { sent.push(x.k); await new Promise((r) => setTimeout(r, 5)); if (x.k === '1') box.add({ k: '3' }); });
  box.add({ k: '1' }); box.add({ k: '2' });
  await Promise.all([box.flush(), box.flush()]);
  expect(sent).toEqual(['1', '2']); expect(box.get()).toEqual([{ k: '3' }]);
});
