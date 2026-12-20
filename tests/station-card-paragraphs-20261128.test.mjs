/* 28 Nov 2026 (coordinator). A tapped phone alert shows its WHOLE body, paragraph by paragraph. Alan, 13:14 ET (relayed by the markets
   session, dispatch SCINTILLA-20261128-02): "...that summary should be complete in the space that the notification center allows. I click in
   and then I can see more detail." The phone's banner now carries the complete summary (notify-push v15); this page carries the rest. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const boxes = readdirSync(new URL("../notify/b/", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(`../notify/b/${d.name}/card.html`, import.meta.url))).map((d) => d.name);

test("the card page and all sixteen box copies (CRITICAL added 20 Dec) split the body into paragraphs", () => {
  assert.equal(boxes.length, 16, boxes.join(","));
  for (const f of ["../notify/card.html", ...boxes.map((b) => `../notify/b/${b}/card.html`)]) {
    const s = read(f);
    assert.match(s, /const paras = \(s\) =>/, f);
    assert.match(s, /paras\(x\.body\)/, f);
    assert.doesNotMatch(s, /"<p>" \+ esc\(x\.body\) \+ "<\/p>"/, f + ": the old one-paragraph body");
  }
});

test("paras: an empty line starts a paragraph, a single line break stays, text is escaped, bare https addresses are links", () => {
  const s = read("../notify/card.html");
  const esc = eval(s.match(/const esc = (\(s\) => [^\n]+);/)[1]);
  const linkify = eval(s.match(/const linkify = (\(t\) => [^\n]+);/)[1]);
  const paras = eval(s.match(/const paras = (\(s\) => [^\n]+);/)[1]);
  assert.equal(paras("One.\n\nTwo\nlines.\n \nThree <b>."), "<p>One.</p><p>Two<br>lines.</p><p>Three &lt;b&gt;.</p>");
  assert.equal(paras(null), ""); assert.equal(paras(""), "");
  // 28 Nov 13:45: saved posts end with "Post: https://x.com/..." and carry no url, so the address must be tappable on this page
  assert.equal(paras("For us: watch Monday.\n\nPost: https://x.com/BurggrabenH/status/123."),
    '<p>For us: watch Monday.</p><p>Post: <a href="https://x.com/BurggrabenH/status/123" rel="noopener">https://x.com/BurggrabenH/status/123</a>.</p>');
  assert.equal(linkify('see "https://a.example/c?d=1&e=2" (https://b.example/x)'),
    'see &quot;<a href="https://a.example/c?d=1&amp;e=2" rel="noopener">https://a.example/c?d=1&amp;e=2</a>&quot; (<a href="https://b.example/x" rel="noopener">https://b.example/x</a>)');
  assert.equal(linkify("javascript:alert(1) http://plain.example <script>"), "javascript:alert(1) http://plain.example &lt;script&gt;", "only https becomes a link");
  void esc;
});
