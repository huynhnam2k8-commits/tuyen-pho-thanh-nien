import type { Item, PlainItem } from '../data/types';
import { vnd } from '../domain/money';

export const ItemList = ({ items }: { items: (PlainItem & Partial<Item>)[] }) => (
  <ul className="divide-y divide-line">
    {items.map((i, k) => (
      <li key={k} className="py-2"><div className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 flex-[1_1_8rem] [overflow-wrap:anywhere]">{i.name}</span><span className="num ml-auto font-semibold">{vnd(i.price)}<span className="font-normal text-ink-2">/{i.unit_label}</span></span></div>
        {!!i.warned?.length && <p className="mt-1 text-note font-semibold text-warn-ink">Có từ cần xem kỹ: {i.warned.join(', ')}{i.explanation && <span className="font-normal">. Đơn vị giải thích: {i.explanation}</span>}</p>}</li>
    ))}
  </ul>
);
