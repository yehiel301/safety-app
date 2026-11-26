// Reads dates from a scanned page (photo or PDF) with Tesseract (Hebrew + English).
// Needs internet the first time (the OCR engine and the Hebrew data are downloaded and then cached).
import { isoDate, today, addMonths, toast } from './util.js';

const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFW = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const loaded = {};
function script(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('אין חיבור לאינטרנט')); document.head.append(s); });
  return loaded[src];
}

async function pdfFirstPage(blob) {
  await script(PDFJS);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW;
  const pdf = await window.pdfjsLib.getDocument({ data: await blob.arrayBuffer() }).promise;
  const page = await pdf.getPage(1);
  const vp = page.getViewport({ scale: 2.2 });
  const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return c;
}

export async function ocrText(blob, onProgress) {
  await script(TESS);
  const src = blob.type === 'application/pdf' ? await pdfFirstPage(blob) : blob;
  const res = await window.Tesseract.recognize(src, 'heb+eng', { logger: m => onProgress && m.status === 'recognizing text' && onProgress(m.progress) });
  return res.data.text || '';
}

// all dates in the text: 12/03/2026, 12.3.26, 12-03-2026
export function findDates(text) {
  const out = new Set();
  const re = /(?<!\d)(\d{1,2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{4}|\d{2})(?!\d)/g;
  let m;
  while ((m = re.exec(text))) {
    let [, d, mo, y] = m.map(Number); if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) continue;
    out.add(isoDate(new Date(y, mo - 1, d)));
  }
  return [...out].sort();
}

// suggestion: the latest past date is the check date; a future date (if any) is the expiry, else check + months
export function suggestDates(dates, months = 3) {
  const t = today();
  const past = dates.filter(d => d <= t), fut = dates.filter(d => d > t);
  const check = past.length ? past[past.length - 1] : (dates[0] || null);
  const expiry = fut.length ? fut[fut.length - 1] : (check ? addMonths(check, months) : null);
  return { check, expiry };
}

export async function scanDates(blob, months, onProgress) {
  try {
    const text = await ocrText(blob, onProgress);
    const dates = findDates(text);
    return { text, dates, ...suggestDates(dates, months) };
  } catch (e) { toast('הקריאה האוטומטית נכשלה: ' + (e.message || e)); return { text: '', dates: [], check: null, expiry: null, error: true }; }
}
