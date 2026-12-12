export async function promisePool<T>(tasks: Array<() => Promise<T>>, workers: number) {
  if (workers <= 0) throw new Error("requires at least 1 worker");
  if (tasks.length === 0) return [];

  const requiredWorkers = Math.min(workers, tasks.length);
  let nextIndex = 0;

  const results: T[] = [];

  const worker = async () => {
    while (nextIndex < tasks.length) {
      const currentIndex = nextIndex++;
      const task = tasks[currentIndex];
      if (!task) break;
      const res = await task();
      results[currentIndex] = res;
    }
  };

  const pool = Array.from(
    {
      length: requiredWorkers,
    },
    () => worker(),
  );

  await Promise.all(pool);

  return results;
}
