import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChangeEvent, FormEvent } from 'react';
import { AlertCircle, BarChart3, Calendar, Crop, Eye, ImagePlus, Megaphone, Trash2, X } from 'lucide-react';
import {
  AD_BUTTON_META,
  AD_MAX_DESCRIPTION,
  AD_MAX_TITLE,
  COSMOS_PER_VIEW,
  MAX_ACTIVE_ADS,
  computeAdCampaignCost,
  deletePromotedAd,
  estimateDataUrlBytes,
  getActiveAdsCount,
  getAdCtr,
  getAdDisplayName,
  getAdStatus,
  getCosmosBalance,
  isCloudAdId,
  normalizeAdTarget,
  readImageFileForEditor,
  renderSquareAdImage,
  savePromotedAd,
  setSharedCloudAdsPool,
  spendCosmos,
  type AdButtonType,
  type AdImageFitMode,
  type PromotedAd,
} from '../ads/adStore';
import { pushNotification } from '../game/notificationsStore';
import { useAuth } from '../contexts/AuthContext';
import {
  createCloudAdCampaign,
  deleteCloudAd,
  fetchActiveCloudAds,
} from '../lib/supabaseService';
import { AdImageCropModal } from './AdImageCropModal';
import { AdStatsPanel } from './AdStatsPanel';
import { CosmosCoin } from './CosmosCoin';
import { SponsoredCard } from './SponsoredInterstitialModal';

interface CreateAdModalProps {
  open: boolean;
  onClose: () => void;
  ads: PromotedAd[];
  onAdsUpdated: (ads: PromotedAd[]) => void;
  cosmosBalance: number;
  onCosmosChanged: (balance: number) => void;
}

const BUTTON_TYPES: AdButtonType[] = ['whatsapp', 'website', 'app', 'social'];
const VIEWS_PER_DAY_PRESETS = [20, 50, 100, 200, 500, 1000];
const DAY_MS = 24 * 60 * 60 * 1000;

function statusLabel(status: 'active' | 'completed' | 'expired'): { text: string; className: string } {
  switch (status) {
    case 'completed':
      return { text: 'Objectif atteint', className: 'text-[#34D399]' };
    case 'expired':
      return { text: 'Expirée', className: 'text-[#FB7185]' };
    default:
      return { text: 'Active', className: 'text-[#7DD3FC]' };
  }
}

