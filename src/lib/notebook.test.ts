import { expect, it } from "vitest";
import { isImageMime, mimeText, parseNotebook, sourceToString } from "./notebook";

it("joins notebook source arrays without inserting extra separators", () => {
  expect(sourceToString(["# Tytul\n", "tekst"])).toBe("# Tytul\ntekst");
});

it("normalizes mime text arrays", () => {
  expect(mimeText(["a", "b"])).toBe("ab");
});

it("detects supported image outputs", () => {
  expect(isImageMime("image/png")).toBe(true);
  expect(isImageMime("text/plain")).toBe(false);
});

it("rejects invalid notebook payloads", () => {
  expect(() => parseNotebook({ cells: [] })).not.toThrow();
  expect(() => parseNotebook({})).toThrow();
});
