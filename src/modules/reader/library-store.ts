"use client";

import type { BookRecord } from "./types";

/**
 * The reading library lives in the browser's IndexedDB: processed text + reading
 * position in `books`, the original PDF bytes in `files` (for the page view).
 */
const DB_NAME = "arcvault-reader";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("books")) db.createObjectStore("books", { keyPath: "id" });
      if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  store: "books" | "files",
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? req.error);
    };
  });
}

export async function hashFile(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 12))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function listBooks(): Promise<BookRecord[]> {
  const books = await run<BookRecord[]>("books", "readonly", (s) => s.getAll());
  return books.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export function getBook(id: string): Promise<BookRecord | undefined> {
  return run<BookRecord | undefined>("books", "readonly", (s) => s.get(id));
}

export async function saveBook(book: BookRecord, file?: ArrayBuffer): Promise<void> {
  await run("books", "readwrite", (s) => s.put(book));
  if (file) await run("files", "readwrite", (s) => s.put(new Blob([file], { type: "application/pdf" }), book.id));
}

export async function getBookFile(id: string): Promise<ArrayBuffer | null> {
  const blob = await run<Blob | undefined>("files", "readonly", (s) => s.get(id));
  return blob ? blob.arrayBuffer() : null;
}

export async function updatePosition(id: string, position: number): Promise<void> {
  const book = await getBook(id);
  if (!book) return;
  book.position = position;
  book.lastOpenedAt = Date.now();
  await run("books", "readwrite", (s) => s.put(book));
}

export async function deleteBook(id: string): Promise<void> {
  await run("books", "readwrite", (s) => s.delete(id));
  await run("files", "readwrite", (s) => s.delete(id));
}
