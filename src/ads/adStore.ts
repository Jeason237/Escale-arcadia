export type AdButtonType = 'whatsapp' | 'website' | 'app' | 'social';

export type AdPricingMode = 'views_per_day' | 'cosmos_per_day' | 'views';

export interface PromotedAd {
  id: string;
  title?: string;
  imageDataUrl: string;
  description: string;
  buttonType: AdButtonType;
  targetUrl: string;
  rawTarget: string;
  budgetCosmos: number;
  pricingMode?: AdPricingMode;
  durationDays?: number;
  viewsPerDay?: number;
  cosmosPerDay?: number;
  targetViews?: number;
  estimatedViews?: number;
  views: number;
  clicks: number;
  createdAt: number;
  expiresAt?: number;
  isCloud?: boolean;
  ownerId?: string;
  refundedCosmos?: number;
  refundProcessed?: boolean;
  refundedAt?: number;
}

export interface AdRefundSummary {
  adId: string;
  title: string;
  views: number;
  targetViews: number;
  refundedCosmos: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCloudAdId(id: string): boolean {
  return UUID_REGEX.test(id);
}

type CloudAdEventHandler = (adId: string, event: 'view' | 'click') => void;
let cloudAdEventHandler: CloudAdEventHandler | null = null;
let sharedCloudAdsPool: PromotedAd[] = [];

export function registerCloudAdEventHandler(handler: CloudAdEventHandler | null): void {
  cloudAdEventHandler = handler;
}

export function setSharedCloudAdsPool(ads: PromotedAd[]): void {
  sharedCloudAdsPool = ads.filter((ad) => getAdStatus(ad) === 'active');
  // Lightly preload next ad image so Game Over renders instantaneously without flash
  if (typeof window !== 'undefined' && sharedCloudAdsPool.length > 0) {
    const preloadImg = new Image();
    preloadImg.decoding = 'async';
    preloadImg.src = sharedCloudAdsPool[0].imageDataUrl;
  }
}

export function getActiveAdsPool(): PromotedAd[] {
  const cloudActive = sharedCloudAdsPool.filter((ad) => getAdStatus(ad) === 'active');
  if (cloudActive.length > 0) return cloudActive;
  return loadPromotedAds().filter((ad) => getAdStatus(ad) === 'active');
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64Len = dataUrl.length - commaIdx - 1;
  const padding = dataUrl.endsWith('==') ? 2 : dataUrl.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64Len * 3) / 4) - padding);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export const AD_BUTTON_META: Record<
  AdButtonType,
  {
    label: string;
    ctaText: string;
    inputLabel: string;
    placeholder: string;
  }
> = {
  whatsapp: {
    label: 'WhatsApp',
    ctaText: 'Contacter sur WhatsApp',
    inputLabel: 'Numéro WhatsApp ou lien wa.me',
    placeholder: '+33 6 12 34 56 78',
  },
  website: {
    label: 'Site web',
    ctaText: 'Visiter le site',
    inputLabel: 'Adresse du site web',
    placeholder: 'https://votre-site.fr',
  },
  app: {
    label: 'Application',
    ctaText: 'Télécharger l’application',
    inputLabel: 'Lien de téléchargement',
    placeholder: 'https://apps.apple.com/... ou Play Store',
  },
  social: {
    label: 'Réseau social',
    ctaText: 'Voir le réseau social',
    inputLabel: 'Lien du profil ou de la chaîne',
    placeholder: 'https://instagram.com/votrecompte',
  },
};

export const AD_MAX_TITLE = 15;
export const AD_MAX_DESCRIPTION = 150;
export const COSMOS_PER_VIEW = 5;
export const VIEWS_PER_COSMOS = 0.2;
export const MIN_AD_BUDGET_COSMOS = 100;
export const MIN_LEVEL_FOR_ADS = 1;
export const MAX_ACTIVE_ADS = 1;

