import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Flag, FileText, Shield, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  REPORT_CATEGORY_LABELS,
  saveLocalReport,
  type ReportCategory,
} from '../lib/supportStore';
import { submitCloudReport } from '../lib/supabaseService';

export type LegalDocType = 'cgu' | 'privacy';

interface LegalModalProps {
  doc: LegalDocType | null;
  onClose: () => void;
}

export function LegalDocModal({ doc, onClose }: LegalModalProps) {
  if (!doc || typeof document === 'undefined') return null;

  const isCgu = doc === 'cgu';

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/86 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-doc-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[85dvh] rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/75 flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {isCgu ? (
              <FileText className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />
            ) : (
              <Shield className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
            )}
            <h2 id="legal-doc-title" className="font-editorial text-lg font-bold text-[#FAF8F4] truncate">
              {isCgu ? 'Conditions générales d’utilisation' : 'Politique de confidentialité'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#F4F1EA] hover:bg-white/18 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar p-5 space-y-4 text-xs sm:text-sm leading-relaxed text-[#CBD6DE]">
          {isCgu ? (
            <>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">1. Objet</h3>
                <p>
                  Escale Arcadia est une plateforme de mini-jeux 2D gratuits (<em>Le Phare</em>, <em>Marée Vive</em>, <em>Blocs Cosmos</em>, <em>2048 Cosmos</em>, <em>Snake Nebula</em>, <em>Casse-Briques Cosmos</em>, <em>Vol Stellaire</em>, <em>Jump Cosmos</em>) intégrant un chat communautaire, des classements hebdomadaires, un système de parrainage et un espace de publicités sponsorisées entre joueurs.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">2. Cosmos &amp; récompenses</h3>
                <p>
                  Les Cosmos sont des unités virtuelles internes sans valeur monétaire et non convertibles en argent réel. Les récompenses hebdomadaires (2 100 Cosmos à partager par jeu et 3 000 au classement général) sont attribuées chaque lundi selon le classement enregistré.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">3. Publicités des joueurs</h3>
                <p>
                  Tout annonceur est seul responsable du contenu visuel, de la description et du lien cible de ses campagnes. Les contenus illicites, trompeurs, violents ou contraires aux bonnes mœurs sont interdits et peuvent être retirés à tout moment par l’administration sans préavis. Si une campagne payante expire avant d’avoir atteint son objectif de vues, les Cosmos restants sont automatiquement remboursés au prorata des vues non livrées.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">4. Comportement &amp; modération</h3>
                <p>
                  Le respect est obligatoire dans le chat et les pseudonymes. Toute tentative de triche, de manipulation de score ou de spam entraîne la suppression des contenus concernés voire la suspension du compte.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">5. Parrainage</h3>
                <p>
                  Le code de parrainage s’applique uniquement lors de la création d’un nouveau compte. Le parrain reçoit un bonus de 10 % sur les gains Cosmos et XP de son filleul, sans aucun retrait pour le filleul.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">1. Données collectées</h3>
                <p>
                  En mode invité, vos records, préférences et paramètres sont stockés uniquement dans votre navigateur. Si vous créez un compte avec votre adresse e-mail, nous enregistrons votre identifiant, votre adresse e-mail de connexion (non affichée publiquement), votre nom d’utilisateur, votre avatar et vos scores de jeu.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">2. Utilisation des données</h3>
                <p>
                  Vos données servent exclusivement au fonctionnement de la plateforme : sauvegarde de progression, classements, chat en direct, diffusion et statistiques de vos publicités, et traitement de vos signalements. Aucune donnée personnelle n’est vendue à des tiers.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">3. Images publicitaires</h3>
                <p>
                  Les images que vous ajoutez dans vos campagnes sont automatiquement compressées sur votre appareil en WebP avant d’être hébergées pour être affichées aux joueurs.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-[#FAF8F4]">4. Suppression &amp; droits</h3>
                <p>
                  Vous pouvez modifier votre pseudonyme et votre avatar à tout moment depuis <strong className="text-[#FAF8F4]">Profil</strong>, et effacer vos données locales depuis <strong className="text-[#FAF8F4]">Réglages → Supprimer le compte</strong>. Pour toute demande concernant votre compte connecté, utilisez le bouton <strong className="text-[#FAF8F4]">WhatsApp</strong> ou <strong className="text-[#FAF8F4]">Signaler</strong> dans les réglages.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  playerName: string;
  userCode: string;
}

const REPORT_CATEGORIES: ReportCategory[] = ['bug', 'joueur', 'publicite', 'autre'];

export function ReportModal({ open, onClose, playerName, userCode }: ReportModalProps) {
  const { configured, user } = useAuth();
  const [category, setCategory] = useState<ReportCategory>('bug');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sent, setSent] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  const resetAndClose = () => {
    setMessage('');
    setErrorMsg('');
    setSent(false);
    setSubmitting(false);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanMsg = message.trim();
    if (cleanMsg.length < 5) {
      setErrorMsg('Décrivez brièvement le problème (au moins 5 caractères).');
      return;
    }

    setSubmitting(true);
    if (configured) {
      const res = await submitCloudReport({
        reporterId: user?.id ?? null,
        reporterName: playerName,
        reporterCode: userCode,
        category,
        message: cleanMsg,
      });
      if (!res.ok) {
        // Fallback so the player never loses their report on transient error
        saveLocalReport({
          reporterName: playerName,
          reporterCode: userCode,
          category,
          message: cleanMsg,
        });
      }
    } else {
      saveLocalReport({
        reporterName: playerName,
        reporterCode: userCode,
        category,
        message: cleanMsg,
      });
    }
    setSubmitting(false);
    setSent(true);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/86 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={resetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/75 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-4 h-4 text-[#FB923C] shrink-0" aria-hidden="true" />
            <h2 id="report-modal-title" className="font-editorial text-lg font-bold text-[#FAF8F4] truncate">
              Envoyer un signalement
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#F4F1EA] hover:bg-white/18 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5">
          {sent ? (
            <div className="py-4 text-center space-y-3">
              <CheckCircle2 className="mx-auto w-9 h-9 text-[#34D399]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#FAF8F4]">Signalement envoyé</p>
                <p className="text-xs text-[#9BB0BE] leading-relaxed">
                  Merci ! Votre message a bien été transmis à l’administrateur.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                className="mt-2 inline-flex items-center justify-center min-h-[40px] px-5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
              >
                Fermer
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#CBD6DE]">Catégorie</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {REPORT_CATEGORIES.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#FB923C] text-[#0A1826]'
                            : 'bg-white/8 text-[#CBD6DE] hover:bg-white/14'
                        }`}
                      >
                        {REPORT_CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="report-message" className="text-xs font-medium text-[#CBD6DE]">
                    Détails
                  </label>
                  <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                    {message.length} / 500
                  </span>
                </div>
                <textarea
                  id="report-message"
                  rows={4}
                  maxLength={500}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value.slice(0, 500));
                    setErrorMsg('');
                  }}
                  placeholder="Expliquez le bug, le message ou l’annonce à vérifier..."
                  className="w-full rounded-xl border border-white/12 bg-[#060E1E] px-3 py-2.5 text-xs sm:text-sm text-[#F4F1EA] placeholder:text-[#64748B] focus:border-[#FB923C] focus:outline-none resize-none"
                />
              </div>

              {errorMsg && <p className="text-xs font-medium text-[#FB7185]">{errorMsg}</p>}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="flex-1 min-h-[42px] rounded-xl bg-white/8 text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#FB923C] text-xs font-bold text-[#0A1826] hover:bg-[#FDBA74] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Envoi…' : 'Envoyer'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
