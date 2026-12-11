const recordedText = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export function studyInventory(entries) {
  const studies = new Map();
  let unassigned = 0;
  for (const {fields} of entries) {
    const uid = recordedText(fields?.StudyInstanceUID);
    if (!uid) {
      unassigned++;
      continue;
    }
    const facts = [fields.PatientID, fields.StudyDate, fields.StudyDescription].map(recordedText);
    if (!studies.has(uid)) studies.set(uid, new Map());
    studies.get(uid).set(JSON.stringify(facts), facts);
  }
  return {studies, unassigned};
}

export function readZipImportReceipt(value) {
  if (value?.schemaVersion !== 1 || value.kind !== 'ZIP_IMPORT' || value.basis !== 'LOCAL_CONTAINER_EXTRACTION'
      || !recordedText(value.sourceName) || /[\\/]/.test(value.sourceName)
      || !Number.isSafeInteger(value.sourceBytes) || value.sourceBytes < 0
      || typeof value.sourceSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(value.sourceSha256)
      || value.containerEmbedded !== false || value.memberRoot !== 'contents/'
      || !Number.isSafeInteger(value.memberCount) || value.memberCount < 1 || value.memberCount > 2147483647
      || Object.keys(value).length !== 9) {
    throw new Error('Invalid ZIP import receipt.');
  }
  return value;
}

export function declaredPdfa(metadata) {
  const part = recordedText(metadata?.get('pdfaid:part'));
  const conformance = recordedText(metadata?.get('pdfaid:conformance')) ?? '';
  return /^[1-9]\d*$/.test(part ?? '') && /^[a-z]?$/i.test(conformance)
    ? `PDF/A-${part}${conformance.toLowerCase()}` : null;
}

export function recoveryFields(entry, embedded, schemaVersion) {
  const yesNo = value => value === true ? 'Yes' : value === false ? 'No' : 'Not recorded';
  return {
    'Source file': entry.sourcePath || entry.attachment,
    'Attachment': entry.attachment,
    'Supplied': yesNo(entry.supplied ?? (schemaVersion === 1 ? true : undefined)),
    'Embedded original': yesNo(embedded),
    ...(typeof entry.embedded === 'boolean' && entry.embedded !== embedded ? {'Recorded as embedded': yesNo(entry.embedded)} : {}),
    'PDF preview status': entry.status === 'rendered' ? 'Displayed' : entry.status ? 'Unavailable' : 'Not recorded',
    'Rejected for display': yesNo(entry.displayRejected),
    ...(entry.reason ? {'PDF preview details': entry.reason} : {}),
    'PDF reference page': entry.referencePage > 0 ? entry.referencePage : null,
    'Source frame': entry.sourceFrame ?? (schemaVersion === 1 && entry.status === 'rendered' ? '1 (legacy)' : 'None'),
    'SOP Instance UID': entry.sopInstanceUID || entry.fields?.SOPInstanceUID,
    'Original bytes': entry.size,
    'SHA-256': entry.sha256,
  };
}
