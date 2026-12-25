export type RetroblurSchemeId =
  | 'dream'
  | 'water'
  | 'lush'
  | 'sun'
  | 'sunset'
  | 'mercy';

export type RetroblurBackgroundMode = 'wallpaper' | 'custom' | 'acrylic';

export interface RetroblurScheme {
  id: RetroblurSchemeId;
  label: string;
  accent: string;
  subtext: string;
  main: string;
  card: string;
  disabled: string;
  wallpaper: string;
}

export interface BookmarkItem {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  time: number;
  thumbnail: string;
  createdAt: number;
}

export interface BlacklistedTrack {
  videoId: string;
  title: string;
  artist: string;
  addedAt: number;
}

export interface BoostTrack {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string;
  addedAt: number;
}

export interface RetroblurConfig {
  enabled: boolean;
  scheme: RetroblurSchemeId;
  backgroundMode: RetroblurBackgroundMode;
  customWallpaper: string;
  blurIntensity: number;
  autoLikeOnBoost: boolean;
  boostAutoMix: boolean;
  boostMixChance: number;
  volumeBoost: number;
  volumeBoostLimiter: boolean;
  bookmarks: BookmarkItem[];
  blacklistedTracks: BlacklistedTrack[];
  blacklistedArtists: string[];
  boostTracks: BoostTrack[];
}

export const RETROBLUR_SCHEMES: Record<RetroblurSchemeId, RetroblurScheme> = {
  dream: {
    id: 'dream',
    label: 'Dream',
    accent: '#aa00ff',
    subtext: '#f70bff',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper:
      'https://github.com/Motschen/Retroblur/blob/fresh/assets/background_purple.jpg?raw=true',
  },
  water: {
    id: 'water',
    label: 'Water',
    accent: '#00bbff',
    subtext: '#1d7af5',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper:
      'https://github.com/Motschen/Retroblur/blob/fresh/assets/background_blue.jpg?raw=true',
  },
  lush: {
    id: 'lush',
    label: 'Lush',
    accent: '#b0fd68',
    subtext: '#68fdab',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper:
      'https://github.com/Motschen/Retroblur/blob/fresh/assets/background_green.jpg?raw=true',
  },
  sun: {
    id: 'sun',
    label: 'Sun',
    accent: '#ceeb26',
    subtext: '#ebc726',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper:
      'https://github.com/Motschen/Retroblur/blob/fresh/assets/background_yellow.jpg?raw=true',
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    accent: '#ebb726',
    subtext: '#f54e4e',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper: 'https://4kwallpapers.com/images/walls/thumbs_3t/4928.jpg',
  },
  mercy: {
    id: 'mercy',
    label: 'Mercy',
    accent: '#a10003',
    subtext: '#ff0105',
    main: '#0c0e14',
    card: '#1a181e',
    disabled: '#302b36',
    wallpaper:
      'https://github.com/Motschen/Retroblur/blob/fresh/assets/background_red.jpg?raw=true',
  },
};

export const defaultRetroblurConfig: RetroblurConfig = {
  enabled: true,
  scheme: 'dream',
  backgroundMode: 'wallpaper',
  customWallpaper: '',
  blurIntensity: 14,
  autoLikeOnBoost: true,
  boostAutoMix: false,
  boostMixChance: 25,
  volumeBoost: 100,
  volumeBoostLimiter: true,
  bookmarks: [],
  blacklistedTracks: [],
  blacklistedArtists: [],
  boostTracks: [],
};
