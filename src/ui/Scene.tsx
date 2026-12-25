import { useEffect, useState } from 'react';
import { now } from '../data/clock';
import { seasonOf } from '../domain/season';
import { isoDay } from '../domain/time';

/** Tranh theo mùa và ngày lễ dưới mái hiên. Trang mở qua nửa đêm vẫn tự đổi. */
export function Scene() {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const [name, wish] = seasonOf(isoDay(now()));
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.phong = name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--head').trim());
  }, [name]);
  return <div className="scene">{wish && <p>{wish}</p>}</div>;
}
