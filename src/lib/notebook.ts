import type { NotebookDocument } from "../types";

export function sourceToString(source: string | string[] | undefined): string {
  if (!source) return "";
  return Array.isArray(source) ? source.join("") : source;
}

export function parseNotebook(raw: unknown): NotebookDocument {
  if (!raw || typeof raw !== "object") {
    throw new Error("Niepoprawny format notebooka.");
  }
  const notebook = raw as NotebookDocument;
  if (!Array.isArray(notebook.cells)) {
    throw new Error("Notebook nie zawiera listy komórek.");
  }
  return notebook;
}

export function mimeText(value: string | string[] | undefined): string {
  if (!value) return "";
  return Array.isArray(value) ? value.join("") : value;
}

export function isImageMime(mime: string): boolean {
  return mime === "image/png" || mime === "image/jpeg" || mime === "image/svg+xml";
}