export function getAdDisplayName(ad: Pick<PromotedAd, 'title' | 'description'>): string {
  const cleanTitle = (ad.title ?? '').trim();
  if (cleanTitle.length > 0) return cleanTitle.slice(0, AD_MAX_TITLE);
  const fallback = ad.description.trim();
  if (fallback.length <= AD_MAX_TITLE) return fallback || 'Sans nom';
  return `${fallback.slice(0, AD_MAX_TITLE - 1).trim()}…`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const ADS_STORAGE_KEY = 'escale_promoted_ads_v2';
const AD_CURSOR_KEY = 'escale_ad_rotation_cursor_v2';
const COSMOS_BALANCE_KEY = 'escale_cosmos_balance_v1';

export function computeAdCampaignCost(params: {
  durationDays: number;
  viewsPerDay: number;
}): {
  durationDays: number;
  viewsPerDay: number;
  totalCosmos: number;
  cosmosPerDay: number;
  estimatedViews: number;
  targetViews: number;
} {
  const days = Math.min(365, Math.max(1, Math.floor(params.durationDays || 1)));
  const perDay = Math.max(20, Math.floor(params.viewsPerDay || 100));
  const totalViews = days * perDay;
  const total = Math.max(MIN_AD_BUDGET_COSMOS, Math.ceil(totalViews * COSMOS_PER_VIEW));

  return {
    durationDays: days,
    viewsPerDay: perDay,
    totalCosmos: total,
    cosmosPerDay: Math.max(1, Math.ceil(total / days)),
    estimatedViews: totalViews,
    targetViews: totalViews,
  };
}

export function getAdStatus(ad: PromotedAd): 'active' | 'completed' | 'expired' {
  const target = ad.targetViews ?? ad.estimatedViews;
  if (typeof target === 'number' && target > 0 && ad.views >= target) {
    return 'completed';
  }
  if (typeof ad.expiresAt === 'number' && Date.now() >= ad.expiresAt) {
    return 'expired';
  }
  return 'active';
}

export function computeAdRefundCosmos(
  ad: Pick<PromotedAd, 'budgetCosmos' | 'views' | 'targetViews' | 'estimatedViews'>,
): number {
  const budget = Math.max(0, Math.floor(ad.budgetCosmos || 0));
  if (budget <= 0) return 0;
  const target = ad.targetViews ?? ad.estimatedViews ?? 0;
  if (target <= 0 || ad.views >= target) return 0;
  const remainingViews = Math.max(0, target - ad.views);
  return Math.min(budget, Math.floor((budget * remainingViews) / target));
}

export function getActiveAdsCount(ads: PromotedAd[]): number {
  return ads.filter((ad) => getAdStatus(ad) === 'active').length;
}

export function getAdRemainingDays(ad: PromotedAd): number | null {
  const expiresAt =
    typeof ad.expiresAt === 'number'
      ? ad.expiresAt
      : typeof ad.durationDays === 'number'
        ? ad.createdAt + ad.durationDays * DAY_MS
        : null;
  if (expiresAt === null) return null;
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 0;
  // Grace window avoids showing "2 jours" on a brand new 1-day ad when server clock is slightly ahead
  const rawDays = Math.ceil((diff - 120_000) / DAY_MS);
  const clamped =
    typeof ad.durationDays === 'number' && ad.durationDays > 0
      ? Math.min(ad.durationDays, rawDays)
      : rawDays;
  return Math.max(1, clamped);
}

export function getAdCtr(ad: PromotedAd): number {
  if (ad.views <= 0) return 0;
  return Math.round((ad.clicks / ad.views) * 1000) / 10;
}

export function getCosmosBalance(): number {
  try {
    const raw = window.localStorage.getItem(COSMOS_BALANCE_KEY);
    if (!raw) return 0;
    const val = parseInt(raw, 10);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function addCosmos(amount: number): number {
  const current = getCosmosBalance();
  const next = Math.max(0, current + Math.floor(amount));
  try {
    window.localStorage.setItem(COSMOS_BALANCE_KEY, String(next));
  } catch {
    // ignore
  }
  return next;
}

export function spendCosmos(amount: number): boolean {
  const current = getCosmosBalance();
  const cost = Math.floor(amount);
  if (current < cost) return false;
  const next = current - cost;
  try {
    window.localStorage.setItem(COSMOS_BALANCE_KEY, String(next));
  } catch {
    // ignore
  }
  return true;
}

export function normalizeAdTarget(buttonType: AdButtonType, rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (buttonType === 'whatsapp') {
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.toString();
        }
      } catch {
        return null;
      }
      return null;
    }
    const digits = trimmed.replace(/[^\d]/g, '');
    if (digits.length < 7 || digits.length > 15) return null;
    return `https://wa.me/${digits}`;
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function loadPromotedAds(): PromotedAd[] {
  try {
    const raw = window.localStorage.getItem(ADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PromotedAd =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.imageDataUrl === 'string' &&
            typeof item.description === 'string' &&
            typeof item.buttonType === 'string' &&
            typeof item.targetUrl === 'string',
        ),
    );
  } catch {
    return [];
  }
}

export function savePromotedAd(ad: PromotedAd): PromotedAd[] {
  const existing = loadPromotedAds().filter((item) => item.id !== ad.id);
  const next = [ad, ...existing].slice(0, 12);
  try {
    window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    try {
      window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(next.slice(0, 4)));
    } catch {
      // ignore
    }
  }
  return next;
}

