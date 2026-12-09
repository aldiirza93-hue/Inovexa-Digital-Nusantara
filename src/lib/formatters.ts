import { Timestamp } from 'firebase/firestore';

const JAKARTA_TZ = 'Asia/Jakarta';

export function toDate(value: Timestamp | Date | string | number | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate();
  }
  const parsed = new Date(value as string | number);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/** Returns YYYY-MM-DD in Asia/Jakarta timezone */
export function getJakartaDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/** Returns YYYYMMDD in Asia/Jakarta timezone for ticket sequence IDs */
export function getJakartaCompactDateKey(date: Date = new Date()): string {
  return getJakartaDateKey(date).replace(/-/g, '');
}

export function formatJakartaDate(value: Timestamp | Date | string | null | undefined): string {
  const d = toDate(value);
  if (!d) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: JAKARTA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatJakartaTime(value: Timestamp | Date | string | null | undefined): string {
  const d = toDate(value);
  if (!d) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

export function formatJakartaDateTime(value: Timestamp | Date | string | null | undefined): string {
  const d = toDate(value);
  if (!d) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

/** Exact integer KG display with Indonesian thousands separator */
export function formatKg(weightKg: number | null | undefined, withUnit = true): string {
  if (weightKg === null || weightKg === undefined || Number.isNaN(weightKg)) {
    return withUnit ? '- KG' : '-';
  }
  const rounded = Math.round(weightKg);
  const formatted = new Intl.NumberFormat('id-ID').format(rounded);
  return withUnit ? `${formatted} KG` : formatted;
}

export function formatTon(weightKg: number | null | undefined): string {
  if (weightKg === null || weightKg === undefined || Number.isNaN(weightKg)) return '0,00 Ton';
  const ton = weightKg / 1000;
  return `${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ton)} Ton`;
}

export function toInviteKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function sanitizePlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, ' ');
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

/** Resize uploaded logo file cleanly to <= 256px PNG data URL so Firestore stays compact */
export function compressImageToDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      return reject(new Error('File harus berupa gambar (PNG, JPG, WebP).'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas tidak tersedia.'));
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png', 0.9);
        if (dataUrl.length > 150000) {
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function getDateRangeForPreset(preset: string): { start: string; end: string } {
  const now = new Date();
  const today = getJakartaDateKey(now);

  if (preset === 'today') {
    return { start: today, end: today };
  }
  if (preset === 'yesterday') {
    const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yKey = getJakartaDateKey(y);
    return { start: yKey, end: yKey };
  }
  if (preset === 'week') {
    const start = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    return { start: getJakartaDateKey(start), end: today };
  }
  if (preset === 'month') {
    const [year, month] = today.split('-');
    return { start: `${year}-${month}-01`, end: today };
  }
  if (preset === 'year') {
    const [year] = today.split('-');
    return { start: `${year}-01-01`, end: today };
  }
  return { start: today, end: today };
}
