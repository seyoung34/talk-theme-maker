/**
 * 순수 TypeScript ISO/IEC 18004 QR 코드 생성기 (외부 API·의존성 없음).
 *
 * Byte 모드 + 오류정정 레벨 M(15%) + 버전 1~6(최대 106바이트 UTF-8)을 지원한다.
 * 짧은 핸드오프 URL(`/account#exports` 등)을 로컬에서 선명한 흑백 SVG로 그리기 위한 용도다.
 */

export type QrMatrix = {
  size: number;
  modules: boolean[][];
};

type VersionSpec = {
  version: number;
  totalDataCodewords: number;
  ecCodewordsPerBlock: number;
  numBlocks: number;
  alignmentCenters: readonly number[];
};

// ISO/IEC 18004 Table 9 (Error Correction Level M, versions 1-6)
const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, totalDataCodewords: 16, ecCodewordsPerBlock: 10, numBlocks: 1, alignmentCenters: [] },
  { version: 2, totalDataCodewords: 28, ecCodewordsPerBlock: 16, numBlocks: 1, alignmentCenters: [6, 18] },
  { version: 3, totalDataCodewords: 44, ecCodewordsPerBlock: 26, numBlocks: 1, alignmentCenters: [6, 22] },
  { version: 4, totalDataCodewords: 64, ecCodewordsPerBlock: 18, numBlocks: 2, alignmentCenters: [6, 26] },
  { version: 5, totalDataCodewords: 86, ecCodewordsPerBlock: 24, numBlocks: 2, alignmentCenters: [6, 30] },
  { version: 6, totalDataCodewords: 108, ecCodewordsPerBlock: 16, numBlocks: 4, alignmentCenters: [6, 34] },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeEcCodewords(data: Uint8Array, ecCount: number): Uint8Array {
  const generator = buildGeneratorPoly(ecCount);
  const remainder = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ remainder[0];
    remainder.copyWithin(0, 1);
    remainder[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        remainder[j] ^= gfMul(generator[j + 1], factor);
      }
    }
  }
  return remainder;
}

function pickVersion(byteLength: number): VersionSpec {
  // Byte mode: 4-bit mode + 8-bit count (versions 1-9) + 8*byteLength + up to 4-bit terminator
  const minBytes = Math.ceil((4 + 8 + byteLength * 8) / 8);
  const spec = VERSION_SPECS.find((entry) => entry.totalDataCodewords >= minBytes);
  if (!spec) {
    throw new RangeError(`QR payload too long (${byteLength} bytes). Max supported is 106 bytes.`);
  }
  return spec;
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i -= 1) {
      bits.push((value >>> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  // Character count (8 bits for versions 1-9)
  pushBits(bytes.length, 8);
  for (const byte of bytes) {
    pushBits(byte, 8);
  }

  const maxBits = spec.totalDataCodewords * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(spec.totalDataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) {
      val = (val << 1) | bits[i + j];
    }
    codewords[byteIdx] = val;
    byteIdx += 1;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < spec.totalDataCodewords) {
    codewords[byteIdx] = padBytes[padIdx % 2];
    byteIdx += 1;
    padIdx += 1;
  }

  return codewords;
}

function interleaveBlocks(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const blockDataLen = Math.floor(spec.totalDataCodewords / spec.numBlocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  for (let b = 0; b < spec.numBlocks; b += 1) {
    const start = b * blockDataLen;
    const block = data.slice(start, start + blockDataLen);
    dataBlocks.push(block);
    ecBlocks.push(computeEcCodewords(block, spec.ecCodewordsPerBlock));
  }

  const out: number[] = [];
  for (let i = 0; i < blockDataLen; i += 1) {
    for (let b = 0; b < spec.numBlocks; b += 1) {
      out.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (let b = 0; b < spec.numBlocks; b += 1) {
      out.push(ecBlocks[b][i]);
    }
  }

  return new Uint8Array(out);
}

function createMatrix(size: number) {
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setModule = (row: number, col: number, dark: boolean, reserve = true) => {
    if (row < 0 || row >= size || col < 0 || col >= size) return;
    modules[row][col] = dark;
    if (reserve) reserved[row][col] = true;
  };

  return { modules, reserved, setModule };
}

function placeFinderPattern(
  setModule: (row: number, col: number, dark: boolean) => void,
  top: number,
  left: number,
) {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      if (!inOuter) {
        setModule(top + r, left + c, false);
        continue;
      }
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      setModule(top + r, left + c, isBorder || isCenter);
    }
  }
}

function placeAlignmentPattern(
  setModule: (row: number, col: number, dark: boolean) => void,
  centerRow: number,
  centerCol: number,
) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const dist = Math.max(Math.abs(r), Math.abs(c));
      setModule(centerRow + r, centerCol + c, dist !== 1);
    }
  }
}

