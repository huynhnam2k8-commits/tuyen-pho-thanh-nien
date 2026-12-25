// Sinh kiểu tham số các hàm từ cơ sở dữ liệu thử: node scripts/sinh-kieu.mjs [tên cơ sở dữ liệu]
import { writeFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.TPTN_TEST_DB ?? 'postgres://postgres@127.0.0.1:5544/postgres';
const db = new pg.Client(url.replace(/\/[^/]*$/, '/' + (process.argv[2] ?? 'tptn_quyen')));
await db.connect();
const { rows } = await db.query(`
  select p.proname as fn, p.pronargs as n, p.pronargdefaults as d, p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname not like 'svc\\_%' order by 1`);
await db.end();
const ts = (t) => ({ boolean: 'boolean', smallint: 'number', integer: 'number', bigint: 'number', jsonb: 'unknown', 'uuid[]': 'string[]', 'text[]': 'string[]', 'smallint[]': 'number[]' })[t] ?? 'string';
const out = rows.map((r) => `  ${r.fn}: { ${Array.from({ length: r.n }, (_, i) => `${r.names[i]}${i >= r.n - r.d ? '?' : ''}: ${ts(r.types[i])}${ts(r.types[i]) === 'unknown' ? '' : ' | null'}`).join('; ')} };`);
writeFileSync(new URL('../src/data/rpc-args.gen.ts', import.meta.url), `// Tệp sinh tự động từ cơ sở dữ liệu bằng scripts/sinh-kieu.mjs. Đừng sửa tay.\nexport interface RpcArgs {\n${out.join('\n')}\n}\n`);
console.log(rows.length + ' hàm');
