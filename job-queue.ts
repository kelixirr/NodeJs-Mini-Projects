// This is our Binary Min-Heap class using a flat, 0-indexed array.
// What it is: Keeps the highest-priority (smallest) element at index 0 according to a caller-supplied `compare(a, b)` function. Powers our Priority Job Queue so workers can enqueue new tasks and extract the next highest-priority task in O(log n) time, avoiding the O(n log n) cost of re-sorting the queue on every insert.

class MinHeap<T> {
  private readonly heap: T[] = [];
  private readonly compare: (a: T, b: T) => number;

  constructor(compare: (a: T, b: T) => number) {
    this.compare = compare;
  }

  get size(): number {
    return this.heap.length;
  }

  // adds
  push(item: T): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1); // re-adjust the tree
  }

  // removes the highest priority item from the heap and returns it for processing
  pop(): T | undefined {
    if (this.heap.length === 0) return undefined;
    if (this.heap.length === 1) return this.heap.pop();

    const root = this.heap[0]!;
    this.heap[0] = this.heap.pop()!;
    this.sinkDown(0); // to re-adjust the tree after highest-priroty task is gone
    return root;
  }

  peek(): T | undefined {
    return this.heap[0];
  }

  private bubbleUp(i: number): void {
    let curr = i;

    while (curr > 0) {
      const parent = Math.floor((curr - 1) / 2);

      // if parent is greater than current index swap
      if (this.compare(this.heap[parent]!, this.heap[curr]!) > 0) {
        const temp = this.heap[curr]!;
        this.heap[curr] = this.heap[parent]!;
        this.heap[parent] = temp;
        // set the current index for the new position and repeat
        curr = parent;
      } else {
        break;
      }
    }
  }

  // this is to ensure every parent in the tree is smaller than its children
  private sinkDown(i: number): void {
    const bound = this.heap.length;
    let curr = i;

    while (true) {
      const left = 2 * curr + 1;
      const right = 2 * curr + 2;
      let smallest = curr;

      // Check if left child exists and is smaller than current smallest value
      if (
        left < bound &&
        this.compare(this.heap[left]!, this.heap[smallest]!) < 0
      ) {
        smallest = left;
      }

      // same for right child
      if (
        right < bound &&
        this.compare(this.heap[right]!, this.heap[smallest]!) < 0
      ) {
        smallest = right;
      }

      // if none of them are smaller exit out
      if (smallest === curr) {
        break;
      }

      // simply swapping the values
      const temp = this.heap[curr]!;
      this.heap[curr] = this.heap[smallest]!;
      this.heap[smallest] = temp;
      curr = smallest;
    }
  }
}

// PRIORITY JOB QUEUE (Bounded Concurrency + Exponential Backoff)

interface JobQueueOptions {
  // Maximum number of async jobs allowed to execute at the exact same time
  concurrency: number;
  // How many times to retry a failing job after its initial attempt
  maxRetries?: number;
  // Starting delay in ms before retry #1; doubles on each retry (default: 100)
  baseBackoffMs?: number;
}

// Internal Job
interface InternalJob<T> {
  id: string;
  // Lower number = higher urgency
  priority: number;
  // Auto-incrementing arrival ticket
  seq: number;
  // Counts how many times this job has failed so far
  attempts: number;
  // The actual async work function supplied by the caller
  task: () => Promise<T>;
  // Saved `resolve` callback belonging to the Promise returned by enqueue()
  resolve: (value: T) => void;
  // Saved `reject` callback belonging to the Promise returned by enqueue()
  reject: (reason: unknown) => void;
}

class JobQueue<T> {
  private readonly heap: MinHeap<InternalJob<T>>; // heap we created above
  private readonly concurrency: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private running = 0; // count for active jobs that are being executed
  private nextSeq = 0; // counter for each enqueue

  constructor(options: JobQueueOptions) {
    if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
      throw new Error("concurrency must be an integer >= 1");
    }

    const maxRetries = options.maxRetries ?? 2;
    const baseBackoffMs = options.baseBackoffMs ?? 100;

    if (!Number.isInteger(maxRetries) || maxRetries < 0) {
      throw new Error("maxRetries must be an integer >= 0");
    }
    if (!Number.isFinite(baseBackoffMs) || baseBackoffMs < 0) {
      throw new Error("baseBackoffMs must be a finite number >= 0");
    }

    this.concurrency = options.concurrency;
    this.maxRetries = maxRetries;
    this.baseBackoffMs = baseBackoffMs;

    // this will sort by priroty first if equal then by sequence.
    this.heap = new MinHeap<InternalJob<T>>(
      (a, b) => a.priority - b.priority || a.seq - b.seq,
    );
  }

  // wiating jobs counts
  get pending(): number {
    return this.heap.size;
  }

  // active jobs counts
  get active(): number {
    return this.running;
  }

  enqueue(id: string, priority: number, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job: InternalJob<T> = {
        id,
        priority,
        seq: this.nextSeq++, // Stamp with current ticket number, then increment
        attempts: 0,
        task,
        resolve,
        reject,
      };

      this.heap.push(job);
      this.drain();
    });
  }

  private drain(): void {
    // Keep launching jobs while we have free slots
    while (this.running < this.concurrency && this.heap.size > 0) {
      const job = this.heap.pop()!; // get the priortity work
      this.running += 1; // get a concurrency slot
      void this.execute(job); // without await to fill the remaing slots
    }
  }

  private async execute(job: InternalJob<T>): Promise<void> {
    try {
      const result = await job.task();
      job.resolve(result);
    } catch (error: unknown) {
      job.attempts += 1; // failed attemots

      if (job.attempts <= this.maxRetries) {
        // Exponential backoff
        const delayMs = this.baseBackoffMs * 2 ** (job.attempts - 1);
        setTimeout(() => {
          this.heap.push(job);
          this.drain();
        }, delayMs);
      } else {
        job.reject(error); // retries exahusted
      }
    } finally {
      this.running -= 1;
      this.drain(); // get the next highest prority job from the heap
    }
  }
}
