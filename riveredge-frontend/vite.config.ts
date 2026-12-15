import { defineConfig, normalizePath, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import fs from 'node:fs'
import path from 'node:path'
import type { ProxyOptions } from 'vite'
import viteCompression from 'vite-plugin-compression'
import { visualizer } from 'rollup-plugin-visualizer'
import { localeChunksPlugin } from './scripts/viteLocaleChunks'

// 主入口配置
// 统一使用 SaaS 模式
// 单体部署本质上就是只有 src，没有新建其他租户应用

// src 目录路径（src 目录）
const srcPath = resolve(__dirname, 'src')
/** Windows 上别名替换需统一为正斜杠，否则 `@/…` 经 alias 后混用 `\\` 与 `/` 可能导致 Rollup 无法解析 */
const srcRootPosix = normalizePath(srcPath)
const frontendRoot = __dirname

function resolvePkg(name: string): string {
  // Windows 上 alias replacement 必须用正斜杠，否则 Rollup 在 junction 真实路径下无法解析 bare import
  return normalizePath(resolve(frontendRoot, 'node_modules', name))
}

const patchedAntdInputNumberPath = normalizePath(
  resolve(frontendRoot, 'src/components/uni-input-number/patchedAntdInputNumber.tsx'),
)

/** antd 桶文件用相对路径导出 InputNumber，别名拦不住。开发预构建与正式打包都改到补丁。 */
function isAntdInputNumberBarrel(importer: string | undefined): boolean {
  if (!importer) return false
  const id = importer.replace(/\\/g, '/')
  return id.endsWith('/antd/es/index.js') || id.endsWith('/antd/lib/index.js')
}

function patchAntdInputNumberPlugin(): Plugin {
  return {
    name: 'patch-antd-input-number',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './input-number' && isAntdInputNumberBarrel(importer)) {
        return patchedAntdInputNumberPath
      }
      return null
    },
  }
}

/**
 * antd6 Drawer 已弃用 width/height，改用 size。
 * @ant-design/pro-layout / pro-form / pro-flow 仍向 Drawer 传 width，开发态会刷控制台警告。
 */
function patchProComponentsDrawerWidthPlugin(): Plugin {
  const targets = [
    '/@ant-design/pro-layout/es/components/SiderMenu/index.js',
    '/@ant-design/pro-layout/es/components/SettingDrawer/index.js',
    '/@ant-design/pro-layout/es/components/Help/ProHelpDrawer.js',
    '/@ant-design/pro-form/es/layouts/DrawerForm/index.js',
    '/@ant-design/pro-flow/es/Inspector/index.js',
  ]
  return {
    name: 'patch-pro-components-drawer-width',
    enforce: 'pre',
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/')
      if (!targets.some((t) => normalizedId.includes(t))) return null
      if (!/\bwidth\s*:/.test(code)) return null
      // 仅替换传给 Drawer 的尺寸字段；CSS 里的 width: 48 / 100% 等保持不动
      let next = code
      next = next.replace(/\bwidth:\s*siderWidth\b/g, 'size: siderWidth')
      next = next.replace(/\bwidth:\s*drawerWidth\b/g, 'size: drawerWidth')
      // pro-flow Inspector：`width: width`（变量名同为 width）
      if (normalizedId.includes('/pro-flow/')) {
        next = next.replace(/(\bopen:\s*open,\s*\n\s*onClose:\s*onClose,\s*\n\s*)width:\s*width\b/, '$1size: width')
        next = next.replace(/\bwidth:\s*width,/g, 'size: width,')
      }
      next = next.replace(/\bwidth:\s*300\b/g, 'size: 300')
      next = next.replace(/\bwidth:\s*720\b/g, 'size: 720')
      if (next === code) return null
      return { code: next, map: null }
    },
  }
}


