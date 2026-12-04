// Run with: npm run benchmark
// Array.find checks bookings one by one: O(n). Map.get hashes the key: O(1) on average.

import { randomInt } from 'node:crypto';
import { newReference } from '../src/domain/ids.js';

const BOOKINGS = 100_000;
const LOOKUPS = 500;

const list = [];
const map = new Map();
while (list.length < BOOKINGS) {
  const reference = newReference();
  if (map.has(reference)) continue;
  const booking = { reference };
  list.push(booking);
  map.set(reference, booking);
}

const targets = Array.from({ length: LOOKUPS }, () => list[randomInt(BOOKINGS)].reference);

function time(label, lookup) {
  let found = 0;
  const start = performance.now();
  for (const reference of targets) {
    if (lookup(reference)) found += 1;
  }
  const ms = performance.now() - start;
  console.log(`${label.padEnd(12)} ${ms.toFixed(3).padStart(10)} ms for ${found} of ${LOOKUPS} lookups`);
  return ms;
}

console.log(`${BOOKINGS.toLocaleString('en-US')} bookings in memory\n`);
const findMs = time('Array.find', (ref) => list.find((booking) => booking.reference === ref));
const mapMs = time('Map.get', (ref) => map.get(ref));
console.log(`\nMap.get was about ${Math.round(findMs / mapMs).toLocaleString('en-US')}x faster.`);
