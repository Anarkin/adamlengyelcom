import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

function rootVariables(block) {
  return Object.fromEntries(
    [...block.matchAll(/--(color-[\w-]+):\s*(#[0-9a-f]{3,6})/gi)].map(
      ([, name, value]) => [name, value],
    ),
  );
}

const darkBlock = css.match(
  /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/,
)[1];
const lightBlock = css.match(/^:root\s*\{([^}]*)\}/m)[1];

const themes = {
  light: rootVariables(lightBlock),
  dark: rootVariables(darkBlock),
};

function channels(hex) {
  const digits =
    hex.length === 4
      ? [...hex.slice(1)].map((d) => d + d).join("")
      : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
}

function luminance(hex) {
  const [r, g, b] = channels(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const pairs = [
  ["color-fg", "color-bg"],
  ["color-accent", "color-bg"],
  ["color-accent-hover", "color-bg"],
  ["color-accent", "color-code-bg"],
  ["color-muted", "color-bg"],
];

for (const [themeName, colors] of Object.entries(themes)) {
  for (const [foreground, background] of pairs) {
    test(`${themeName}: ${foreground} on ${background} meets WCAG AA`, () => {
      const ratio = contrast(colors[foreground], colors[background]);
      assert.ok(
        ratio >= 4.5,
        `${colors[foreground]} on ${colors[background]} is ${ratio.toFixed(2)}:1`,
      );
    });
  }
}