export function CreateAdModal({
  open,
  onClose,
  ads,
  onAdsUpdated,
  cosmosBalance,
  onCosmosChanged,
}: CreateAdModalProps) {
  const { configured, user, isAdmin, refreshProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageSectionRef = useRef<HTMLDivElement | null>(null);
  const [title, setTitle] = useState<string>('');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [cropModalOpen, setCropModalOpen] = useState<boolean>(false);
  const [imageFitMode, setImageFitMode] = useState<AdImageFitMode>('cover');
  const [imageError, setImageError] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [buttonType, setButtonType] = useState<AdButtonType>('whatsapp');
  const [rawTarget, setRawTarget] = useState<string>('');

  // Pricing configuration: manual days + preset views per day
  const [durationDaysInput, setDurationDaysInput] = useState<string>('1');
  const [viewsPerDay, setViewsPerDay] = useState<number>(100);

  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [previewMode, setPreviewMode] = useState<'draft' | PromotedAd | null>(null);
  const [statsAdId, setStatsAdId] = useState<string | null>(null);
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<string | null>(null);
  const [showActiveLimitPopup, setShowActiveLimitPopup] = useState(false);

  useEffect(() => {
    if (open) {
      setErrorMsg('');
      setImageError('');
      setSuccessMsg('');
      setCropModalOpen(false);
      setPreviewMode(null);
      setStatsAdId(null);
      setConfirmDeleteAdId(null);
      setShowActiveLimitPopup(false);
    }
  }, [open]);

  if (!open) return null;

  const statsAd = statsAdId ? ads.find((a) => a.id === statsAdId) ?? null : null;

  const activeAdsCount = getActiveAdsCount(ads);
  const activeLimitReached = !isAdmin && activeAdsCount >= MAX_ACTIVE_ADS;

  const currentMeta = AD_BUTTON_META[buttonType];
  const parsedDays = parseInt(durationDaysInput, 10);
  const isDaysValid = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 365;
  const calc = computeAdCampaignCost({
    durationDays: isDaysValid ? parsedDays : 1,
    viewsPerDay,
  });
  const canAfford = isAdmin || cosmosBalance >= calc.totalCosmos;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError('');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const { img, width, height } = await readImageFileForEditor(file);
      setSourceImage(img);
      if (width === height) {
        const targetDim = Math.min(480, Math.max(320, width));
        const squareDataUrl = renderSquareAdImage({
          img,
          mode: 'cover',
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
          size: targetDim,
        });
        setImageFitMode('cover');
        setImageDataUrl(squareDataUrl);
      } else {
        setImageFitMode('cover');
        setCropModalOpen(true);
      }
    } catch (err) {
      setImageError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger cette image.',
      );
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setImageError('');
    setSuccessMsg('');

    if (configured && !user) {
      setErrorMsg('Connectez-vous pour publier une publicité.');
      return;
    }

    if (activeLimitReached) {
      setShowActiveLimitPopup(true);
      return;
    }

    const cleanTitle = title.trim().slice(0, AD_MAX_TITLE);
    if (cleanTitle.length < 2) {
      setErrorMsg('Donnez un nom à la publicité (2 à 15 caractères).');
      return;
    }

    if (!imageDataUrl) {
      setImageError('Ajoutez une image pour votre publicité.');
      imageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    const cleanDesc = description.trim();
    if (cleanDesc.length < 4) {
      setErrorMsg('Rédigez une description d’au moins 4 caractères.');
      return;
    }

    const normalizedUrl = normalizeAdTarget(buttonType, rawTarget);
    if (!normalizedUrl) {
      setErrorMsg(
        buttonType === 'whatsapp'
          ? 'Numéro WhatsApp invalide (ex: +33 6 12 34 56 78).'
          : 'Lien invalide (ex: https://votre-lien.com).',
      );
      return;
    }

    if (!isDaysValid) {
      setErrorMsg('Indiquez une durée valide entre 1 et 365 jours.');
      return;
    }

    if (!canAfford) {
      setErrorMsg(`Solde insuffisant : il faut ${calc.totalCosmos} Cosmos (solde : ${cosmosBalance}).`);
      return;
    }

    const effectiveCost = isAdmin ? 0 : calc.totalCosmos;

    // Cloud path: publish shared ad to Supabase Storage + PostgreSQL RPC
    if (configured && user) {
      setSubmitting(true);
      const res = await createCloudAdCampaign({
        userId: user.id,
        title: cleanTitle,
        description: cleanDesc.slice(0, AD_MAX_DESCRIPTION),
        imageDataUrl,
        buttonType,
        targetUrl: normalizedUrl,
        durationDays: calc.durationDays,
        viewsPerDay: calc.viewsPerDay,
      });
      setSubmitting(false);

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const next = [res.ad, ...ads.filter((item) => item.id !== res.ad.id)];
      onAdsUpdated(next);
      if (!isAdmin) {
        onCosmosChanged(res.cosmosBalance);
      }
      void refreshProfile();
      void fetchActiveCloudAds().then(setSharedCloudAdsPool);

      pushNotification({
        title: `Campagne « ${cleanTitle} » lancée`,
        message: isAdmin
          ? `${calc.durationDays} j · ${calc.estimatedViews.toLocaleString('fr-FR')} vues estimées (Admin · gratuit).`
          : `${calc.durationDays} j · ${calc.estimatedViews.toLocaleString('fr-FR')} vues estimées (${effectiveCost} Cosmos).`,
        category: 'ad',
        actionTab: 'compte',
        actionAccountSubTab: 'publicites',
      });
      setTitle('');
      setImageDataUrl('');
      setImageError('');
      setDescription('');
      setRawTarget('');
      setSuccessMsg(
        isAdmin
          ? `Campagne admin publiée : ${calc.durationDays} j · Gratuit !`
          : `Campagne publiée : ${calc.durationDays} j · ${effectiveCost} Cosmos !`,
      );
      setStatsAdId(res.ad.id);
      return;
    }

    // Local fallback when Supabase is not yet configured or user is offline/guest
    if (!isAdmin) {
      const success = spendCosmos(calc.totalCosmos);
      if (!success) {
        setErrorMsg('Impossible de débiter les Cosmos.');
        return;
      }
      onCosmosChanged(getCosmosBalance());
    }

    const now = Date.now();
    const newAd: PromotedAd = {
      id: `ad_${now}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      imageDataUrl,
      description: cleanDesc.slice(0, AD_MAX_DESCRIPTION),
      buttonType,
      targetUrl: normalizedUrl,
      rawTarget: rawTarget.trim(),
      budgetCosmos: effectiveCost,
      pricingMode: 'views_per_day',
      durationDays: calc.durationDays,
      viewsPerDay: calc.viewsPerDay,
      cosmosPerDay: isAdmin ? 0 : calc.cosmosPerDay,
      targetViews: calc.targetViews,
      estimatedViews: calc.estimatedViews,
      views: 0,
      clicks: 0,
      createdAt: now,
      expiresAt: now + calc.durationDays * DAY_MS,
    };

    const next = savePromotedAd(newAd);
    onAdsUpdated(next);
    pushNotification({
      title: `Campagne « ${cleanTitle} » lancée`,
      message: isAdmin
        ? `${calc.durationDays} j · ${calc.estimatedViews.toLocaleString('fr-FR')} vues estimées (Admin · gratuit).`
        : `${calc.durationDays} j · ${calc.estimatedViews.toLocaleString('fr-FR')} vues estimées (${effectiveCost} Cosmos).`,
      category: 'ad',
      actionTab: 'compte',
      actionAccountSubTab: 'publicites',
    });
    setTitle('');
    setImageDataUrl('');
    setImageError('');
    setDescription('');
    setRawTarget('');
    setSuccessMsg(
      isAdmin
        ? `Campagne admin lancée : ${calc.durationDays} j · Gratuit !`
        : `Campagne lancée : ${calc.durationDays} j · ${effectiveCost} Cosmos !`,
    );
    setStatsAdId(newAd.id);
  };

  const handleRequestDelete = (id: string) => {
    setConfirmDeleteAdId(id);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteAdId) return;
    const targetAd = ads.find((a) => a.id === confirmDeleteAdId);
    if (configured && user && targetAd && isCloudAdId(targetAd.id)) {
      const ok = await deleteCloudAd(targetAd);
      if (ok) {
        onAdsUpdated(ads.filter((a) => a.id !== targetAd.id));
        void fetchActiveCloudAds().then(setSharedCloudAdsPool);
      }
    } else {
      const next = deletePromotedAd(confirmDeleteAdId);
      onAdsUpdated(next);
    }
    if (statsAdId === confirmDeleteAdId) setStatsAdId(null);
    setConfirmDeleteAdId(null);
  };

  const adToDelete = confirmDeleteAdId ? ads.find((a) => a.id === confirmDeleteAdId) ?? null : null;

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-[#040914]/90 backdrop-blur-sm ${
        previewMode || statsAd ? 'overflow-y-auto no-scrollbar' : 'overflow-hidden'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-ad-title"
      onClick={() => {
        if (previewMode) setPreviewMode(null);
        else if (!statsAd) onClose();
      }}
    >
      {previewMode ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="my-auto flex w-full items-center justify-center"
        >
          {previewMode === 'draft' ? (
            <SponsoredCard
              imageDataUrl={imageDataUrl}
              description={description.trim()}
              buttonType={buttonType}
              targetUrl={normalizeAdTarget(buttonType, rawTarget) ?? '#'}
              score={1420}
              night={3}
              previewOnly
              onDismiss={() => setPreviewMode(null)}
            />
          ) : (
            <SponsoredCard
              imageDataUrl={previewMode.imageDataUrl}
              description={previewMode.description}
              buttonType={previewMode.buttonType}
              targetUrl={previewMode.targetUrl}
              score={1420}
              night={3}
              previewOnly
              onDismiss={() => setPreviewMode(null)}
            />
          )}
        </div>
      ) : statsAd ? (
        <div
          className="my-auto w-full max-w-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <AdStatsPanel
            ad={statsAd}
            onClose={() => setStatsAdId(null)}
            onPreview={(ad) => setPreviewMode(ad)}
            onRequestDelete={handleRequestDelete}
          />
        </div>
      ) : (
        <div
          className="w-full max-w-lg max-h-[90dvh] overflow-hidden rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/65 flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky Modal Header */}
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-5 py-3.5 shrink-0 bg-[#091326]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Megaphone className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2 id="create-ad-title" className="font-editorial text-base sm:text-lg font-bold text-grad-sunset leading-tight truncate">
                  Créer une publicité
                </h2>
                <div className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[#F2B84B]">
                  <span>Solde :</span>
                  <CosmosCoin size={13} />
                  <span>{isAdmin ? '∞ Cosmos (Admin)' : `${cosmosBalance.toLocaleString('fr-FR')} Cosmos`}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#F4F1EA] hover:bg-white/18 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body — Hidden scrollbar (.no-scrollbar) */}
          <div className="flex-1 overflow-y-auto no-scrollbar overscroll-contain p-4 sm:p-5">
            <form onSubmit={handleSubmit} noValidate className="space-y-6">

                {/* 1. Contenu */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold tracking-wide text-[#7DD3FC]">
                    1. Contenu
                  </h3>
                  <div ref={imageSectionRef}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="flex items-stretch gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setImageError('');
                          fileInputRef.current?.click();
                        }}
                        className={`flex items-center gap-3 flex-1 min-w-0 rounded-xl border border-dashed bg-[#060E1E] px-3.5 py-3 text-left transition-colors ${
                          imageError
                            ? 'border-[#FB7185]/75 hover:border-[#FB7185]'
                            : 'border-white/22 hover:border-[#38BDF8]/65'
                        }`}
                      >
                        {imageDataUrl ? (
                          <img
                            src={imageDataUrl}
                            alt="Image publicitaire sélectionnée"
                            className="h-12 w-12 shrink-0 rounded-lg object-cover border border-white/15"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#0B1930] border border-white/10">
                            <ImagePlus className="w-5 h-5 text-[#38BDF8]" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-semibold text-[#F4F1EA] truncate">
                            {imageDataUrl
                              ? `Image prête (${Math.max(1, Math.round(estimateDataUrlBytes(imageDataUrl) / 1024))} Ko)`
                              : 'Ajouter une image (tous formats)'}
                          </div>
                          <div className="text-[11px] text-[#9BB0BE] truncate">
                            {imageDataUrl
                              ? `${imageFitMode === 'contain' ? 'Adaptée (fond flouté)' : 'Recadrée'} · Touchez pour remplacer`
                              : 'Recadrage ou fond flouté auto · WebP optimisé'}
                          </div>
                        </div>
                      </button>

                      {imageDataUrl && sourceImage && (
                        <button
                          type="button"
                          onClick={() => setCropModalOpen(true)}
                          aria-label="Ajuster le cadrage"
                          className="inline-flex flex-col items-center justify-center gap-1 shrink-0 rounded-xl border border-white/14 bg-[#0B1930] px-3 text-[11px] font-semibold text-[#7DD3FC] hover:bg-white/10 hover:text-[#FAF8F4] transition-colors"
                        >
                          <Crop className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Ajuster</span>
                        </button>
                      )}
                    </div>
                  {imageError && (
                    <p
                      role="alert"
                      className="mt-2 rounded-lg border border-[#FB7185]/35 bg-[#FB7185]/10 px-3 py-2 text-xs font-medium text-[#FDA4AF]"
                    >
                      {imageError}
                    </p>
                  )}
                </div>

                  {/* Nom de la publicité (15 caractères max) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="ad-title" className="text-xs font-medium text-[#CBD6DE]">
                        Nom de la publicité
                      </label>
                      <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                        {title.length} / {AD_MAX_TITLE}
                      </span>
                    </div>
                    <input
                      id="ad-title"
                      type="text"
                      maxLength={AD_MAX_TITLE}
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value.slice(0, AD_MAX_TITLE));
                        setErrorMsg('');
                      }}
                      placeholder="Ex : Promo Juin"
                      className="w-full min-h-[40px] rounded-xl border border-white/12 bg-[#060E1E] px-3 py-2 text-xs sm:text-sm text-[#F4F1EA] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="ad-description" className="text-xs font-medium text-[#CBD6DE]">
                        Description courte
                      </label>
                      <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                        {description.length} / {AD_MAX_DESCRIPTION}
                      </span>
                    </div>
                    <textarea
                      id="ad-description"
                      rows={2}
                      maxLength={AD_MAX_DESCRIPTION}
                      value={description}
                      onChange={(e) => setDescription(e.target.value.slice(0, AD_MAX_DESCRIPTION))}
                      placeholder="Présentez votre offre, boutique ou lien (150 caractères max)..."
                      className="w-full rounded-xl border border-white/12 bg-[#060E1E] px-3 py-2 text-xs sm:text-sm text-[#F4F1EA] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none resize-none"
                    />
                  </div>
                </div>

                {/* 2. Lien d'action */}
                <div className="space-y-3 border-t border-white/8 pt-5">
                  <h3 className="text-xs font-semibold tracking-wide text-[#7DD3FC]">
                    2. Lien d’action
                  </h3>
                  <div>
                    <span className="block text-xs font-medium text-[#CBD6DE] mb-1.5">
                      Type de bouton
                    </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {BUTTON_TYPES.map((type) => {
                      const active = buttonType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            setButtonType(type);
                            setErrorMsg('');
                          }}
                          className={`min-h-[36px] px-1.5 py-1 rounded-lg text-[11px] font-semibold transition-colors truncate ${
                            active
                              ? 'bg-[#38BDF8] text-[#041222]'
                              : 'bg-white/8 text-[#CBD6DE] hover:bg-white/14'
                          }`}
                        >
                          {AD_BUTTON_META[type].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Target URL / WhatsApp */}
                <div>
                  <label htmlFor="ad-target" className="block text-xs font-medium text-[#CBD6DE] mb-1">
                    {currentMeta.inputLabel}
                  </label>
                  <input
                    id="ad-target"
                    type={buttonType === 'whatsapp' ? 'text' : 'url'}
                    value={rawTarget}
                    onChange={(e) => setRawTarget(e.target.value)}
                    placeholder={currentMeta.placeholder}
                    className="w-full min-h-[42px] rounded-xl border border-white/12 bg-[#060E1E] px-3 py-2 text-xs sm:text-sm text-[#F4F1EA] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>
                </div>

                {/* 3. Budget & durée */}
                <div className="space-y-4 border-t border-white/8 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#F2B84B]">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>3. Budget &amp; durée</span>
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                      1 vue = {COSMOS_PER_VIEW} Cosmos
                    </span>
                  </div>

                  {/* Duration in Days — manual entry only, no presets */}
                  <div className="space-y-1.5">
                    <label htmlFor="ad-days" className="block text-xs font-medium text-[#CBD6DE]">
                      Durée (en jours)
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        id="ad-days"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={365}
                        step={1}
                        value={durationDaysInput}
                        onChange={(e) => {
                          setDurationDaysInput(e.target.value);
                          setErrorMsg('');
                        }}
                        placeholder="Ex : 3"
                        className="w-28 min-h-[40px] rounded-xl border border-white/15 bg-[#060E1E] px-3 text-sm font-mono-tabular font-semibold text-[#FAF8F4] placeholder:text-[#64748B] focus:border-[#F2B84B] focus:outline-none"
                      />
                      <span className="text-xs text-[#9BB0BE]">
                        {isDaysValid ? `${parsedDays} ${parsedDays > 1 ? 'jours' : 'jour'}` : 'Entre 1 et 365 jours'}
                      </span>
                    </div>
                  </div>

                  {/* Views per day — presets only */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#CBD6DE]">Vues par jour</span>
                      <span className="font-mono-tabular font-semibold text-[#7DD3FC]">
                        {viewsPerDay.toLocaleString('fr-FR')} vues / jour
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {VIEWS_PER_DAY_PRESETS.map((val) => {
                        const active = viewsPerDay === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setViewsPerDay(val)}
                            className={`min-h-[38px] px-2 rounded-lg text-[11px] font-mono-tabular font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[#38BDF8] text-[#041322]'
                                : 'bg-white/6 text-[#CBD6DE] hover:bg-white/12'
                            }`}
                          >
                            {val.toLocaleString('fr-FR')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Calculated Summary */}
                  <div className="border-t border-white/10 pt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-[10px] text-[#9BB0BE]">Total vues</p>
                      <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#7DD3FC]">
                        {calc.estimatedViews.toLocaleString('fr-FR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#9BB0BE]">Total requis</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular text-sm font-bold text-[#F2B84B]">
                        <CosmosCoin size={14} />
                        <span>{isAdmin ? '0' : calc.totalCosmos.toLocaleString('fr-FR')}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#9BB0BE]">Solde après</p>
                      <p
                        className={`mt-0.5 font-mono-tabular text-sm font-bold ${
                          canAfford ? 'text-[#34D399]' : 'text-[#FB7185]'
                        }`}
                      >
                        {isAdmin ? '∞' : (cosmosBalance - calc.totalCosmos).toLocaleString('fr-FR')}
                      </p>
                    </div>
                  </div>

                  {/* Refund guarantee & upcoming category targeting note */}
                  <div className="border-t border-white/8 pt-3 space-y-1.5 text-[11px] leading-relaxed">
                    <p className="text-[#34D399]">
                      Si l’objectif de vues n’est pas atteint avant la fin du délai, les Cosmos restants sont automatiquement remboursés avec notification.
                    </p>
                    <p className="text-[#8EA5B7]">
                      Catégories de ciblage (liées aux sondages) : bientôt disponible.
                    </p>
                  </div>
                </div>

                {(errorMsg || successMsg) && (
                  <p className={`text-xs font-medium ${errorMsg ? 'text-[#FB7185]' : 'text-[#34D399]'}`}>
                    {errorMsg || successMsg}
                  </p>
                )}

                {/* Action Buttons */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('draft')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/8 text-xs sm:text-sm font-semibold text-[#F4F1EA] hover:bg-white/15 transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Prévisualiser</span>
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || (!activeLimitReached && (!canAfford || !isDaysValid))}
                    className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#FFE082] via-[#FFC266] to-[#FF9F7F] text-[#1A120A] text-xs sm:text-sm font-bold disabled:opacity-45 hover:brightness-105 active:scale-[0.99] transition-all whitespace-nowrap"
                  >
                    {submitting ? 'Publication…' : 'Promouvoir'}
                  </button>
                </div>

                {/* Created Ads List with instant Statistics button */}
                {ads.length > 0 && (
                  <div className="pt-4 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#CBD6DE]">
                        Vos publicités ({ads.length})
                      </span>
                      <span className="text-[11px] text-[#9BB0BE]">
                        Touchez Stats pour le détail
                      </span>
                    </div>

                    <div className="space-y-2">
                      {ads.map((ad) => {
                        const status = getAdStatus(ad);
                        const meta = statusLabel(status);
                        const ctr = getAdCtr(ad);
                        return (
                          <div
                            key={ad.id}
                            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#050D1C] p-2.5"
                          >
                            <img
                              src={ad.imageDataUrl}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-lg object-cover border border-white/10"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#FAF8F4] truncate">
                                {getAdDisplayName(ad)}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-[#9BB0BE] flex items-center gap-1.5 truncate">
                                <span className={meta.className}>{meta.text}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#7DD3FC]">{ad.views} vues</span>
                                <span aria-hidden="true">·</span>
                                <span>{ad.clicks} clics ({ctr}%)</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setStatsAdId(ad.id)}
                              aria-label="Statistiques de cette publicité"
                              className="inline-flex items-center gap-1 h-8 px-2.5 shrink-0 rounded-lg bg-[#38BDF8]/16 text-[#7DD3FC] text-[11px] font-semibold hover:bg-[#38BDF8]/26"
                            >
                              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Stats</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDelete(ad.id)}
                              aria-label="Supprimer cette publicité"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/8 text-[#9BB0BE] hover:bg-white/16 hover:text-[#FB7185]"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
            </form>
          </div>
        </div>
      )}

      {adToDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#040914]/82 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-modal-title"
            onClick={() => setConfirmDeleteAdId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-white/14 bg-[#091326] p-5 text-[#F4F1EA] shadow-2xl shadow-black/70 space-y-4"
            >
              <div className="space-y-1.5">
                <h3 id="confirm-delete-modal-title" className="font-editorial text-lg font-bold text-[#FAF8F4]">
                  Supprimer cette publicité ?
                </h3>
                <p className="text-xs text-[#9BB0BE] leading-relaxed">
                  Cette action est définitive. La campagne «{' '}
                  <span className="text-[#FAF8F4] font-medium">
                    {getAdDisplayName(adToDelete)}
                  </span>{' '}
                  » sera retirée.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAdId(null)}
                  className="flex-1 min-h-[40px] rounded-xl bg-white/8 text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#E11D48] text-xs font-bold text-white hover:bg-[#F43F5E] transition-colors"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {showActiveLimitPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#040914]/84 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="active-ad-limit-title"
            onClick={() => setShowActiveLimitPopup(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative aspect-square w-[min(82vw,290px)] rounded-2xl border border-white/15 bg-[#091628] p-5 text-[#F4F1EA] shadow-2xl shadow-black/75 flex flex-col items-center justify-center text-center"
            >
              <button
                type="button"
                onClick={() => setShowActiveLimitPopup(false)}
                aria-label="Sortir"
                className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[#EF4444]/55 bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444]/25 active:scale-95 transition-all"
              >
                <X className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
              </button>

              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#FB7185]/35 bg-[#FB7185]/12 text-[#FB7185] mb-3">
                <AlertCircle className="w-6 h-6" aria-hidden="true" />
              </div>

              <h3 id="active-ad-limit-title" className="text-sm sm:text-[15px] font-bold leading-snug text-[#FAF8F4] px-1">
                Il ne peut pas y avoir plus d’une publicité activée sur ce compte en même temps.
              </h3>
            </div>
          </div>,
          document.body,
        )}
      <AdImageCropModal
        open={cropModalOpen}
        img={sourceImage}
        initialMode={imageFitMode}
        onCancel={() => setCropModalOpen(false)}
        onConfirm={(dataUrl, chosenMode) => {
          setImageDataUrl(dataUrl);
          setImageFitMode(chosenMode);
          setImageError('');
          setCropModalOpen(false);
        }}
      />
    </div>
  );
}