export function deletePromotedAd(id: string): PromotedAd[] {
  const next = loadPromotedAds().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function processExpiredAdRefundsLocal(): {
  ads: PromotedAd[];
  refunds: AdRefundSummary[];
  cosmosBalance: number;
} {
  const now = Date.now();
  const ads = loadPromotedAds();
  const refunds: AdRefundSummary[] = [];
  let totalRefunded = 0;
  let mutated = false;

  const updated = ads.map((ad) => {
    if (ad.refundProcessed) return ad;
    const expiresAt =
      typeof ad.expiresAt === 'number'
        ? ad.expiresAt
        : typeof ad.durationDays === 'number'
          ? ad.createdAt + ad.durationDays * DAY_MS
          : null;
    if (expiresAt === null || now < expiresAt) return ad;

    const target = ad.targetViews ?? ad.estimatedViews ?? 0;
    const reachedGoal = target > 0 && ad.views >= target;
    const refund = reachedGoal ? 0 : computeAdRefundCosmos(ad);

    mutated = true;
    if (refund > 0) {
      totalRefunded += refund;
      refunds.push({
        adId: ad.id,
        title: getAdDisplayName(ad),
        views: ad.views,
        targetViews: target,
        refundedCosmos: refund,
      });
    }

    return {
      ...ad,
      refundProcessed: true,
      refundedCosmos: refund,
      refundedAt: now,
    };
  });

  if (mutated) {
    try {
      // Persist processed flags first so a crash can never cause a double refund
      window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    if (totalRefunded > 0) {
      addCosmos(totalRefunded);
    }
  }

  return {
    ads: updated,
    refunds,
    cosmosBalance: getCosmosBalance(),
  };
}

export function recordAdView(adId: string): void {
  if (isCloudAdId(adId)) {
    cloudAdEventHandler?.(adId, 'view');
    const cached = sharedCloudAdsPool.find((a) => a.id === adId);
    if (cached) cached.views += 1;
    return;
  }
  const ads = loadPromotedAds();
  const target = ads.find((a) => a.id === adId);
  if (!target) return;
  target.views += 1;
  try {
    window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(ads));
  } catch {
    // ignore
  }
}

export function recordAdClick(adId: string): void {
  if (isCloudAdId(adId)) {
    cloudAdEventHandler?.(adId, 'click');
    const cached = sharedCloudAdsPool.find((a) => a.id === adId);
    if (cached) cached.clicks += 1;
    return;
  }
  const ads = loadPromotedAds();
  const target = ads.find((a) => a.id === adId);
  if (!target) return;
  target.clicks += 1;
  try {
    window.localStorage.setItem(ADS_STORAGE_KEY, JSON.stringify(ads));
  } catch {
    // ignore
  }
}

export function pickSponsoredAdForRun(): PromotedAd | null {
  const cloudActive = sharedCloudAdsPool.filter((ad) => getAdStatus(ad) === 'active');
  const activeAds =
    cloudActive.length > 0
      ? cloudActive
      : loadPromotedAds().filter((ad) => getAdStatus(ad) === 'active');
  if (activeAds.length === 0) return null;
  try {
    const rawIdx = window.sessionStorage.getItem(AD_CURSOR_KEY);
    const idx = rawIdx ? parseInt(rawIdx, 10) : 0;
    const safeIdx = Number.isFinite(idx) && idx >= 0 ? idx % activeAds.length : 0;
    window.sessionStorage.setItem(AD_CURSOR_KEY, String((safeIdx + 1) % activeAds.length));
    const selected = activeAds[safeIdx] ?? activeAds[0];
    recordAdView(selected.id);
    // Warm up the next image in rotation silently
    if (activeAds.length > 1) {
      const nextAd = activeAds[(safeIdx + 1) % activeAds.length];
      const img = new Image();
      img.decoding = 'async';
      img.src = nextAd.imageDataUrl;
    }
    return selected;
  } catch {
    const fallback = activeAds[0];
    recordAdView(fallback.id);
    return fallback;
  }
}

const MAX_AD_IMAGE_BYTES = 45 * 1024;
const HARD_MAX_AD_IMAGE_BYTES = 70 * 1024;

export type AdImageFitMode = 'cover' | 'contain';

export interface AdImageFramingOptions {
  img: HTMLImageElement;
  mode: AdImageFitMode;
  zoom: number;
  offsetX: number;
  offsetY: number;
  size?: number;
}

function encodeSourceAdaptive(
  source: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  qualities: number[],
): { dataUrl: string; bytes: number } | null {
  for (const q of qualities) {
    const dataUrl = source.toDataURL(mime, q);
    // Verify browser actually encoded requested mime (older Safari falls back to PNG for WebP)
    if (!dataUrl.startsWith(`data:${mime};`)) {
      return null;
    }
    const bytes = estimateDataUrlBytes(dataUrl);
    if (bytes <= MAX_AD_IMAGE_BYTES) {
      return { dataUrl, bytes };
    }
  }
  const fallbackDataUrl = source.toDataURL(mime, qualities[qualities.length - 1]);
  if (!fallbackDataUrl.startsWith(`data:${mime};`)) {
    return null;
  }
  return { dataUrl: fallbackDataUrl, bytes: estimateDataUrlBytes(fallbackDataUrl) };
}

function downscaleCanvas(source: HTMLCanvasElement, dimension: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = dimension;
  out.height = dimension;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, dimension, dimension);
  }
  return out;
}

