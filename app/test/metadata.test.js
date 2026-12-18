import { test } from "node:test";
import assert from "node:assert/strict";
import { loadPage } from "./page.js";

test("describes the social card image", (t) => {
  const page = loadPage();
  t.after(page.close);

  const alt = page.document.querySelector('meta[property="og:image:alt"]');

  assert.equal(alt?.getAttribute("content"), "Adam Lengyel");
});

test("hides the decorative profile photo next to the name heading", (t) => {
  const page = loadPage();
  t.after(page.close);

  const photo = page.document.querySelector("header img");

  assert.equal(photo.getAttribute("alt"), "");
});

test("wraps every contact label in an element", (t) => {
  const page = loadPage();
  t.after(page.close);

  for (const item of page.document.querySelectorAll(".contact > li")) {
    const bareText = [...item.childNodes].filter(
      (node) => node.nodeType === node.TEXT_NODE && node.textContent.trim(),
    );
    assert.deepEqual(
      bareText.map((node) => node.textContent.trim()),
      [],
    );
  }
});
