import phareIconImg from '../assets/images/lighthouse_icon_fast.webp';
import phareTitleImg from '../assets/images/lighthouse_title_fast.webp';
import surfCoverImg from '../assets/images/surf_maree_vive_cover.webp';
import blocsCoverImg from '../assets/images/blocs_cosmos_cover.webp';
import cosmos2048CoverImg from '../assets/images/cosmos_2048_cover.webp';
import snakeCoverImg from '../assets/images/snake_nebula_cover.webp';
import brickCoverImg from '../assets/images/brick_cosmos_cover.webp';
import flappyCoverImg from '../assets/images/flappy_stellaire_cover.webp';
import jumpCoverImg from '../assets/images/jump_cosmos_cover.webp';
import heroImg from '../assets/images/escale_afro_hero_gaming.webp';
import { PROFILE_AVATARS } from '../game/profileAvatars';

// Keep strong references so decoded bitmaps remain warm in memory and never flicker on tab/game switch
const preloadedImages: HTMLImageElement[] = [];

const SECONDARY_IMAGES = [
  phareIconImg,
  surfCoverImg,
  blocsCoverImg,
  cosmos2048CoverImg,
  snakeCoverImg,
  brickCoverImg,
  flappyCoverImg,
  jumpCoverImg,
  phareTitleImg,
  ...PROFILE_AVATARS.map((a) => a.src),
];

function warmImage(src: string): void {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  if (typeof img.decode === 'function') {
    void img.decode().catch(() => {
      // Ignore decode rejection for browsers/conditions that skip off-screen decode
    });
  }
  preloadedImages.push(img);
}

if (typeof window !== 'undefined') {
  warmImage(heroImg);
  const warmSecondary = () => {
    for (const src of SECONDARY_IMAGES) {
      warmImage(src);
    }
  };
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(warmSecondary, { timeout: 2200 });
  } else {
    window.setTimeout(warmSecondary, 900);
  }
}
