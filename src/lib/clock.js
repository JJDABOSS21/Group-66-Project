export function createClock(options = {}) {
  let initial;
  if (options instanceof Date) initial = options;
  else if (typeof options === 'number') initial = new Date(options);
  else if (typeof options === 'function') initial = null;
  else if (typeof options.now === 'function') initial = null;

  let current = typeof options === 'function'
    ? () => options()
    : typeof options?.now === 'function'
      ? () => options.now()
      : () => initial ?? new Date();

  return {
    now: () => new Date(current().getTime()),
    set(value) {
      const fixed = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(fixed.getTime())) throw new RangeError('Clock time must be a valid date');
      current = () => new Date(fixed.getTime());
      return this.now();
    },
    advance(milliseconds) {
      if (!Number.isFinite(milliseconds)) throw new RangeError('Clock advance must be a finite number');
      const next = new Date(this.now().getTime() + milliseconds);
      current = () => new Date(next.getTime());
      return this.now();
    },
  };
}

export const clock = createClock();

