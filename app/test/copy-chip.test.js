import { test } from "node:test";
import assert from "node:assert/strict";
import { loadPage, chipFor, accessibleName, settle } from "./page.js";

const PHONE_NUMBER = /^\+36 \d{2} \d{3} \d{2} \d{2}$/;

test("copies the email address and announces it", async (t) => {
  const page = loadPage();
  t.after(page.close);
  const chip = chipFor(page.document, "Email");

  chip.click();
  await settle();

  assert.deepEqual(page.written, ["lengyel.adam@gmail.com"]);
  assert.ok(chip.classList.contains("copied"));
  assert.equal(
    page.document.getElementById("copy-status").textContent,
    "copied lengyel.adam@gmail.com to clipboard",
  );
});

test("shows a failure when the clipboard API is unavailable", async (t) => {
  const page = loadPage({ clipboard: "missing" });
  t.after(page.close);
  const chip = chipFor(page.document, "Discord");

  chip.click();
  await settle();

  assert.ok(chip.classList.contains("failed"));
  assert.equal(
    page.document.getElementById("copy-status").textContent,
    "copy failed",
  );
});

test("shows a failure when the clipboard write is rejected", async (t) => {
  const page = loadPage({ clipboard: "rejecting" });
  t.after(page.close);
  const chip = chipFor(page.document, "Battle.net");

  chip.click();
  await settle();

  assert.ok(chip.classList.contains("failed"));
});

test("reveals the phone number, links it and copies it", async (t) => {
  const page = loadPage();
  t.after(page.close);
  const chip = chipFor(page.document, "Phone");

  chip.click();
  await settle();

  const number = chip.querySelector("code").textContent;
  assert.match(number, PHONE_NUMBER);
  assert.deepEqual(page.written, [number]);
  const link = chip.closest("li").querySelector("a");
  assert.equal(link.textContent, "Phone");
  assert.equal(link.getAttribute("href"), "tel:" + number.replaceAll(" ", ""));
});

test("announces the reveal even when copying the phone number fails", async (t) => {
  const page = loadPage({ clipboard: "missing" });
  t.after(page.close);

  const chip = chipFor(page.document, "Phone");
  chip.click();
  await settle();

  assert.equal(
    page.document.getElementById("copy-status").textContent,
    "phone number revealed, copy failed",
  );

  chip.click();
  await settle();

  assert.equal(
    page.document.getElementById("copy-status").textContent,
    "copy failed",
  );
  assert.ok(chip.closest("li").querySelector("a"));
});

for (const label of ["Email", "Discord", "Battle.net"]) {
  test(`${label} chip's accessible name contains its visible text`, (t) => {
    const page = loadPage();
    t.after(page.close);
    const chip = chipFor(page.document, label);

    const name = accessibleName(chip);
    const visible = chip.querySelector("code").textContent;
    assert.ok(
      name.toLowerCase().includes(visible.toLowerCase()),
      `"${name}" does not contain "${visible}"`,
    );
  });
}

test("revealed phone chip's accessible name contains the number", async (t) => {
  const page = loadPage();
  t.after(page.close);
  const chip = chipFor(page.document, "Phone");

  chip.click();
  await settle();

  const number = chip.querySelector("code").textContent;
  assert.match(number, PHONE_NUMBER);
  assert.ok(accessibleName(chip).includes(number));
});
