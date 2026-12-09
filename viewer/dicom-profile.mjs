/* SPDX-License-Identifier: Apache-2.0 */

const profiles = new Set(['dicom-2d-intraoral', 'dicom-images']);
const roles = new Set(['archival-master', 'deidentified-copy']);

export function classifyDicomManifest(manifest, marker) {
  const legacy = manifest?.schemaVersion === 1 && typeof manifest.creator === 'string' &&
    manifest.creator.startsWith('dicom-pdf');
  if (!marker && !legacy && !profiles.has(manifest?.profile)) return null;
  if (![1, 2].includes(manifest?.schemaVersion) || !Array.isArray(manifest.images)) {
    return { issue: 'Unsupported dicom manifest version or image inventory.' };
  }
  if (manifest.schemaVersion === 2) {
    const supported = manifest.profile === 'dicom-2d-intraoral'
      ? manifest.profileVersion === '0.2.0'
      : manifest.profile === 'dicom-images' && ['0.3.0', '0.4.0'].includes(manifest.profileVersion);
    if (!supported) return { issue: 'Unsupported DICOM profile version.' };
    if (!roles.has(manifest.sourceRole)) return { issue: 'Unknown source role.' };
  }
  return { issue: null };
}