function placeFormatInfo(
  setModule: (row: number, col: number, dark: boolean) => void,
  size: number,
  maskPattern: number,
) {
  // Error correction level M = 00
  const data = (0b00 << 3) | (maskPattern & 0b111);
  let bits = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((bits >>> i) & 1) {
      bits ^= poly << (i - 10);
    }
  }
  const format = ((data << 10) | bits) ^ 0b101010000010010;

  // Bit 14 (MSB) to bit 0 (LSB)
  for (let i = 0; i <= 5; i += 1) {
    setModule(8, i, Boolean((format >>> (14 - i)) & 1));
  }
  setModule(8, 7, Boolean((format >>> 8) & 1));
  setModule(8, 8, Boolean((format >>> 7) & 1));
  setModule(7, 8, Boolean((format >>> 6) & 1));
  for (let i = 0; i <= 5; i += 1) {
    setModule(5 - i, 8, Boolean((format >>> (5 - i)) & 1));
  }

  for (let i = 0; i <= 6; i += 1) {
    setModule(size - 1 - i, 8, Boolean((format >>> (14 - i)) & 1));
  }
  for (let i = 0; i <= 7; i += 1) {
    setModule(8, size - 8 + i, Boolean((format >>> (7 - i)) & 1));
  }
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function computePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;

  // Rule 1: Runs of 5+ same color
  for (let r = 0; r < n; r += 1) {
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (modules[r][c] === modules[r - 1][c]) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const val = modules[r][c];
      if (
        modules[r][c + 1] === val &&
        modules[r + 1][c] === val &&
        modules[r + 1][c + 1] === val
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Finder-like pattern
  const p1 = [true, false, true, true, true, false, true, false, false, false, false];
  const p2 = [false, false, false, false, true, false, true, true, true, false, true];
  const matchLine = (getter: (idx: number) => boolean) => {
    for (let i = 0; i <= n - 11; i += 1) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k += 1) {
        const v = getter(i + k);
        if (v !== p1[k]) m1 = false;
        if (v !== p2[k]) m2 = false;
        if (!m1 && !m2) break;
      }
      if (m1 || m2) penalty += 40;
    }
  };
  for (let r = 0; r < n; r += 1) matchLine((c) => modules[r][c]);
  for (let c = 0; c < n; c += 1) matchLine((r) => modules[r][c]);

  // Rule 4: Dark module balance
  let darkCount = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (modules[r][c]) darkCount += 1;
    }
  }
  const percent = (darkCount * 100) / (n * n);
  const prev5 = Math.floor(percent / 5) * 5;
  const next5 = prev5 + 5;
  penalty += Math.min(Math.abs(prev5 - 50), Math.abs(next5 - 50)) * 2;

  return penalty;
}

export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = pickVersion(bytes.length);
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const finalCodewords = interleaveBlocks(dataCodewords, spec);
  const size = 17 + spec.version * 4;

  const { modules, reserved, setModule } = createMatrix(size);

  // Finder patterns + separators
  placeFinderPattern(setModule, 0, 0);
  placeFinderPattern(setModule, 0, size - 7);
  placeFinderPattern(setModule, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    if (!reserved[6][i]) setModule(6, i, dark);
    if (!reserved[i][6]) setModule(i, 6, dark);
  }

  // Alignment patterns (skip corners overlapping finder patterns)
  const centers = spec.alignmentCenters;
  for (const r of centers) {
    for (const c of centers) {
      const overlapsTopLeft = r <= 8 && c <= 8;
      const overlapsTopRight = r <= 8 && c >= size - 9;
      const overlapsBottomLeft = r >= size - 9 && c <= 8;
      if (overlapsTopLeft || overlapsTopRight || overlapsBottomLeft) continue;
      placeAlignmentPattern(setModule, r, c);
    }
  }

  // Reserve format information areas + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (!reserved[8][i]) setModule(8, i, false);
    if (!reserved[i][8]) setModule(i, 8, false);
  }
  for (let i = 0; i <= 7; i += 1) {
    if (!reserved[8][size - 1 - i]) setModule(8, size - 1 - i, false);
  }
  for (let i = 0; i <= 6; i += 1) {
    if (!reserved[size - 1 - i][8]) setModule(size - 1 - i, 8, false);
  }
  setModule(4 * spec.version + 9, 8, true);

  // Place data bits in zig-zag columns
  let bitIndex = 0;
  const totalBits = finalCodewords.length * 8;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset += 1) {
        const c = col - offset;
        if (reserved[row][c]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          const byte = finalCodewords[bitIndex >>> 3];
          dark = Boolean((byte >>> (7 - (bitIndex & 7))) & 1);
          bitIndex += 1;
        }
        modules[row][c] = dark;
      }
    }
    upward = !upward;
  }

  // Evaluate masks and pick lowest penalty
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules: boolean[][] = modules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (reserved[r][c] ? val : maskBit(mask, r, c) ? !val : val)),
    );
    const setCandidate = (r: number, c: number, dark: boolean) => {
      candidate[r][c] = dark;
    };
    placeFormatInfo(setCandidate, size, mask);
    const penalty = computePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  // Re-ensure format info on bestModules (already applied for bestMask)
  void bestMask;
  return { size, modules: bestModules };
}

/**
 * QR 매트릭스를 단일 `<path>` 데이터 문자열로 변환한다.
 * 개별 `<rect>` 수백 개보다 DOM 노드가 적고 서브픽셀 틈새가 생기지 않는다.
 */
export function qrMatrixToSvgPath(matrix: QrMatrix, quietZone = 2): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    const y = r + quietZone;
    let c = 0;
    while (c < matrix.size) {
      if (!matrix.modules[r][c]) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < matrix.size && matrix.modules[r][c]) {
        c += 1;
      }
      const width = c - start;
      parts.push(`M${start + quietZone},${y}h${width}v1h-${width}z`);
    }
  }
  return parts.join("");
}
