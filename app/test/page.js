import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const html = readFileSync(
  new URL("../src/index.html", import.meta.url),
  "utf8",
);
const script = readFileSync(
  new URL("../src/index.js", import.meta.url),
  "utf8",
);

export function loadPage({ clipboard = "working" } = {}) {
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "https://adamlengyel.com/",
  });
  const { window } = dom;
  const written = [];

  if (clipboard === "working") {
    defineClipboard(window, {
      writeText: (text) => {
        written.push(text);
        return Promise.resolve();
      },
    });
  } else if (clipboard === "rejecting") {
    defineClipboard(window, {
      writeText: () => Promise.reject(new Error("denied")),
    });
  }

  window.eval(script);

  return {
    window,
    document: window.document,
    written,
    close: () => window.close(),
  };
}

function defineClipboard(window, clipboard) {
  Object.defineProperty(window.navigator, "clipboard", {
    value: clipboard,
    configurable: true,
  });
}

export function chipFor(document, text) {
  return [...document.querySelectorAll(".copy-chip")].find((chip) =>
    chip.closest("li").textContent.includes(text),
  );
}

export function accessibleName(element) {
  return (element.getAttribute("aria-label") ?? element.textContent).trim();
}

export function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
