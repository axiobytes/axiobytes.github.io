// Run with `npm test`. Renders through the same processor the site uses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { protectRawHtml, remarkRawHtml } from './raw-html.mjs';

const fixed = await createMarkdownProcessor({ remarkPlugins: [remarkRawHtml], syntaxHighlight: false });
const plain = await createMarkdownProcessor({ syntaxHighlight: false });
const render = async (/** @type {string} */ md) => (await fixed.render(md)).code;
const renderWithout = async (/** @type {string} */ md) => (await plain.render(md)).code;

test('a code fence directly under a line of HTML is still a code fence', async () => {
  const md = [
    '<div class="wrap">',
    '<span class="label">Templates</span>',
    '```cpp',
    'int a;',
    '',
    '    if (!x) return;',
    '```',
    '</div>',
    '<div class="next">',
    '<h2>Section 2</h2>',
    '</div>',
    '',
  ].join('\n');

  // Without the fix the fence is swallowed, and the markup after it is printed as code.
  assert.match(await renderWithout(md), /&#x3C;div class="next">/);

  const html = await render(md);
  assert.match(html, /<pre><code class="language-cpp">int a;\n\n {4}if \(!x\) return;\n<\/code><\/pre>/);
  assert.match(html, /<div class="next">\s*<h2[^>]*>Section 2/);
  assert.doesNotMatch(html, /&#x3C;div/);
});

test('two fences in a row keep their pairing', async () => {
  const html = await render('<div class="a">\n```cpp\nint x;\n```\n</div>\n<div class="b">\n```py\ny = 1\n```\n</div>\n\nEnd.\n');
  assert.match(html, /<code class="language-cpp">int x;/);
  assert.match(html, /<code class="language-py">y = 1/);
  assert.match(html, /<div class="b">/);
  assert.match(html, /<p>End\.<\/p>/);
});

test('a <pre> inside a <div> survives its blank lines', async () => {
  const pre = '<pre class="code"><span class="cm">// one</span>\n<span class="kw">interface</span> X {\n\n    <span class="kw">void</span> f();\n\n1. plain "quoted" *text*\n# not a heading\n}</pre>';
  const html = await render(`<div class="sec"><div class="hdr">A.java</div>\n${pre}\n</div>\n\nAfter **bold**.\n`);
  assert.ok(html.includes(pre), html);
  assert.match(html, /<p>After <strong>bold<\/strong>\.<\/p>/);
});

test('a script inside a <div> is not typeset', async () => {
  const js = "const a = document.querySelector('.t-arr');\n\nconst b = a ? \"y\" : 'n';";
  const md = `<div class="x">\n<script>\n${js}\n</script>\n</div>\n`;
  assert.match(await renderWithout(md), /[‘’“”]/); // curled quotes: a syntax error
  assert.ok((await render(md)).includes(js));
});

test('markup indented inside a container is markup; an indented sample outside one is code', async () => {
  const html = await render(
    '<div class="grid">\n\n    <div class="card">One</div>\n    <table><tr><td>x</td></tr></table>\n\n</div>\n\nExample:\n\n    <div class="sample">code</div>\n',
  );
  assert.match(html, /<div class="card">One<\/div>/);
  assert.match(html, /<table>/);
  assert.match(html, /<pre><code>&#x3C;div class="sample">code&#x3C;\/div>/);
});

test('markup indented under a closing fence is markup', async () => {
  const html = await render(
    '<div class="chapter">\n  <div class="wrap">\n```cpp\nint x;\n```\n    </div>\n    <div class="label">Practice</div>\n    <table class="t">\n      <tbody><tr><td>1</td></tr></tbody>\n    </table>\n</div>\n',
  );
  assert.match(html, /<div class="label">Practice<\/div>/);
  assert.match(html, /<table class="t">/);
  assert.doesNotMatch(html, /&#x3C;/);
});

test('a <div> the page styles as preformatted text is read like a <pre>', async () => {
  const code = '<div class="cb"><span class="cm">// a "quoted" *thing*</span>\nmake -j$(nproc)\n\nexport A=$HOME/x_y_z\n    indented(<span class="cn">1</span>);</div>';
  const diagram = '<div class="box">\n+---+\n\n| a |   <div class="in">x</div>\n+---+\n</div>';
  const html = await render(
    `<style>\n/* code */\n.box{white-space:pre}\n.note{color:red}\n</style>\n\n<div class="card">\n${code}\n${diagram}\n<div class="note">\n\nStill **markdown** here.\n\n</div>\n</div>\n`,
  );
  assert.ok(html.includes(code), html);
  assert.ok(html.includes(diagram), html);
  // An ordinary container keeps taking Markdown after a blank line.
  assert.match(html, /<p>Still <strong>markdown<\/strong> here\.<\/p>/);
});

test('a preformatted wrapper that holds a fence is a wrapper', async () => {
  const html = await render('<style>.wrap{font-family:monospace}</style>\n\n<div class="wrap">\n<span class="l">Label</span>\n```js\nlet a = 1;\n\nlet b = 2;\n```\n</div>\n');
  assert.match(html, /<code class="language-js">let a = 1;\n\nlet b = 2;\n<\/code>/);
  assert.match(html, /<span class="l">Label<\/span>/);
});

test('in hand-written code, only real tags are markup', async () => {
  const html = await render(
    '<div class="x">\n<pre class="c"><span class="kw">#include</span> <hs/hs.h>\n#include <pcap.h>\n\nconst char *p[] = { "(?i)<script[^>]*>", "a < b" };\nstd::vector<int> v; Map<K, V> m; <b>bold</b> &lt;ok&gt;\n</pre>\n<p>after</p>\n</div>\n',
  );
  // A pattern that mentions <script must not open one and swallow the page.
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /&#x3C;hs\/hs\.h>/);
  assert.match(html, /&#x3C;pcap\.h>/);
  assert.match(html, /std::vector&#x3C;int> v; Map&#x3C;K, V> m;/);
  assert.match(html, /<span class="kw">#include<\/span>/);
  assert.match(html, /<b>bold<\/b>/);
  assert.match(html, /<p>after<\/p>/);
});

test('drawings, nested or not, and comments are kept whole', async () => {
  const svg = await render('<div class="fig">\n<svg viewBox="0 0 10 10">\n\n  <svg x="1"><rect/></svg>\n\n  <text>a "b" *c*</text>\n</svg>\n</div>\n');
  assert.match(svg, /<text>a "b" \*c\*<\/text>/);
  assert.doesNotMatch(svg, /<p>/);

  const comment = await render('<div class="x">\n<!-- old:\n\n<div class="gone">nope</div>\n-->\n<p>kept</p>\n</div>\n');
  const visible = comment.replace(/<!--[\s\S]*?-->/g, '');
  assert.match(visible, /<p>kept<\/p>/);
  assert.doesNotMatch(visible, /gone/);
});

test('what was already right is left exactly as it was', async () => {
  const samples = [
    '# Title\n\nSome *text* with `<pre>` and `</pre>` mentioned.\n\n- a\n- b\n\n```js\nlet a = 1;\n```\n',
    '<div class="a"><pre>one line</pre></div>\n\n<p>ok</p>\n',
    '<details>\n<summary>More</summary>\n\nBody **text**.\n\n</details>\n',
    'Para\n\n<pre>\nline 1\n\nline 3\n</pre>\n\nPara\n',
    'Text\n\n```html\n<div>\n<script>\n\n  let a = 1;\n</script>\n<pre>\n\nx\n</pre>\n</div>\n```\n\nMore.\n',
  ];
  for (const md of samples) assert.equal(await render(md), await renderWithout(md), md);

  // A page with no block HTML is not touched at all.
  const prose = '# Title\n\nJust *prose*, a list:\n\n- one\n- two\n';
  assert.deepEqual(protectRawHtml(prose), { text: prose, raws: [] });
});
