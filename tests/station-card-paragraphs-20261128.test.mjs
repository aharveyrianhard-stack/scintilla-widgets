/* 28 Nov 2026 (coordinator). A tapped phone alert shows its WHOLE body, paragraph by paragraph. Alan, 13:14 ET (relayed by the markets
   session, dispatch SCINTILLA-20261128-02): "...that summary should be complete in the space that the notification center allows. I click in
   and then I can see more detail." The phone's banner now carries the complete summary (notify-push v15); this page carries the rest. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const boxes = readdirSync(new URL("../notify/b/", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(`../notify/b/${d.name}/card.html`, import.meta.url))).map((d) => d.name);

test("the card page and all fifteen box copies split the body into paragraphs", () => {
  assert.equal(boxes.length, 15, boxes.join(","));
  for (const f of ["../notify/card.html", ...boxes.map((b) => `../notify/b/${b}/card.html`)]) {
    const s = read(f);
    assert.match(s, /const paras = \(s\) =>/, f);
    assert.match(s, /paras\(x\.body\)/, f);
    assert.doesNotMatch(s, /"<p>" \+ esc\(x\.body\) \+ "<\/p>"/, f + ": the old one-paragraph body");
  }
});

test("paras: an empty line starts a paragraph, a single line break stays, text is escaped", () => {
  const s = read("../notify/card.html");
  const esc = eval(s.match(/const esc = (\(s\) => [^\n]+);/)[1]);
  const paras = eval(s.match(/const paras = (\(s\) => [^\n]+);/)[1]);
  assert.equal(paras("One.\n\nTwo\nlines.\n \nThree <b>."), "<p>One.</p><p>Two<br>lines.</p><p>Three &lt;b&gt;.</p>");
  assert.equal(paras(null), ""); assert.equal(paras(""), "");
  void esc;
});
