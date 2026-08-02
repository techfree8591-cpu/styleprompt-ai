import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// RTL auto-cleanup only registers itself when the test runner exposes a global
// afterEach (vitest globals). We run without globals, so unmount between tests
// explicitly — otherwise renders accumulate and queries find stale elements.
afterEach(() => cleanup());

// jsdom doesn't implement canvas; silence the not-implemented warnings that
// fire when components probe for canvas support during tests.
const originalWarn = console.warn;
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].includes("Not implemented")) return;
  originalWarn(...args);
};

// jsdom's File/Blob lacks arrayBuffer(); api.ts fingerprints file contents
// with file.arrayBuffer() for the session caches, so polyfill it via FileReader.
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}
