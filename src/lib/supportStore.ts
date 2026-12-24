export type ReportCategory = 'bug' | 'joueur' | 'publicite' | 'autre';

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  bug: 'Bug technique',
  joueur: 'Joueur / Chat',
  publicite: 'Publicité',
  autre: 'Autre',
};

export interface LocalReport {
  id: string;
  reporter_name: string;
  reporter_code: string;
  category: ReportCategory;
  message: string;
  status: 'open' | 'resolved';
  created_at: string;
}

export const SUPPORT_WHATSAPP_KEY = 'escale_support_whatsapp_v1';
export const REPORTS_STORAGE_KEY = 'escale_reports_v1';
export const SUPPORT_WHATSAPP_EVENT = 'escale_support_whatsapp_updated';

export function sanitizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d]/g, '').slice(0, 15);
}

export function isValidWhatsAppPhone(raw: string): boolean {
  const digits = sanitizePhoneDigits(raw);
  return digits.length >= 7 && digits.length <= 15;
}

export function buildWhatsAppSupportUrl(rawPhone: string, prefillText?: string): string | null {
  const digits = sanitizePhoneDigits(rawPhone);
  if (digits.length < 7 || digits.length > 15) return null;
  const base = `https://wa.me/${digits}`;
  if (!prefillText) return base;
  return `${base}?text=${encodeURIComponent(prefillText)}`;
}

export function loadLocalSupportWhatsApp(): string {
  try {
    return window.localStorage.getItem(SUPPORT_WHATSAPP_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLocalSupportWhatsApp(rawPhone: string): string {
  const digits = sanitizePhoneDigits(rawPhone);
  try {
    if (digits) {
      window.localStorage.setItem(SUPPORT_WHATSAPP_KEY, digits);
    } else {
      window.localStorage.removeItem(SUPPORT_WHATSAPP_KEY);
    }
    window.dispatchEvent(new Event(SUPPORT_WHATSAPP_EVENT));
  } catch {
    // ignore storage errors
  }
  return digits;
}

export function loadLocalReports(): LocalReport[] {
  try {
    const raw = window.localStorage.getItem(REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is LocalReport =>
        Boolean(r && typeof r.id === 'string' && typeof r.message === 'string'),
    );
  } catch {
    return [];
  }
}

export function saveLocalReport(params: {
  reporterName: string;
  reporterCode: string;
  category: ReportCategory;
  message: string;
}): LocalReport {
  const report: LocalReport = {
    id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    reporter_name: params.reporterName.trim().slice(0, 18) || 'Joueur',
    reporter_code: params.reporterCode.trim().slice(0, 12) || 'EA-0000',
    category: params.category,
    message: params.message.trim().slice(0, 500),
    status: 'open',
    created_at: new Date().toISOString(),
  };
  const next = [report, ...loadLocalReports()].slice(0, 50);
  try {
    window.localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return report;
}

export function updateLocalReportStatus(id: string, status: 'open' | 'resolved'): LocalReport[] {
  const next = loadLocalReports().map((r) => (r.id === id ? { ...r, status } : r));
  try {
    window.localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteLocalReport(id: string): LocalReport[] {
  const next = loadLocalReports().filter((r) => r.id !== id);
  try {
    window.localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
