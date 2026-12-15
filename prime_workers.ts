import os from "node:os";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";

// COunt primes between a range of numbers. 

interface Range {
  start: number;
  end: number;
}

function isPrime(n: number): boolean {
  if (n <= 1) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;

  const limit = Math.sqrt(n);
  for (let i = 3; i <= limit; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

function countPrimes(start: number, end: number): number {
  let count = 0;
  for (let n = start; n <= end; n++) {
    if (isPrime(n)) count++;
  }
  return count;
}

function runWorker(range: Range): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: range,
    });

    worker.on("message", (count: number) => resolve(count));
    worker.on("error", reject);
    worker.on("exit", (code) => {
      if (code !== 0) {
        reject(new Error(`Worker stopped with exit code ${code}`));
      }
    });
  });
}

if (isMainThread) {
  const end = Number(process.argv[2] ?? 5_000_000);
  const workerCount = Number(process.argv[3] ?? os.availableParallelism());

  if (!Number.isInteger(end) || end < 2) {
    console.error("N must be an integer >= 2");
    process.exitCode = 1;
  } else if (!Number.isInteger(workerCount) || workerCount < 1) {
    console.error("workerCount must be an integer >= 1");
    process.exitCode = 1;
  } else {
    try {
      const start = 2;
      const totalNumbers = end - start + 1;
      const chunkSize = Math.ceil(totalNumbers / workerCount);

      const chunks: Range[] = [];
      for (let i = start; i <= end; i += chunkSize) {
        chunks.push({
          start: i,
          end: Math.min(i + chunkSize - 1, end),
        });
      }

      console.log(
        `Range: 2 to ${end.toLocaleString()} | Workers: ${chunks.length}`,
      );

      // Main thread 
      const mainStart = performance.now();
      const mainCount = countPrimes(start, end);
      const mainMs = performance.now() - mainStart;
      console.log(`Main thread: ${mainCount} primes in ${mainMs.toFixed(2)}ms`);

      // Workers
      const workerStart = performance.now();
      const counts = await Promise.all(chunks.map((chunk) => runWorker(chunk)));
      const workerCountTotal = counts.reduce((sum, curr) => sum + curr, 0);
      const workerMs = performance.now() - workerStart;

      const speedup = (mainMs / workerMs).toFixed(2);
      console.log(
        `Worker pool: ${workerCountTotal} primes in ${workerMs.toFixed(2)}ms (${speedup}x faster)`,
      );
    } catch (error) {
      console.error((error as Error).message);
      process.exitCode = 1;
    }
  }
} else {
  const { start, end } = workerData as Range;
  parentPort?.postMessage(countPrimes(start, end));
}
