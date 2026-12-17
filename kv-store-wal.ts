import fs, { type FileHandle } from "node:fs/promises";
import path from "node:path";


type WalRecord =
  | { action: "set"; key: string; value: string }
  | { action: "delete"; key: string };

function isWalRecord(value: unknown): value is WalRecord {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (obj.action === "set") {
    return typeof obj.key === "string" && typeof obj.value === "string";
  }
  if (obj.action === "delete") {
    return typeof obj.key === "string";
  }
  return false;
}

class KVStore {
  private store: Map<string, string>;
  private handle: FileHandle | null;
  private filePath: string;

  constructor(filePath: string) {
    this.store = new Map<string, string>();
    this.handle = null;
    this.filePath = path.resolve(filePath);
  }

  async open(): Promise<void> {
    if (this.handle) return;
    let hadCorruptedTail = false;

    try {
      const content = await fs.readFile(this.filePath, "utf8");
      const lines = content.split("\n").filter((line) => line.trim() !== "");

      for (let i = 0; i < lines.length; i++) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(lines[i]!);
        } catch (err) {
          // A broken LAST line
          if (i === lines.length - 1) {
            hadCorruptedTail = true;
            break;
          }
          // A broken line in the MIDDLE
          throw err;
        }

        if (!isWalRecord(parsed)) {
          throw new Error(`Invalid WAL record at line ${i + 1}`);
        }

        if (parsed.action === "set") {
          this.store.set(parsed.key, parsed.value);
        } else {
          this.store.delete(parsed.key);
        }
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }

    this.handle = await fs.open(this.filePath, "a");

    if (hadCorruptedTail) {
      await this.compact();
    }
  }

  get(key: string): string | undefined {
    return this.store.get(key);
  }

  async set(key: string, value: string): Promise<void> {
    if (!this.handle) {
      throw new Error("Store is not open. Call open() first.");
    }

    const record: WalRecord = { action: "set", key, value };
    await this.handle.write(JSON.stringify(record) + "\n", null, "utf8");
    await this.handle.datasync();
    this.store.set(key, value);
  }

  async delete(key: string): Promise<boolean> {
    if (!this.handle) {
      throw new Error("Store is not open. Call open() first.");
    }
    if (!this.store.has(key)) return false;
    const record: WalRecord = { action: "delete", key };
    await this.handle.write(JSON.stringify(record) + "\n", null, "utf8");
    await this.handle.datasync();
    return this.store.delete(key);
  }

  async compact(): Promise<void> {
    if (!this.handle) {
      throw new Error("Store is not open. Call open() first.");
    }

    const tempPath = `${this.filePath}.tmp`;
    const tempHandle = await fs.open(tempPath, "w");

    try {
      for (const [key, value] of this.store.entries()) {
        const record: WalRecord = { action: "set", key, value };
        await tempHandle.write(JSON.stringify(record) + "\n", null, "utf8");
      }
      await tempHandle.datasync();
    } finally {
      await tempHandle.close();
    }

    await this.handle.close();
    this.handle = null;
    await fs.rename(tempPath, this.filePath);
    this.handle = await fs.open(this.filePath, "a");
  }

  async close(): Promise<void> {
    if (!this.handle) return;
    await this.handle.close();
    this.handle = null;
  }
}