export function compressSquareCanvas(source: HTMLCanvasElement): string {
  const targetDim = source.width;
  // 1) Preferred crisp WebP at target size (max 480x480) with adaptive quality loop
  let compressed = encodeSourceAdaptive(source, 'image/webp', [0.78, 0.72, 0.66, 0.6, 0.54, 0.48]);

  // 2) If still heavy (ultra-noisy image), gently downscale to 400x400 WebP
  if (compressed && compressed.bytes > HARD_MAX_AD_IMAGE_BYTES && targetDim > 400) {
    const smallerCanvas = downscaleCanvas(source, 400);
    const smaller = encodeSourceAdaptive(smallerCanvas, 'image/webp', [0.64, 0.56, 0.48]);
    if (smaller && smaller.bytes < compressed.bytes) {
      compressed = smaller;
    }
  }

  // 3) Fallback to optimized JPEG if browser doesn't support WebP encoding
  if (!compressed) {
    const jpgCanvas = targetDim > 440 ? downscaleCanvas(source, 440) : source;
    compressed = encodeSourceAdaptive(jpgCanvas, 'image/jpeg', [0.74, 0.66, 0.58, 0.5]);
    if (!compressed) {
      const tinyCanvas = targetDim > 380 ? downscaleCanvas(source, 380) : source;
      compressed = encodeSourceAdaptive(tinyCanvas, 'image/jpeg', [0.55]);
    }
  }

  if (!compressed) {
    throw new Error('Canvas indisponible.');
  }
  return compressed.dataUrl;
}

