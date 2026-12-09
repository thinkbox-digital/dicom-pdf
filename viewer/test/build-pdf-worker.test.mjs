import assert from 'node:assert/strict';
import {copyFile, mkdtemp, readFile, rm, symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildPdfWorker} from '../build-pdf-worker.mjs';

test('the packaged PDF worker supports DICOM requests with symlinked dependencies', async () => {
  const viewer = fileURLToPath(new URL('../', import.meta.url));
  const checkout = await mkdtemp(path.join(os.tmpdir(), 'dicom-pdf-worker-'));
  try {
    await symlink(path.join(viewer, 'node_modules'), path.join(checkout, 'node_modules'), 'junction');
    for (const name of ['pdf-attachment-stream.mjs', 'pdf-security-inspection.js', 'pdf-archival-inspection.js']) {
      await copyFile(path.join(viewer, name), path.join(checkout, name));
    }
    const output = path.join(checkout, 'pdf.worker.mjs');
    await buildPdfWorker(checkout, output);
    const bundle = await readFile(output, 'utf8');
    for (const action of ['DicomAttachmentIndex', 'DicomReadAttachment', 'DicomSecurityFacts', 'DicomArchivalRevisions']) {
      assert.ok(bundle.includes(`handler.on("${action}"`), `Missing worker handler ${action}`);
    }
  } finally {
    await rm(checkout, {recursive: true, force: true});
  }
});
