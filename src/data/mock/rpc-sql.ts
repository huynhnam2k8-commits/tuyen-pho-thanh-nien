// Dựng câu lệnh gọi hàm SQL đúng cách PostgREST làm: tham số JSON đổi sang kiểu khai trong hàm.
// Dùng chung cho bài thử, máy chủ thử và bản xem thử chạy trong trình duyệt.
export interface Sig { fn: string; args: { n: string; t: string }[]; set: boolean }

export const SIGS_SQL = `
  select p.proname as fn, p.proretset as set,
    coalesce((select json_agg(json_build_object('n', x.n, 't', format_type(x.t, null)) order by x.i)
      from unnest(p.proargnames, coalesce(p.proallargtypes, p.proargtypes::oid[]), coalesce(p.proargmodes, array_fill('i'::"char", array[cardinality(p.proargtypes::oid[])]))) with ordinality as x(n, t, m, i)
      where x.m in ('i', 'b')), '[]') as args
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1`;

export function callSql(sig: Sig, given: Record<string, unknown>): string {
  const used = sig.args.filter((a) => given[a.n] !== undefined);
  const unknown = Object.keys(given).find((k) => given[k] !== undefined && !sig.args.some((a) => a.n === k));
  if (unknown) throw new Error(`Hàm ${sig.fn} không có tham số ${unknown}`);
  const from = used.length ? `json_to_record($1::json) as a(${used.map((a) => `${a.n} ${a.t}`).join(', ')}), ` : '';
  const call = `public.${sig.fn}(${used.map((a) => `${a.n} => a.${a.n}`).join(', ')})`;
  return sig.set ? `select coalesce(json_agg(to_json(r)), '[]') as out from ${from}lateral ${call} r` : `select to_json(r) as out from ${from}lateral ${call} r`;
}