export function clampCoverOffsets(params: {
  imageWidth: number;
  imageHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  size: number;
}): { offsetX: number; offsetY: number; drawW: number; drawH: number } {
  const { imageWidth, imageHeight, zoom, size } = params;
  const safeZoom = Math.max(1, Math.min(3, zoom));
  const baseScale = Math.max(size / imageWidth, size / imageHeight);
  const drawW = imageWidth * baseScale * safeZoom;
  const drawH = imageHeight * baseScale * safeZoom;
  const maxX = Math.max(0, (drawW - size) / 2);
  const maxY = Math.max(0, (drawH - size) / 2);
  return {
    offsetX: Math.max(-maxX, Math.min(maxX, params.offsetX)),
    offsetY: Math.max(-maxY, Math.min(maxY, params.offsetY)),
    drawW,
    drawH,
  };
}

/**
 * Draws a crisp square ad composition onto `ctx` (cross-browser blurred background in contain mode).
 * Coordinates (`offsetX`, `offsetY`) are expressed in normalized units of `size`.
 */
export function drawSquareAdComposition(
  ctx: CanvasRenderingContext2D,
  options: AdImageFramingOptions,
): void {
  const { img, mode, zoom, size = 480 } = options;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#060E1E';
  ctx.fillRect(0, 0, size, size);

  if (mode === 'contain') {
    // Cross-browser smooth blur: draw cover-cropped tiny buffer (28px), upscale cleanly twice
    const tiny = document.createElement('canvas');
    tiny.width = 28;
    tiny.height = 28;
    const tCtx = tiny.getContext('2d');
    if (tCtx) {
      const bgScale = Math.max(28 / iw, 28 / ih);
      const bw = iw * bgScale;
      const bh = ih * bgScale;
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.drawImage(img, (28 - bw) / 2, (28 - bh) / 2, bw, bh);

      const mid = document.createElement('canvas');
      mid.width = 72;
      mid.height = 72;
      const mCtx = mid.getContext('2d');
      if (mCtx) {
        mCtx.imageSmoothingEnabled = true;
        mCtx.imageSmoothingQuality = 'high';
        mCtx.drawImage(tiny, 0, 0, 72, 72);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(mid, -size * 0.04, -size * 0.04, size * 1.08, size * 1.08);
      } else {
        ctx.drawImage(tiny, 0, 0, size, size);
      }
    }
    // Subtle dark scrim so the foreground image pops crisply
    ctx.fillStyle = 'rgba(4, 9, 20, 0.28)';
    ctx.fillRect(0, 0, size, size);

    const fitScale = Math.min(size / iw, size / ih);
    const fw = iw * fitScale;
    const fh = ih * fitScale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (size - fw) / 2, (size - fh) / 2, fw, fh);
    return;
  }

  const clamped = clampCoverOffsets({
    imageWidth: iw,
    imageHeight: ih,
    zoom,
    offsetX: options.offsetX * size,
    offsetY: options.offsetY * size,
    size,
  });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    (size - clamped.drawW) / 2 + clamped.offsetX,
    (size - clamped.drawH) / 2 + clamped.offsetY,
    clamped.drawW,
    clamped.drawH,
  );
}

export function renderSquareAdImage(options: AdImageFramingOptions): string {
  const size = options.size ?? 480;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas indisponible.');
  }
  drawSquareAdComposition(ctx, { ...options, size });
  return compressSquareCanvas(canvas);
}

export function readImageFileForEditor(
  file: File,
): Promise<{ dataUrl: string; width: number; height: number; img: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Fichier image invalide.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Format image non pris en charge.'));
      img.onload = () => {
        resolve({
          dataUrl: result,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          img,
        });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function validateAndEncodeSquareImage(file: File, size = 480): Promise<string> {
  return readImageFileForEditor(file).then(({ img, width, height }) => {
    const targetDim = Math.min(size, Math.min(width, height));
    return renderSquareAdImage({
      img,
      mode: 'cover',
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      size: targetDim,
    });
  });
}
