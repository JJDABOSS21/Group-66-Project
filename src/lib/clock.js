export function createSystemClock() {
  return { now: () => new Date() };
}

export class Clock {
  constructor(initial = new Date()) {
    this.value = initial instanceof Date ? new Date(initial) : new Date(initial);
  }

  now() {
    return new Date(this.value);
  }

  set(value) {
    this.value = value instanceof Date ? new Date(value) : new Date(value);
  }

  advance(milliseconds) {
    this.value = new Date(this.value.getTime() + milliseconds);
  }
}

export function createClock(initial = new Date()) {
  if (typeof initial === 'function') return { now: initial };
  return new Clock(initial);
}