/** Safari < 16.4 不支持 (?<!#) 负向回顾；Univer engine-formula 模块初始化时会 new RegExp 抛错。 */
function fixUniverSafariLookbehindPlugin(): Plugin {
  let outDir = '';
  const patch = (code: string) => code.replace(/\(\(\?\<!#\)\.\)\*/g, '[^\\]]*?');
  return {
    name: 'fix-univer-safari-lookbehind',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      outDir = path.isAbsolute(config.build.outDir)
        ? config.build.outDir
        : path.resolve(config.root, config.build.outDir);
    },
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/');
      if (!normalizedId.includes('@univerjs/') || !code.includes('(?<!#)')) {
        return null;
      }
      const patched = patch(code);
      if (patched === code) return null;
      return { code: patched, map: null };
    },
    generateBundle(_outputOptions, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk' || !item.code.includes('(?<!#)')) continue;
        item.code = patch(item.code);
      }
    },
    closeBundle() {
      const assetsDir = path.join(outDir, 'assets');
      if (!fs.existsSync(assetsDir)) return;
      for (const name of fs.readdirSync(assetsDir)) {
        if (!name.endsWith('.js')) continue;
        const fp = path.join(assetsDir, name);
        const code = fs.readFileSync(fp, 'utf8');
        if (!code.includes('(?<!#)')) continue;
        const patched = patch(code);
        if (patched !== code) fs.writeFileSync(fp, patched, 'utf8');
      }
    },
  };
}

export default defineConfig({
  base: '/',
  // ⚠️ 优化：设置根目录为src目录，因为index.html在src目录下
  root: srcPath, // src目录
  publicDir: resolve(__dirname, 'static'),
  assetsInclude: ['**/*.wasm'],
  // 服务器配置 - 优化稳定性
  server: {
    // 使用 0.0.0.0 监听所有接口，确保 localhost 和 127.0.0.1 均可访问
    // （Windows 上 localhost 可能解析为 IPv6 ::1，仅绑定 127.0.0.1 会导致 localhost 无法连接）
    host: process.env.VITE_HOST || '0.0.0.0',
    port: parseInt(process.env.VITE_PORT || '8100', 10), // 从环境变量读取前端端口
    strictPort: false, // 如果端口被占用，自动寻找下一个可用端口
    open: false, // 不自动打开浏览器
    cors: true, // 启用CORS
    // Vite 默认放行 localhost 与所有 IP；本地自定义域名时设 VITE_ALLOWED_HOSTS=dev.example.com,.local
    ...(process.env.VITE_ALLOWED_HOSTS
      ? {
          allowedHosts: process.env.VITE_ALLOWED_HOSTS.split(',')
            .map((h) => h.trim())
            .filter(Boolean),
        }
      : {}),
    // ⚠️ 稳定性优化：代理配置（关键修复：添加错误处理，防止后端重启导致前端崩溃）
    proxy: {
      '/api': {
        // 后端服务地址从环境变量读取
        target: process.env.VITE_API_TARGET || `http://${process.env.VITE_BACKEND_HOST || '127.0.0.1'}:${process.env.VITE_BACKEND_PORT || '8200'}`,
        changeOrigin: true,
        secure: false,
        // ⚠️ 关键修复：增加超时时间，防止后端重启时连接超时
        timeout: 600000, // 主数据/单据 sync-from-source 可能较慢，与前端 timeoutMs 对齐
        ws: true, // 支持 WebSocket
        // 后端重启时必须立刻结束响应，否则浏览器 fetch 会一直挂到 proxy timeout（最长 120s）表现为页面转圈
        configure: (proxy, _options) => {
          proxy.on('error', (err, _req, res) => {
            console.warn('⚠️ 代理错误（后端可能正在重启）:', err.message);
            if (!res || res.writableEnded || res.headersSent) return;
            try {
              res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(
                JSON.stringify({
                  detail: '后端暂时不可用（可能正在重启），请稍后重试',
                }),
              );
            } catch {
              // 忽略二次写响应失败
            }
          });
          proxy.on('proxyReq', (proxyReq, _req, _res) => {
            proxyReq.setTimeout(600000);
          });
          // 同步 NDJSON 进度流不可缓冲，否则前端一直停在「正在处理…」
          proxy.on('proxyRes', (proxyRes, _req, res) => {
            const contentType = String(proxyRes.headers['content-type'] || '');
            if (
              contentType.includes('application/x-ndjson') ||
              contentType.includes('text/event-stream')
            ) {
              res.setHeader('Cache-Control', 'no-cache, no-transform');
              res.setHeader('X-Accel-Buffering', 'no');
              delete proxyRes.headers['content-encoding'];
              delete proxyRes.headers['content-length'];
            }
          });
        },
      } as ProxyOptions,
      // 实时推送 python-socketio（与后端 REALTIME_BACKEND=socketio 同源路径）
      '/socket.io': {
        target: process.env.VITE_API_TARGET || `http://${process.env.VITE_BACKEND_HOST || '127.0.0.1'}:${process.env.VITE_BACKEND_PORT || '8200'}`,
        changeOrigin: true,
        secure: false,
        ws: true,
      } as ProxyOptions,
      '/static/client-packages': {
        target: process.env.VITE_API_TARGET || `http://${process.env.VITE_BACKEND_HOST || '127.0.0.1'}:${process.env.VITE_BACKEND_PORT || '8200'}`,
        changeOrigin: true,
        secure: false,
      } as ProxyOptions,
      '/static/client-updates': {
        target: process.env.VITE_API_TARGET || `http://${process.env.VITE_BACKEND_HOST || '127.0.0.1'}:${process.env.VITE_BACKEND_PORT || '8200'}`,
        changeOrigin: true,
        secure: false,
      } as ProxyOptions,
      // 积木报表代理，使其感觉上是“融合”在同一个域名下（与 /api 同一后端目标）
      '/jeecg-boot': {
        target: process.env.VITE_API_TARGET || `http://${process.env.VITE_BACKEND_HOST || '127.0.0.1'}:${process.env.VITE_BACKEND_PORT || '8200'}`,
        changeOrigin: true,
        secure: false,
      } as ProxyOptions,
    },
    hmr: {
      overlay: true,
      // ⚠️ 稳定性优化：增加 HMR 超时时间
      timeout: 30000, // 增加超时时间到 30 秒
    },
    watch: {
      // Windows 默认用原生 ReadDirectoryChangesW，禁止轮询：chokidar polling
      // 会把杀毒/索引扫过的 mtime 误判成「源码变了」，整页 reload（日志里反复
      // `[vite] page reload stores/userPreferenceStore.ts`）。仅在 WSL/网络盘/Docker
      // 等原生监听失效时显式打开：VITE_USE_POLLING=1 或 CHOKIDAR_USEPOLLING=1
      ignored: [
        '**/node_modules/**',
        '**/.git/**',
        '**/dist/**',
        '**/.vite/**',
        '**/build/**',
        '**/coverage/**',
        '**/*.log',
        '**/*.tmp',
        '**/startlogs/**',
        '**/logs/**',
        '**/.DS_Store',
        '**/Thumbs.db',
        '**/package-lock.json',
        '**/yarn.lock',
        '**/pnpm-lock.yaml',
        '**/.env.local',
        '**/.env.*.local',
        // ⚠️ 关键修复：忽略后端目录，防止前端服务监听后端文件变化导致崩溃
        '**/riveredge-backend/**',
        '**/backend/**',
        '**/venv*/**',
        '**/__pycache__/**',
        '**/*.py',
        '**/*.pyc',
        '**/*.pyo',
        '**/*.sqlite',
        '**/*.sqlite3',
        '**/*.db',
        // 忽略 IDE 和编辑器文件
        '**/.vscode/**',
        '**/.idea/**',
        '**/*.swp',
        '**/*.swo',
        '**/*~',
        // 忽略 macOS 文件
        '**/.fseventsd/**',
        '**/.DocumentRevisions-V100/**',
        '**/.TemporaryItems/**',
        '**/.Trashes/**',
        // 忽略 Windows 系统文件
        '**/desktop.ini',
        '**/Desktop.ini',
        '**/Thumbs.db',
        '**/$RECYCLE.BIN/**',
        '**/*.stackdump',
        // ⚠️ 额外保护：忽略项目根目录下的后端目录
        '../../riveredge-backend/**',
        '../../../riveredge-backend/**',
        '**/../riveredge-backend/**',
        // 忽略其他可能变化的文件
        '**/migrations/**',
        '**/*.lock',
        '**/uv.lock',
        '**/Pipfile.lock',
        '**/poetry.lock',
        // 忽略测试文件
        '**/tests/**',
        '**/test/**',
        '**/*.test.{js,ts,jsx,tsx}',
        '**/*.spec.{js,ts,jsx,tsx}',
        // 忽略构建产物
        '**/*.map',
        '**/*.min.js',
        '**/*.min.css',
      ],
      usePolling: process.env.VITE_USE_POLLING === '1' || process.env.CHOKIDAR_USEPOLLING === '1',
      atomic: true,
    },
  },
  // 构建配置 - 优化性能
  build: {
    // 输出到项目根目录的 dist，与面板/Caddy 期望的 riveredge-frontend/dist 一致
    // root 为 src/，outDir 在上一级，需显式清空
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    // 单块告警阈值（KB），拆分后各块仍可能较大
    chunkSizeWarningLimit: 800,
    // 关闭构建末尾对每个 chunk 再算 gzip/brotli 体积（大仓可省数十秒；体积仍可看 visualizer）
    reportCompressedSize: false,
    // 生产环境配置
    // sourcemap 常开：生产偶发渲染崩溃（如 Minified React error #300）需要真实
    // 组件栈才能定位；.map 只被 DevTools 按需拉取，不影响用户加载性能，
    // 体积代价由 build.web.sh 预压缩与 dist 上传承担
    sourcemap: true,
    minify: process.env.NODE_ENV === 'production' ? 'esbuild' : false, // 生产环境使用esbuild压缩，速度更快
    // 刷新关键路径：只预加载主 vendor。默认会把 SystemRoutes 下全部 lazy 依赖
    // （pages-system / Univer / three / charts…）一并 modulepreload，F5 可达 ~40MB。
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => {
          const base = dep.split('/').pop() || '';
          // 主包形如 vendor-<hash>.js；排除 vendor-univerjs / vendor-three 等按需栈
          if (!/^vendor-[A-Za-z0-9_-]+\.js$/.test(base)) return false;
          return !/^vendor-(univerjs|three|libredwg|altium|monaco|occt|xlsx|echarts|gantt|pdf|html2canvas|doc-viewer)-/.test(
            base,
          );
        }),
    },
    // 代码分割配置（按依赖类型分割；页面 chunk 交给 React.lazy 自然拆分）
    rollupOptions: {
      // 生产多入口：主应用 index.html + 登录 MPA login.html（开发态另见 login-mpa-rewrite）
      input: {
        main: resolve(srcPath, 'index.html'),
        login: resolve(srcPath, 'login.html'),
      },
      output: {
        // 手动代码分割策略（顺序重要：优先匹配最具体的路径）
        manualChunks: (id) => {
          const norm = id.replace(/\\/g, '/');
          if (id.includes('node_modules') || id.includes('\0') || /\/_virtual\//.test(norm)) {
            // lodash 与 @mlightcad 共用。若留在 CAD chunk，壳上的 merge 会静态拉起
            // 整包 libredwg + three（约 3MB），每个页面启动都要先下图纸引擎。
            // 必须写在 @mlightcad 判断之前：嵌套在其 node_modules 里的 lodash 也归到 vendor。
            if (/\/node_modules\/lodash(-es)?\//.test(norm)) return 'vendor';
            // 巨型/按需栈单独拆出，避免进首屏
            if (id.includes('@univerjs')) return 'vendor-univerjs';
            if (id.includes('monaco-editor') || id.includes('@monaco-editor')) return 'vendor-monaco';
            // CAD 全家桶必须同 chunk：宽匹配 id.includes('three') 会误伤
            // @mlightcad/three-renderer，与 vendor-libredwg 交叉引用 →
            // ReferenceError: Cannot access '_w' before initialization。
            if (id.includes('@mlightcad/')) return 'vendor-libredwg';
            // 仅官方 three 包；禁止用 includes('three') 误匹配 three-renderer 等
            if (
              /\/node_modules\/three\//.test(norm) ||
              /\/node_modules\/three\/package\.json$/.test(norm)
            ) {
              return 'vendor-three';
            }
            if (id.includes('occt-import-js')) return 'vendor-occt';
            if (id.includes('altium-toolkit') || id.includes('circuitjson-toolkit')) return 'vendor-altium';
            if (id.includes('@cyntler/react-doc-viewer')) return 'vendor-doc-viewer';
            if (id.includes('echarts')) return 'vendor-echarts';
            // 仅匹配 sheetjs / exceljs 包路径；禁止 id.includes('xlsx') 宽匹配。
            // 勿把 graphlib/dagre 强行打进独立 vendor：会把 CJS require 助手绑进该 chunk，
            // 导致 debounce 等无关模块静态拉起整包图引擎（比不拆更差）。
            // 全链路图靠 DocumentTrackingRelationsTabsBody 懒加载与列表首屏隔离。
            if (
              /\/node_modules\/xlsx([/]|$)/.test(norm) ||
              /\/node_modules\/exceljs([/]|$)/.test(norm)
            ) {
              return 'vendor-xlsx';
            }
            if (id.includes('html2canvas')) return 'vendor-html2canvas';
            if (id.includes('jspdf') || id.includes('pdf-lib') || id.includes('pdfjs-dist')) return 'vendor-pdf';
            if (id.includes('@svar-ui/react-gantt')) return 'vendor-gantt';
            // 勿再强制 vendor-pro-flow / charts / graphs / uni-*：多入口下会把主应用巨石
            // 错误挂到登录 MPA 的静态 import 图上（即使登录源码未引用这些包）。
            // React + antd css-in-js 必须单例同一 chunk，避免 createContext 白屏。
            // 切勿 catch-all 全部 node_modules → vendor。
            if (
              /\/(react|react-dom|scheduler)\//.test(norm) ||
              norm.includes('/antd/') ||
              norm.includes('/@ant-design/cssinjs') ||
              norm.includes('/@ant-design/colors') ||
              norm.includes('/@ant-design/fast-color') ||
              norm.includes('/@ant-design/icons') ||
              norm.includes('/@rc-component/') ||
              /\/rc-[^/]+\//.test(norm) ||
              norm.includes('/dayjs/') ||
              norm.includes('/@emotion/') ||
              norm.includes('/stylis/')
            ) {
              return 'vendor';
            }
            return;
          }
        },
        // 文件命名规则
        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          // 图片资源
          if (assetInfo.name && /\.(png|jpe?g|svg|gif|webp)$/.test(assetInfo.name)) {
            return 'assets/images/[name]-[hash][extname]';
          }
          // 字体资源
          if (assetInfo.name && /\.(woff2?|eot|ttf|otf)$/.test(assetInfo.name)) {
            return 'assets/fonts/[name]-[hash][extname]';
          }
          // CSS 资源
          if (assetInfo.name && /\.css$/.test(assetInfo.name)) {
            return 'assets/css/[name]-[hash][extname]';
          }
          // 其他资源
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
    // 构建目标（es2020 可减小 polyfill 体积，现代浏览器均支持）
    target: 'es2020',
    // CSS 代码分割
    cssCodeSplit: true,
    // 资源内联阈值（小于 8KB 的资源内联为 base64，减少请求数）
    assetsInlineLimit: 8192,
    // 压缩配置
    terserOptions: process.env.NODE_ENV === 'production' ? {
      compress: {
        drop_console: true, // 移除console
        drop_debugger: true, // 移除debugger
      },
    } : undefined,
  },
  plugins: [
    localeChunksPlugin(frontendRoot),
    patchAntdInputNumberPlugin(),
    patchProComponentsDrawerWidthPlugin(),
    fixUniverSafariLookbehindPlugin(),
    // occt-import-js：Emscripten UMD/CJS。禁止交给 commonjs 插件（会产出裸标识符 occtimportjs; 导致生产 ReferenceError）。
    // 在 pre 阶段整文件包成 ESM：提供 module/exports，再 export default。
    {
      name: 'occt-import-js-esm-bridge',
      enforce: 'pre' as const,
      load(id) {
        const normalizedId = id.replace(/\\/g, '/');
        const marker = '/occt-import-js/dist/occt-import-js.js';
        const hit = normalizedId.indexOf(marker);
        if (hit === -1) return null;
        const after = normalizedId.slice(hit + marker.length);
        if (after && !after.startsWith('?')) return null;

        const filePath = id.split('?')[0];
        const code = fs.readFileSync(filePath, 'utf-8');
        return {
          code: [
            'const module = { exports: {} };',
            'const exports = module.exports;',
            code,
            'export default module.exports;',
          ].join('\n'),
          map: null,
        };
      },
    },
    // 登录页 MPA：开发 / 预览将 /login 映射到 login.html（生产由 Caddy rewrite，见 Caddyfile.template）
    {
      name: 'login-mpa-rewrite',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url || '';
          const pathname = url.split('?')[0];
          if (pathname === '/login' || pathname === '/login/') {
            req.url = '/login.html' + (url.includes('?') ? url.slice(url.indexOf('?')) : '');
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url || '';
          const pathname = url.split('?')[0];
          if (pathname === '/login' || pathname === '/login/') {
            req.url = '/login.html' + (url.includes('?') ? url.slice(url.indexOf('?')) : '');
          }
          next();
        });
      },
    },
    /**
     * SPA 文档请求 vs 源码模块冲突：
     * root=src 时，浏览器 F5 `/apps/ind-relay` 会命中真实文件 `apps/ind-relay/index.tsx`，
     * Vite 返回 JS 正文而非 index.html（用户看到 createHotContext 源码）。
     * 仅对 document / text/html 导航改写到 /，模块 import（Sec-Fetch-Dest=script）不动。
     */
    {
      name: 'spa-apps-html-fallback',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url || '';
          const pathname = url.split('?')[0] || '';
          if (!pathname.startsWith('/apps/')) {
            next();
            return;
          }
          // 带扩展名的是模块/静态资源，留给 Vite
          if (/\.[a-zA-Z0-9]+$/.test(pathname)) {
            next();
            return;
          }
          const dest = String(req.headers['sec-fetch-dest'] || '');
          const accept = String(req.headers.accept || '');
          const isDocument =
            dest === 'document' ||
            (dest !== 'script' && dest !== 'empty' && accept.includes('text/html'));
          if (!isDocument) {
            next();
            return;
          }
          const qs = url.includes('?') ? url.slice(url.indexOf('?')) : '';
          req.url = `/${qs}`;
          next();
        });
      },
    },
    // React 插件 - 优化 Fast Refresh 和 HMR
    react({
      // 包含所有 React 文件进行 HMR
      include: '**/*.{jsx,tsx}',
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/build/**',
        '**/*.test.{jsx,tsx}',
        '**/*.spec.{jsx,tsx}',
      ],
      // ⚠️ 优化：移除不必要的babel配置，让React插件自动处理
      // ⚠️ 关键修复：使用经典的JSX运行时，确保兼容性
      jsxRuntime: 'automatic', // 使用自动JSX运行时，不需要显式导入React
    }),
    // P5-1：预压缩产物（.gz/.br），Caddy file_server precompressed 直出。
    // BUILD_WEB_SKIP_PRECOMPRESS=1 可跳过（发版热路径加速；Caddy 仍有 encode gzip/zstd）。
    ...(process.env.BUILD_WEB_SKIP_PRECOMPRESS === '1'
      ? []
      : [
          viteCompression({
            algorithm: 'gzip',
            ext: '.gz',
            threshold: 10240,
            deleteOriginFile: false,
          }),
          viteCompression({
            algorithm: 'brotliCompress',
            ext: '.br',
            threshold: 10240,
            deleteOriginFile: false,
          }),
        ]),
    // P5-8：ANALYZE=1 npm run build:analyze 出 dist/stats.html
    process.env.ANALYZE === '1' &&
      visualizer({
        filename: resolve(__dirname, 'dist/stats.html'),
        open: false,
        gzipSize: true,
        brotliSize: true,
        template: 'treemap',
      }),
  ].filter(Boolean),
  resolve: {
    // workspace compose 用 junction/symlink 挂载 pro/custom 应用时：必须保留逻辑路径，
    // 否则相对导入 ../../../services/* 会按私有仓真实路径解析而失败。
    preserveSymlinks: true,
    // 与 tsconfig `@/*` -> `./src/*` 一致。仅用 `{ '@': src }` 时 `@/foo` 在 Rollup 中可能无法解析。
    alias: [
      {
        find: /^@\/(.*)$/,
        replacement: `${srcRootPosix}/$1`,
      },
      /** 桶内相对导入由 patchAntdInputNumberPlugin 改写；此处只拦直接 import antd/es/input-number */
      {
        find: '@antd-input-number-internal',
        replacement: resolvePkg('antd/es/input-number/index.js'),
      },
      {
        find: /^antd\/es\/input-number(\/index\.js)?$/,
        replacement: normalizePath(
          resolve(__dirname, 'src/components/uni-input-number/patchedAntdInputNumber.tsx'),
        ),
      },
      {
        find: /^antd\/lib\/input-number$/,
        replacement: normalizePath(
          resolve(__dirname, 'src/components/uni-input-number/patchedAntdInputNumber.tsx'),
        ),
      },
      { find: 'react/jsx-runtime', replacement: resolvePkg('react/jsx-runtime.js') },
      { find: 'react-dom', replacement: resolvePkg('react-dom') },
      { find: 'react', replacement: resolvePkg('react') },
      { find: 'antd', replacement: resolvePkg('antd') },
      { find: '@ant-design/icons', replacement: resolvePkg('@ant-design/icons') },
    ],
  },
  define: {
    // 统一使用 SaaS 模式
    __MODE__: JSON.stringify('saas'),
    __IS_MONOLITHIC__: JSON.stringify(false),
    __IS_SAAS__: JSON.stringify(true),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  // 优化依赖预构建：只列出"首屏 & 高频"包；Univer 全家桶等超重库仅在打开表格类页面时
  // 触发按需预构建，避免冷启动被迫扫描整套 CAD/sheet/docs 资源。
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'antd',
      'antd/es/border-beam',
      '@ant-design/icons',
      '@ant-design/pro-components',
      '@tanstack/react-query',
      'zustand',
      'dayjs',
      // 快报表看板缩略图（pro 包 symlink 引入，需预构建避免冷启动 504）
      'html-to-image',
      '@measured/puck',
      // 平台看板 / 指标卡动态 import；未预构建时冷启动按需打包易 504 → Failed to fetch dynamically imported module
      '@ant-design/charts',
      '@ant-design/plots',
      'lodash-es',
      // Univer 依赖注入 token 须在同一预构建图内（dev 下 exclude 会导致多份 @univerjs/core / engine-render）
      '@univerjs/presets',
      '@univerjs/presets/preset-sheets-core',
      // CAD：@mlightcad/common 是 ESM，却 `import loglevel from 'loglevel'`。
      // cad-simple-viewer 在 exclude 时 Vite 会 /@fs/ 直出 CJS，没有 export default。
      'loglevel',
      '@mlightcad/common > loglevel',
    ],
    // 首屏不直接引用的大块头显式排除，让 Vite 在页面访问时再按需构建
    exclude: [
      'echarts',
      'three',
      'monaco-editor',
      'xlsx',
      'html2canvas',
      'jspdf',
      'occt-import-js',
      '@mlightcad/libredwg-web',
      '@mlightcad/cad-simple-viewer',
    ],
    force: false,
    esbuildOptions: {
      target: 'es2020',
      plugins: [
        {
          name: 'patch-antd-input-number',
          setup(build) {
            build.onResolve({ filter: /^\.\/input-number$/ }, (args) => {
              if (!isAntdInputNumberBarrel(args.importer)) return undefined
              return { path: patchedAntdInputNumberPath }
            })
          },
        },
      ],
    },
  },
  // ⚠️ 优化：适当的日志级别
  logLevel: 'info', // 显示必要信息，方便调试
  // ⚠️ 优化：允许清屏，但减少频率
  clearScreen: true,
})
