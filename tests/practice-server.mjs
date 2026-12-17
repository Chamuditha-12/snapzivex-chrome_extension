import { createServer } from 'node:http';

export function createPracticeServer() {
    return createServer((req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (req.url === '/sensitive') {
            res.end('<!doctype html><title>Sensitive fixture</title><input type="password">');
            return;
        }
        const examples = Array.from({ length: 15 }, (_, index) => `
  <article><b>Example ${index + 1}</b><pre><b>const</b> lesson = [12, 24, 36, 48];
<b>let</b> count = ${index};
for (const value of lesson) {
  count += value;
}
<em>// Compare reduce and map.</em>
const scaled = lesson.map(x =&gt; x * 2);</pre></article>`).join('');
        res.end(`<!doctype html><meta charset="utf-8"><title>JavaScript lesson</title>
  <style>
   body{margin:0;background:#eef2f7;color:#172336;font:17px system-ui}
   main{padding:28px}h1{margin:0 0 12px}
   section{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
   article{border:1px solid #8193ab;background:#fff;padding:12px}
   pre{font:13px/1.45 Consolas,monospace;white-space:pre-wrap;margin:8px 0;color:#1b273d}
   b{color:#205299}em{color:#277455}
  </style><main><h1>JavaScript variables and arrays</h1>
  <p>Use const for stable bindings, let for counters, and map for transformations.</p>
  <section>${examples}</section></main>`);
    });
}

if (import.meta.main) {
    createPracticeServer().listen(8080, '127.0.0.1', () => {
        console.log('Synthetic practice page running at http://127.0.0.1:8080/lesson');
    });
}
