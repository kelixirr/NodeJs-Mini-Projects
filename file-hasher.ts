import fs from "node:fs/promises";
import path from "node:path";
import fsc from "node:fs";
import crypto from "node:crypto";
import { promisePool } from "./promise.pool.js";

// This project uses our promise-pool to fix os issue with reading large number of files at the same time. In this approach we use a promise pool with fixed number of workers to hash our files.

// helper function
const hashFile = async (filePath: string) => {
  const stream = fsc.createReadStream(filePath);
  const hash = crypto.createHash("sha256");
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return {
    file: path.basename(filePath),
    hash: hash.digest("hex"),
  };
};

// takes a directory path and returning the hash files of that directory
async function fileHasher(dirPath: string) {
  try {
    const resolvedDir = path.resolve(dirPath);
    const stats = await fs.stat(resolvedDir);

    if (!stats.isDirectory())
      throw new Error("Provided path is not a directory");

    const dirents = await fs.readdir(resolvedDir, {
      withFileTypes: true,
    });

    const tasks = [];

    for (const d of dirents) {
      if (d.isFile()) {
        tasks.push(() => hashFile(path.join(resolvedDir, d.name)));
      }
    }

    const now = performance.now();
    const result = await promisePool(tasks, 3);
    const end = performance.now();
    console.log("Time in miiliseconds it took for hashing files", end - now);

    return result;
  } catch (error) {
    console.log(error);
    process.exitCode = 1;
  }
}

const input = process.argv[2];

if (!input) {
  console.log("Please pass a directory");
} else {
  const output = await fileHasher(input);
  console.log(output);
}
