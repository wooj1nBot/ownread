import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CacheStats, ProviderId, QualityTier, StylePresetId, TargetLanguage } from '../types';

const DB_NAME = 'ownread_translation_cache';
const DB_VERSION = 1;
const STORE_NAME = 'entries';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_ENTRIES = 30_000;
const MAX_MEMORY_ENTRIES = 2_000;

interface CacheRecord {
  key: string;
  translatedText: string;
  createdAt: number;
  lastAccessedAt: number;
  approxBytes: number;
}

interface CacheDbSchema extends DBSchema {
  entries: {
    key: string;
    value: CacheRecord;
    indexes: {
      'by-accessed': number;
    };
  };
}

export interface CacheKeyInput {
  text: string;
  targetLang: TargetLanguage;
  stylePreset: StylePresetId;
  customStyleInstruction?: string;
  provider: ProviderId;
  modelTier: QualityTier;
  /** Resolved concrete model ID so custom model overrides never collide in cache */
  modelId?: string;
  /** Custom endpoint Base URL (isolates local/custom servers that share model names) */
  baseUrl?: string;
}

export async function buildCacheKey(input: CacheKeyInput): Promise<string> {
  const normalizedText = input.text.replace(/\s+/g, ' ').trim();
  const baseUrlNorm = (input.baseUrl ?? '').trim().replace(/\/+$/, '').toLowerCase();
  const parts = [
    'v2',
    input.provider,
    input.modelTier,
    (input.modelId ?? '').trim(),
    input.targetLang,
    input.stylePreset,
    (input.customStyleInstruction ?? '').trim(),
    normalizedText,
  ];
  if (baseUrlNorm) {
    parts.push(`base:${baseUrlNorm}`);
  }
  const payload = parts.join('\u001f');

  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export class TranslationCache {
  private dbPromise: Promise<IDBPDatabase<CacheDbSchema>> | null = null;
  private memory = new Map<string, { translatedText: string; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly dbName: string;

  constructor(options?: { ttlMs?: number; maxEntries?: number; dbName?: string }) {
    this.ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
    this.maxEntries = options?.maxEntries ?? MAX_ENTRIES;
    this.dbName = options?.dbName ?? DB_NAME;
  }

  private getDb(): Promise<IDBPDatabase<CacheDbSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<CacheDbSchema>(this.dbName, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
            store.createIndex('by-accessed', 'lastAccessedAt');
          }
        },
      }).catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return this.dbPromise;
  }

  private setMemory(key: string, translatedText: string, expiresAt: number): void {
    if (this.memory.has(key)) {
      this.memory.delete(key);
    } else if (this.memory.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey !== undefined) {
        this.memory.delete(oldestKey);
      }
    }
    this.memory.set(key, { translatedText, expiresAt });
  }

  async get(key: string, now = Date.now()): Promise<string | null> {
    const mem = this.memory.get(key);
    if (mem) {
      if (mem.expiresAt > now) {
        return mem.translatedText;
      }
      this.memory.delete(key);
    }

    try {
      const db = await this.getDb();
      const record = await db.get(STORE_NAME, key);
      if (!record) return null;

      if (now - record.createdAt > this.ttlMs) {
        await db.delete(STORE_NAME, key);
        return null;
      }

      // Refresh LRU timestamp lazily (only if older than 1 hour to minimize writes)
      if (now - record.lastAccessedAt > 60 * 60 * 1000) {
        void db.put(STORE_NAME, { ...record, lastAccessedAt: now }).catch(() => undefined);
      }

      this.setMemory(key, record.translatedText, record.createdAt + this.ttlMs);
      return record.translatedText;
    } catch {
      return null;
    }
  }

  async getMany(keys: string[], now = Date.now()): Promise<Map<string, string>> {
    const hits = new Map<string, string>();
    const missingFromMem: string[] = [];

    for (const key of keys) {
      const mem = this.memory.get(key);
      if (mem && mem.expiresAt > now) {
        hits.set(key, mem.translatedText);
      } else {
        if (mem) this.memory.delete(key);
        missingFromMem.push(key);
      }
    }

    if (missingFromMem.length === 0) return hits;

    try {
      const db = await this.getDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const records = await Promise.all(missingFromMem.map((k) => store.get(k)));
      const expiredKeys: string[] = [];
      const staleAccessRecords: CacheRecord[] = [];

      for (const record of records) {
        if (!record) continue;
        if (now - record.createdAt > this.ttlMs) {
          expiredKeys.push(record.key);
          continue;
        }
        hits.set(record.key, record.translatedText);
        this.setMemory(record.key, record.translatedText, record.createdAt + this.ttlMs);
        if (now - record.lastAccessedAt > 60 * 60 * 1000) {
          staleAccessRecords.push({ ...record, lastAccessedAt: now });
        }
      }

      await tx.done;

      if (expiredKeys.length > 0 || staleAccessRecords.length > 0) {
        const writeTx = db.transaction(STORE_NAME, 'readwrite');
        await Promise.all([
          ...expiredKeys.map((k) => writeTx.store.delete(k)),
          ...staleAccessRecords.map((rec) => writeTx.store.put(rec)),
        ]);
        await writeTx.done;
      }
    } catch {
      // Fail open on IndexedDB errors so translation still works
    }

    return hits;
  }

  async setMany(entries: Array<{ key: string; translatedText: string }>, now = Date.now()): Promise<void> {
    if (entries.length === 0) return;

    for (const entry of entries) {
      this.setMemory(entry.key, entry.translatedText, now + this.ttlMs);
    }

    try {
      const db = await this.getDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      for (const entry of entries) {
        const approxBytes = (entry.key.length + entry.translatedText.length) * 2 + 64;
        await tx.store.put({
          key: entry.key,
          translatedText: entry.translatedText,
          createdAt: now,
          lastAccessedAt: now,
          approxBytes,
        });
      }
      await tx.done;
      await this.evictIfNeeded();
    } catch {
      // Ignore persistence failures
    }
  }

  private async evictIfNeeded(): Promise<void> {
    const db = await this.getDb();
    const count = await db.count(STORE_NAME);
    if (count <= this.maxEntries) return;

    const toDelete = count - Math.floor(this.maxEntries * 0.9);
    const tx = db.transaction(STORE_NAME, 'readwrite');
    let cursor = await tx.store.index('by-accessed').openCursor();
    let deleted = 0;

    while (cursor && deleted < toDelete) {
      await cursor.delete();
      deleted++;
      cursor = await cursor.continue();
    }
    await tx.done;
  }

  async getStats(): Promise<CacheStats> {
    try {
      const db = await this.getDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      let entryCount = 0;
      let approxBytes = 0;
      let cursor = await tx.store.openCursor();
      while (cursor) {
        entryCount++;
        approxBytes += cursor.value.approxBytes;
        cursor = await cursor.continue();
      }
      await tx.done;
      return { entryCount, approxBytes };
    } catch {
      return { entryCount: 0, approxBytes: 0 };
    }
  }

  async clear(): Promise<void> {
    this.memory.clear();
    try {
      const db = await this.getDb();
      await db.clear(STORE_NAME);
    } catch {
      // Ignore
    }
  }
}
