// In this project we will implement tocken bucket algorithn to rate limit a client request based on their IP. we will only allow a certain number of requests per window.

import http from "node:http";

// token bucket algorithm class

type clientsData = {
  tokens: number;
  lastRefillMs: number;
  lastSeenMs: number;
};

class TokenBucketLimiter {
  capacity: number;
  refillRatePerSec: number;
  clientsMap: Map<string, clientsData>;

  constructor(capacity: number, refillRatePerSec: number) {
    if (
      !Number.isInteger(capacity) ||
      !Number.isInteger(refillRatePerSec) ||
      capacity < 1 ||
      refillRatePerSec <= 0
    )
      throw new Error("Capacity and refill rate should be gretaer than 0");

    this.capacity = capacity;
    this.refillRatePerSec = refillRatePerSec;
    this.clientsMap = new Map<string, clientsData>();
  }

  consume(key: string) {
    const data = this.clientsMap.get(key);
    const now = performance.now();

    // if ip is notin the map
    if (!data) {
      this.clientsMap.set(key, {
        tokens: this.capacity - 1,
        lastRefillMs: now,
        lastSeenMs: now,
      });

      return {
        allowed: true,
        remaining: this.capacity - 1,
        retryAfterSec: 0,
      };
    }

    // how much time has passed since last refill
    const elapsedSeconds = (now - data.lastRefillMs) / 1000;
    // refill tokens - how many tokens to fill
    const refillTokens = elapsedSeconds * this.refillRatePerSec;
    // refill bucket without overflowing the capacity
    data.tokens = Math.min(
      this.capacity,
      data.tokens + refillTokens, // adding old + new ones
    );

    data.lastRefillMs = now;
    data.lastSeenMs = now;

    // if one or more tokens are avaialble
    if (data.tokens >= 1) {
      data.tokens -= 1;
      return {
        allowed: true,
        remaining: Math.floor(data.tokens),
        retryAfterSec: 0,
      };
    }

    // time required to get one token
    const retryAfterSec = (1 - data.tokens) / this.refillRatePerSec;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  cleanup(maxIdleMs: number) {
    const now = performance.now();
    for (const [key, value] of this.clientsMap) {
      const idle = now - value.lastSeenMs;
      if (idle > maxIdleMs) {
        this.clientsMap.delete(key);
      }
    }
  }
}

const bucket = new TokenBucketLimiter(5, 1);

// removes old ips
setInterval(() => {
  bucket.cleanup(60_000);
}, 30_000).unref();

const server = http.createServer((req, res) => {
  const forwarded = req.headers["x-forwarded-for"];

  const clientIp =
    (typeof forwarded === "string"
      ? forwarded.split(",")[0]?.trim()
      : undefined) ??
    req.socket.remoteAddress ??
    "unknown";

  const path = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost:3000"}`,
  ).pathname;

  if (path === "/api/data" && req.method === "GET") {
    const checks = bucket.consume(clientIp);
    res.setHeader("X-RateLimit-Limit", String(bucket.capacity));
    res.setHeader("X-RateLimit-Remaining", String(checks.remaining));

    if (!checks.allowed) {
      res.writeHead(429, {
        "content-type": "application/json",
        "retry-after": String(Math.ceil(checks.retryAfterSec)),
      });

      res.end(
        JSON.stringify({
          error: `Too many requests. Retry after ${checks.retryAfterSec}s`,
        }),
      );

      return;
    }

    res.writeHead(200, {
      "content-type": "application/json",
    });
    res.end(JSON.stringify(`Tokens left ${checks.remaining}`));
    return;
  }

  res.writeHead(404, {
    "content-type": "application/json",
  });
  res.end(JSON.stringify("Page not found"));
  return;
});

server.listen(3000, () => {
  console.log("Server is listening on port 3000");
});
