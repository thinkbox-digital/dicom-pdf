// SPDX-License-Identifier: Apache-2.0

export const SPARSE_PDF_CACHE_LIMIT = 64 * 1024 ** 2;

// Keep only the fetched chunks of a range-only PDF. The original PDF.js class
// still tracks readiness, creates substreams, and requests missing data.
export function createSparseChunkedStream(ChunkedStream, Stream, leavePositionOnReadAll = false) {
  return class SparseChunkedStream extends ChunkedStream {
    chunks = new Map();
    requestedBytes = 0;

    constructor(length, chunkSize, manager) {
      super(length, chunkSize, manager, true);
    }

    reserveRange(begin, end) {
      if (end - begin > SPARSE_PDF_CACHE_LIMIT - this.requestedBytes) {
        return false;
      }
      this.requestedBytes += end - begin;
      return true;
    }

    onReceiveData(begin, data) {
      const end = begin + data.byteLength;
      const size = this.chunkSize;
      if (begin % size !== 0 || end > this.end || (end % size !== 0 && end !== this.end)) {
        throw new Error("Invalid PDF chunk boundaries.");
      }
      const bytes = new Uint8Array(data);
      for (let offset = 0; offset < bytes.length; offset += size) {
        const chunk = (begin + offset) / size;
        this.chunks.set(chunk, bytes.subarray(offset, offset + size));
        this._loadedChunks.add(chunk);
      }
    }

    onReceiveProgressiveData() {
      throw new Error("Sparse PDF streams require range-only input.");
    }

    getByte() {
      const position = this.pos;
      if (position >= this.end) return -1;
      this.ensureByte(position);
      const bytes = this.chunks.get(Math.floor(position / this.chunkSize));
      this.pos++;
      return bytes[position % this.chunkSize];
    }

    getBytes(length) {
      const end = length ? Math.min(this.pos + length, this.end) : this.end;
      const bytes = this.getByteRange(this.pos, end);
      if (length || !leavePositionOnReadAll) this.pos = end;
      return bytes;
    }

    getByteRange(begin, end) {
      begin = Math.max(0, begin);
      end = Math.min(this.end, end);
      if (end <= begin) return new Uint8Array();
      this.ensureRange(begin, end);
      const size = this.chunkSize;
      const first = Math.floor(begin / size);
      if (first === Math.floor((end - 1) / size)) {
        return this.chunks.get(first).subarray(begin % size, end - first * size);
      }
      const bytes = new Uint8Array(end - begin);
      for (let position = begin; position < end;) {
        const chunk = this.chunks.get(Math.floor(position / size));
        const offset = position % size;
        const part = chunk.subarray(offset, offset + end - position);
        bytes.set(part, position - begin);
        position += part.length;
      }
      return bytes;
    }

    clone() {
      const bytes = this.getByteRange(this.start, this.end).slice();
      return new Stream(bytes, 0, bytes.length, this.dict?.clone());
    }
  };
}
