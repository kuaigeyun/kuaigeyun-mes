// 死代码检查：给定文件里的每个 export，若在 src/ 其余位置无任何引用则报告
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const root = 'src';
const targets = process.argv.slice(2);

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(p) && !/\.d\.ts$/.test(p)) out.push(p);
  }
  return out;
}

const files = walk(root);
const contents = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));

for (const t of targets) {
  const content = contents.get(t.replace(/\\/g, '/')) ?? readFileSync(t, 'utf8');
  const names = new Set();
  for (const m of content.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class|type|interface|enum)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of content.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop().trim();
      if (n) names.add(n);
    }
  }
  const dead = [];
  for (const name of names) {
    let used = false;
    for (const [f, c] of contents) {
      if (f === t.replace(/\\/g, '/')) continue;
      const re = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`);
      if (re.test(c)) { used = true; break; }
    }
    if (!used) dead.push(name);
  }
  console.log(`${t}: ${dead.length ? 'DEAD: ' + dead.join(', ') : 'ok'}`);
}
