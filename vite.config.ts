import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import site from './site.json' with { type: 'json' };
import { LUNAR } from './src/domain/holiday.ts';
import { seasonOf } from './src/domain/season.ts';

/** Chạy trước khi trang hiện: chọn phông để đầu trang không chớp từ vàng sang màu ngày lễ (giờ Việt Nam là UTC+7), và giấu nút Đăng nhập trên khung chờ khi máy đã đăng nhập. */
const early = `try{localStorage["tptn-auth"]&&(document.documentElement.dataset.vao=1)}catch{}document.documentElement.dataset.phong=(${seasonOf})(new Date(Date.now()+252e5).toISOString().slice(0,10),${JSON.stringify(LUNAR)})[0]`;
/** Trang người mua không tải phong.css cho nhẹ, chỉ lấy từ đó màu đầu trang và màu nền của từng mùa */
const hues = () => readFileSync(new URL('./src/ui/phong.css', import.meta.url), 'utf8').match(/^:root\[data-phong="[\w-]+"\] \{.*$/gm)!.map((l) => `${l.split(' ')[0]}{${l.match(/--(sky|head|head-ink): [^;]+;/g)?.join('') ?? ''}}`).join('');
const phong: Plugin = { name: 'tptn-phong', transformIndexHtml: { order: 'post', handler: (_, { path }) => [{ tag: 'script', children: early, injectTo: 'head' as const }, ...(path === '/index.html' ? [] : [{ tag: 'style', children: hues(), injectTo: 'head' as const }])] } };

/** GitHub Pages không đặt được tiêu đề HTTP nên chính sách nội dung nằm trong trang, chỉ ở bản phát hành. */
const csp = (supabase: string, key: string, demo: boolean): Plugin => ({
  name: 'tptn-csp',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { path }) => {
      const ws = supabase.replace(/^http/, 'ws');
      const rule = [
        "default-src 'self'", `script-src 'self' 'sha256-${createHash('sha256').update(early).digest('base64')}'${demo ? " 'wasm-unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
        `img-src 'self' blob: data: ${supabase}`, `connect-src 'self' ${supabase} ${ws}`, "worker-src 'self' blob:",
        "object-src 'none'", "base-uri 'self'", "form-action 'self'",
      ].join('; ').replace(/ +/g, ' ');
      // Nối sẵn tới máy chủ dữ liệu; som.js hỏi lịch bán cho khách trong lúc ứng dụng còn đang tải
      const links = supabase && !demo ? `\n    <link rel="preconnect" href="${supabase}" crossorigin>${path === '/index.html' ? `\n    <script async fetchpriority="high" src="${site.base}som.js" data-url="${supabase}" data-key="${key}" data-base="${site.base}"></script>` : ''}` : '';
      return html.replace(/<meta charset="utf-8"\s*\/?>/, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${rule}">${links}`);
    },
  },
});

/** Trang hay được mở thẳng từ ngoài phải là tệp thật để GitHub trả mã 200 (mục 15.4). */
const PAGES = ['xe/1', 'xe/2', 'xe/3', 'xe/4', 'xe/5', 'xe/6', 'noi-quy', 'quy-trinh', 'quyen-rieng-tu', 'dang-nhap', 'kich-hoat', 'xin-mo-tai-khoan'];
const realPages = (): Plugin => {
  let out = '';
  return {
    name: 'tptn-pages',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    closeBundle: () => {
      for (const p of PAGES) { mkdirSync(`${out}/${p}`, { recursive: true }); copyFileSync(`${out}/index.html`, `${out}/${p}/index.html`); }
      copyFileSync(`${out}/index.html`, `${out}/404.html`);
    },
  };
};

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // Bản phát hành nối vào dự án chạy thật ghi ở site.json, trừ khi có biến riêng. Chạy thử ở máy thì không bao giờ tự nối vào đó.
  if (command === 'build' && mode === 'production' && !env.VITE_SUPABASE_URL) {
    process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL = site.supabaseUrl;
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY = site.supabaseKey;
  }
  const demo = mode === 'demo';
  const base = demo ? './' : site.base;
  return {
    base,
    plugins: [
      react(), tailwind(), phong, csp(env.VITE_SUPABASE_URL ?? '', env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '', demo), realPages(),
      VitePWA({
        disable: demo,
        registerType: 'prompt',
        injectRegister: null,
        includeAssets: ['apple-touch-icon.png'],
        manifest: {
          id: base, start_url: base, scope: base, lang: 'vi',
          name: 'Tuyến phố Thanh niên', short_name: 'TPTN',
          description: 'Đăng ký và quản lý gian hàng Tuyến phố Thanh niên',
          display: 'standalone', theme_color: '#FFD02E', background_color: '#F1F8FF',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          cacheId: 'tptn',
          globPatterns: ['**/*.{js,css,woff2,png}', 'index.html'],
          // Phần của BQL và thư viện Excel không tải sẵn cho mọi người, ai mở mới lưu
          globIgnores: ['**/xe/**', '**/m/**', '404.html', 'assets/{bql,browser,AskAccount,m}-*'],
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [new RegExp(`^${base}m/`)],
          // Tranh nền: mỗi mùa một bộ, máy chỉ giữ bộ đã dùng
          runtimeCaching: [{ urlPattern: new RegExp(`${base}assets/.+\\.(js|svg)$`), handler: 'CacheFirst', options: { cacheName: 'tptn-ma-nguon', expiration: { maxEntries: 60 } } }],
        },
      }),
    ],
    build: {
      target: 'es2022',
      // Tranh nền không nhúng vào CSS, để mỗi ngày chỉ tải đúng bộ của ngày đó. Hạt bay nhỏ xíu thì nhúng
      assetsInlineLimit: (file) => (/[\\/]phong[\\/](?!hat-)/.test(file) ? false : undefined),
      modulePreload: { polyfill: false },
      manifest: !demo,
      outDir: demo ? 'dist-demo' : 'dist',
      rolldownOptions: { input: demo ? 'index.html' : { index: 'index.html', m: 'm/index.html' } },
    },
    server: { port: 5173 },
    test: { include: ['tests/unit/**/*.test.ts', 'tests/db/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 120_000, fileParallelism: false },
  };
});
