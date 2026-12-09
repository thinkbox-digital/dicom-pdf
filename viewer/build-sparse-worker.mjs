/* SPDX-License-Identifier: Apache-2.0 */
import {createSparseChunkedStream,SPARSE_PDF_CACHE_LIMIT} from './shared/sparse-pdf-stream.mjs';

// Keep the common implementation independent of the PDF.js version-specific adapter.
const sparseStream = `
const SPARSE_PDF_CACHE_LIMIT = ${SPARSE_PDF_CACHE_LIMIT};
const createSparseChunkedStream = ${createSparseChunkedStream};
`;

export function useSparsePdfRanges(source) {
  function replace(expected, replacement) {
    const offset = source.indexOf(expected);
    if (offset === -1 || offset !== source.lastIndexOf(expected)) {
      throw new Error(`The DICOM PDF.js worker hook changed: ${expected.trim()}`);
    }
    source = source.slice(0, offset) + replacement + source.slice(offset + expected.length);
  }

  replace('  constructor(length, chunkSize, manager) {\n    super(new Uint8Array(length), 0, length, null);',
    '  constructor(length, chunkSize, manager, sparse = false) {\n    super(new Uint8Array(sparse ? 0 : length), 0, length, null);');
  replace('class ChunkedStreamManager {', `${sparseStream}
const SparseChunkedStream = createSparseChunkedStream(ChunkedStream, Stream, true);
function completePdfBytes(stream) {
  return stream instanceof SparseChunkedStream ? stream.getByteRange(0, stream.end) : stream.bytes;
}
class ChunkedStreamManager {`);
  replace('    this.stream = new ChunkedStream(this.length, this.chunkSize, this);',
    `    const ReadStream = args.sparseRanges && this.length > SPARSE_PDF_CACHE_LIMIT ? SparseChunkedStream : ChunkedStream;
    this.stream = new ReadStream(this.length, this.chunkSize, this);`);
  replace('      rangeChunkSize: args.rangeChunkSize\n',
    '      rangeChunkSize: args.rangeChunkSize,\n      sparseRanges: args.sparseRanges\n');
  replace('        pdfManagerArgs.disableAutoFetch ||= fullRequest.isStreamingSupported;',
    `        pdfManagerArgs.sparseRanges = pdfManagerArgs.disableAutoFetch && !fullRequest.isStreamingSupported && !cachedChunks.length;
        pdfManagerArgs.disableAutoFetch ||= fullRequest.isStreamingSupported;`);
  replace('        const uint8array = stream.buffer ? new Uint8Array(stream.buffer.buffer, 0, stream.bufferLength) : new Uint8Array(stream.bytes.buffer, stream.start, stream.end - stream.start);',
    `        const uint8array = stream.buffer ? new Uint8Array(stream.buffer.buffer, 0, stream.bufferLength)
          : stream instanceof SparseChunkedStream ? stream.getByteRange(stream.start, stream.end)
          : new Uint8Array(stream.bytes.buffer, stream.start, stream.end - stream.start);`);

  // The DICOM reader can explicitly open arbitrarily large image attachments.
  // Keep range storage sparse on first open while preserving complete reads
  // requested by xref repair or PDF.js itself instead of blocking cine stacks.
  replace('            length: stream.bytes.byteLength',
    '            length: stream instanceof SparseChunkedStream ? stream.end : stream.bytes.byteLength');
  for (const [expected, replacement] of [
    ['        return stream.bytes;\n      });\n    });', '        return completePdfBytes(stream);\n      });\n    });'],
    ['          return stream.bytes;\n        }', '          return completePdfBytes(stream);\n        }'],
    ['        return stream.bytes;\n      }\n', '        return completePdfBytes(stream);\n      }\n'],
    ['        originalData: stream.bytes,', '        originalData: completePdfBytes(stream),'],
  ]) replace(expected, replacement);
  return source;
}
