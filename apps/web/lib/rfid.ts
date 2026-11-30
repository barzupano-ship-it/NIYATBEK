export const RFID_EVENT = 'smartpark:rfid';

export function cleanUid(raw: string) {
  return raw.trim().toUpperCase().replace(/[\s_]/g, '');
}

export function isReaderUid(value: string) {
  const uid = cleanUid(value);
  return /^[A-Z0-9:-]{4,64}$/.test(uid);
}

export function emitRfidScan(uid: string) {
  window.dispatchEvent(new CustomEvent(RFID_EVENT, { detail: cleanUid(uid) }));
}
