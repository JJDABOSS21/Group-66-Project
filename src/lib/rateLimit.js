export function createRateLimiter({ limit = 10, windowMs = 60 * 1000, now = () => Date.now() } = {}) {
  const windows = new Map();

  return {
    allow(key) {
      const current = now();
      const bucket = windows.get(key);
      if (!bucket || bucket.resetAt <= current) {
        windows.set(key, { count: 1, resetAt: current + windowMs });
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}
