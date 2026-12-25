import { useParams } from 'react-router';
import { useRpc, Load } from '../../app/query';
import { hmDay } from '../../domain/time';
import { LinkButton, Screen } from '../../ui/kit';
import { Cart } from '../../ui/Cart';
import { Bits } from '../../ui/Scene';
import { slotText } from '../chung/chung';

/** Khoảnh khắc đáng nhớ: xe lăn vào chỗ rồi chuyển từ xám sang xanh lá, dưới 900ms; sau lưng là hạt bay của mùa. Bấm là bỏ qua */
export function Component() {
  const { id = '' } = useParams();
  const q = useRpc('get_order', { p_order: id });
  return (
    <Screen title="Đã gửi đăng ký" back="/">
      <Load q={q}>{(o) => (
        <div className="mx-auto max-w-md space-y-5 pt-4 text-center" onClick={(e) => e.currentTarget.getAnimations({ subtree: true }).forEach((a) => a.finish())}>
          <div className="relative overflow-hidden rounded-card bg-card px-4 pt-6 pb-0">
            <div className="gio" aria-hidden><Bits /></div>
            <div className="relative flex justify-center gap-2 [--vong:-4turn] [--xa:-110vw]">{o.bookings.filter((b) => b.active).slice(0, 3).map((b) => <div key={b.id} className="roll-in relative h-32 w-36"><Cart n={b.cart} state="free" className="absolute inset-0 m-auto h-28" /><Cart n={b.cart} state="taken" className="bloom absolute inset-0 m-auto h-28" /></div>)}</div>
            <div className="-mx-4 h-8 bg-road"><div className="relative top-3.5 mx-3 h-1 bg-[repeating-linear-gradient(90deg,var(--card)_0_16px,transparent_16px_30px)]" /></div>
          </div>
          <div><p className="text-title font-extrabold">Số thứ tự {o.queue_no}</p><p className="mt-1 [text-wrap:balance]">{o.bookings.length === 1 ? slotText(o.bookings[0]) : `${o.bookings.filter((b) => b.active).length} lượt`}. Đã nộp minh chứng, chờ BQL duyệt.</p><p className="mt-2 font-semibold">{o.published ? 'BQL duyệt xong sẽ báo ngay trên web.' : `BQL sẽ công bố lúc ${hmDay(o.week.publish_at)}.`}</p></div>
          <div className="space-y-2"><LinkButton wide to="/dang-ky">Đăng ký thêm buổi khác</LinkButton><LinkButton wide look="plain" to="/don">Xem đơn của tôi</LinkButton></div>
        </div>
      )}</Load>
    </Screen>
  );
}
