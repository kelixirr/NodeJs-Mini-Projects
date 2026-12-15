class CacheNode<K, V> {
  key: K;
  value: V;
  prev: CacheNode<K, V> | null;
  next: CacheNode<K, V> | null;

  constructor(key: K, value: V) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

class LRUCache<K, V> {
  hits: number;
  misses: number;
  map: Map<K, CacheNode<K, V>>;
  private head: CacheNode<K, V>;
  private tail: CacheNode<K, V>;
  capacity: number;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1)
      throw new Error("Capacity must be an integer greater than zero");

    this.hits = 0;
    this.misses = 0;
    this.capacity = capacity;
    this.map = new Map();
    this.head = new CacheNode<K, V>(null as unknown as K, null as unknown as V);
    this.tail = new CacheNode<K, V>(null as unknown as K, null as unknown as V);
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  get(key: K): V | undefined {
    const node = this.map.get(key);
    if (node) {
      this.hits += 1;
      this.removeNode(node);
      this.addToFront(node);
      return node.value;
    }
    this.misses += 1;
    return undefined;
  }

  put(key: K, value: V): void {
    const existing = this.map.get(key);

    if (existing) {
      existing.value = value;
      this.removeNode(existing);
      this.addToFront(existing);
      return;
    }

    const newNode = new CacheNode(key, value);
    this.map.set(key, newNode);
    this.addToFront(newNode);

    if (this.map.size > this.capacity) {
      const lruNode = this.tail.prev!;
      this.removeNode(lruNode);
      this.map.delete(lruNode.key);
    }
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  delete(key: K): boolean {
    const node = this.map.get(key);
    if (!node) return false;
    this.map.delete(key);
    this.removeNode(node);
    return true;
  }

  clear(): void {
    this.map.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
    this.hits = 0;
    this.misses = 0;
  }

  keys(): K[] {
    let curr = this.head.next;
    let arr: K[] = [];
    while (curr && curr !== this.tail) {
      arr.push(curr.key);
      curr = curr.next;
    }
    return arr;
  }

  get size(): number {
    return this.map.size;
  }

  get stats() {
    const total = this.hits + this.misses;
    const hitRates =
      total === 0 ? "0.00%" : `${((this.hits / total) * 100).toFixed(2)}%`;

    return hitRates;
  }

  private removeNode(node: CacheNode<K, V>) {
    const prevNode = node.prev!;
    const nextNode = node.next!;

    prevNode.next = nextNode;
    nextNode.prev = prevNode;
  }

  private addToFront(node: CacheNode<K, V>) {
    const first = this.head.next!;
    node.prev = this.head;
    node.next = first;
    first.prev = node;
    this.head.next = node;
  }
}
