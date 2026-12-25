import { t } from '@/i18n';

import {
  RETROBLUR_SCHEMES,
  type RetroblurBackgroundMode,
  type RetroblurConfig,
  type RetroblurSchemeId,
} from './types';

import type { MenuTemplate } from '@/menu';
import type { MenuContext } from '@/types/contexts';

const SCHEMES = Object.values(RETROBLUR_SCHEMES);
const BACKGROUND_MODES: RetroblurBackgroundMode[] = [
  'wallpaper',
  'custom',
  'acrylic',
];

export const onMenu = async ({
  getConfig,
  setConfig,
}: MenuContext<RetroblurConfig>): Promise<MenuTemplate> => {
  const config = await getConfig();

  return [
    {
      label: t('plugins.retroblur.menu.scheme.label'),
      submenu: SCHEMES.map((scheme) => ({
        label: scheme.label,
        type: 'radio',
        checked: config.scheme === scheme.id,
        click() {
          setConfig({ scheme: scheme.id as RetroblurSchemeId });
        },
      })),
    },
    {
      label: t('plugins.retroblur.menu.background.label'),
      submenu: BACKGROUND_MODES.map((mode) => ({
        label: t(`plugins.retroblur.menu.background.submenu.${mode}`),
        type: 'radio',
        checked: config.backgroundMode === mode,
        click() {
          setConfig({ backgroundMode: mode });
        },
      })),
    },
    {
      label: t('plugins.retroblur.menu.auto-like-boost'),
      type: 'checkbox',
      checked: config.autoLikeOnBoost,
      click(item) {
        setConfig({ autoLikeOnBoost: item.checked });
      },
    },
    {
      label: t('plugins.retroblur.menu.boost-auto-mix'),
      type: 'checkbox',
      checked: config.boostAutoMix,
      click(item) {
        setConfig({ boostAutoMix: item.checked });
      },
    },
  ];
};
