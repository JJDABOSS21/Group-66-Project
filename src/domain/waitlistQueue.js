// A first-in-first-out queue built from a linked list.
// enqueue, dequeue, peek and size are all O(1).

class Node {
  constructor(value) {
    this.value = value;
    this.next = null;
  }
}

export class Queue {
  #head = null;
  #tail = null;
  #size = 0;

  get size() {
    return this.#size;
  }

  enqueue(value) {
    const node = new Node(value);
    if (this.#tail) {
      this.#tail.next = node;
    } else {
      this.#head = node;
    }
    this.#tail = node;
    this.#size += 1;
  }

  // Returns undefined when the queue is empty.
  dequeue() {
    if (!this.#head) return undefined;
    const { value } = this.#head;
    this.#head = this.#head.next;
    if (!this.#head) this.#tail = null;
    this.#size -= 1;
    return value;
  }

  // Returns undefined when the queue is empty.
  peek() {
    return this.#head?.value;
  }
}
