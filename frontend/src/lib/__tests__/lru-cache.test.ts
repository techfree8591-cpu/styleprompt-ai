import { describe, expect, it } from "vitest";
import { LRUCache, SESSION_CACHE_MAX } from "../api";

describe("LRUCache", () => {
  it("stores and retrieves values", () => {
    const cache = new LRUCache<string, number>(2);
    cache.set("a", 1);
    expect(cache.get("a")).toBe(1);
    expect(cache.has("a")).toBe(true);
    expect(cache.size).toBe(1);
  });

  it("evicts the least-recently-used entry past the cap", () => {
    const cache = new LRUCache<string, number>(2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3); // evicts "a"
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("refreshes recency on get, so a touched key is not evicted first", () => {
    const cache = new LRUCache<string, number>(2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a"); // "a" becomes most-recent
    cache.set("c", 3); // evicts "b"
    expect(cache.get("a")).toBe(1);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")).toBe(3);
  });

  it("re-setting an existing key refreshes recency", () => {
    const cache = new LRUCache<string, number>(2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("a", 1); // refresh "a"
    cache.set("c", 3); // evicts "b"
    expect(cache.get("a")).toBe(1);
    expect(cache.get("b")).toBeUndefined();
  });

  it("delete removes an entry", () => {
    const cache = new LRUCache<string, number>(2);
    cache.set("a", 1);
    expect(cache.delete("a")).toBe(true);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.delete("a")).toBe(false);
  });

  it("caps session caches at 100 entries", () => {
    expect(SESSION_CACHE_MAX).toBe(100);
    const cache = new LRUCache<string, number>(SESSION_CACHE_MAX);
    for (let i = 0; i < SESSION_CACHE_MAX; i++) cache.set(`k${i}`, i);
    expect(cache.size).toBe(SESSION_CACHE_MAX);
    cache.set("overflow", -1);
    expect(cache.size).toBe(SESSION_CACHE_MAX);
    expect(cache.get("k0")).toBeUndefined(); // oldest evicted
    expect(cache.get("overflow")).toBe(-1);
  });
});
