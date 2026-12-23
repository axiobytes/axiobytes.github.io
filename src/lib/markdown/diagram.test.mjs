// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { diagramTransformer, isDiagram } from './diagram.mjs';

test('a sketch in box-drawing characters is a diagram', () => {
  assert.equal(
    isDiagram(['┌──────────┐     ┌──────────┐', '│  client  │ ──→ │  server  │', '└──────────┘     └──────────┘'].join('\n')),
    true,
  );
});

test('a layout drawn with +---+ rows is a diagram', () => {
  assert.equal(isDiagram(['+--------+--------+', '| type   | length |', '+--------+--------+'].join('\n')), true);
});

test('a file tree on its own is a diagram', () => {
  assert.equal(isDiagram(['app/', '├── main.py          # entry point', '├── api/', '│   └── routes.py', '└── db.py'].join('\n')), true);
});

test('a flow down a column of arrows is a diagram', () => {
  assert.equal(isDiagram(['Phase 1 (Critical)', '    ↓', 'Phase 2 (Important)'].join('\n')), true);
  assert.equal(isDiagram(['[POST /tweet] → Kafka', '        |', '        ↓', '  [Fanout worker]'].join('\n')), true);
});

test('ordinary code is not a diagram', () => {
  assert.equal(isDiagram('int flags = a | b;\nif (x || y) return a + b;\n'), false);
  assert.equal(isDiagram('cat access.log |\n  grep 500 |\n  wc -l\n'), false);
  // One border or a stray box character in a comment is not a drawing.
  assert.equal(isDiagram('// +--+ marks the header\nint n = read(fd, buf, len);\n'), false);
  assert.equal(isDiagram('x = 1  # see the │ column\n'), false);
  // A rule across a comment is decoration; the code under it still wraps.
  assert.equal(isDiagram('// ── vector ──────────────────────────\nvector<int> v;\nv.push_back(x);\n'), false);
  assert.equal(isDiagram('# ══ Show version ══\nprint(vpp.api.show_version())\n'), false);
  // Code that prints a tree: the box characters are in its strings.
  assert.equal(
    isDiagram(['print(prefix + "├── " + name);', 'walk(child, prefix + "│   ");', 'print(prefix + "└── " + last);'].join('\n')),
    false,
  );
  // A few lines of file tree in the comments above a long stretch of code.
  assert.equal(
    isDiagram(['# app/', '# ├── main.py', '# ├── api.py', '# └── db.py', ...Array.from({ length: 30 }, (_, i) => `x${i} = load(${i})`)].join('\n')),
    false,
  );
  // A Markdown table kept as text.
  assert.equal(isDiagram('| name | size |\n|------|------|\n| a    | 4    |\n'), false);
});

test('only the drawings are marked when the page is rendered', async () => {
  const processor = await createMarkdownProcessor({
    shikiConfig: { wrap: true, transformers: [diagramTransformer] },
  });
  const md = ['```', '+-----+', '| RX  |', '+-----+', '```', '', '```c', 'int a = b | c;', '```', ''].join('\n');
  const html = (await processor.render(md)).code;
  const blocks = html.match(/<pre[^>]*>/g) ?? [];

  assert.equal(blocks.length, 2);
  assert.match(blocks[0], /class="astro-code[^"]* is-diagram"/);
  assert.doesNotMatch(blocks[1], /is-diagram/);
});
