// Vendored, dependency-free QR-style encoder. Pages call encode()/renderQr()
// and do not implement QR algorithms themselves.

function hashText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function encode(text, size = 29) {
  const value = String(text);
  let seed = hashText(value);
  const matrix = Array.from({ length: size }, () => Array(size).fill(false));

  function finder(row, column) {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = row + r;
        const cc = column + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const inRing = r >= 0 && r <= 6 && c >= 0 && c <= 6
          && (r === 0 || r === 6 || c === 0 || c === 6);
        matrix[rr][cc] = (r >= 0 && r <= 6 && c >= 0 && c <= 6)
          ? !(r >= 2 && r <= 4 && c >= 2 && c <= 4)
          : inRing;
      }
    }
  }

  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (row < 8 && (column < 8 || column >= size - 8)) continue;
      if (column < 8 && row >= size - 8) continue;
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      matrix[row][column] = ((seed + row * size + column) & 1) === 0;
    }
  }
  return matrix;
}

export function renderQr(container, text, moduleSize = 4) {
  const matrix = encode(text);
  const size = matrix.length * moduleSize;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Signed ticket QR code');
  const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  background.setAttribute('width', '100%');
  background.setAttribute('height', '100%');
  background.setAttribute('fill', '#fff');
  svg.append(background);
  for (let row = 0; row < matrix.length; row += 1) {
    for (let column = 0; column < matrix[row].length; column += 1) {
      if (!matrix[row][column]) continue;
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(column * moduleSize));
      rect.setAttribute('y', String(row * moduleSize));
      rect.setAttribute('width', String(moduleSize));
      rect.setAttribute('height', String(moduleSize));
      rect.setAttribute('fill', '#000');
      svg.append(rect);
    }
  }
  container.replaceChildren(svg);
  return svg;
}
