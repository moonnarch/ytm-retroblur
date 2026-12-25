import { t } from '@/i18n';
import { createPlugin } from '@/utils';

import { onMenu } from './menu';
import {
  applyRetroblurTheme,
  mountRetroblurPlayerUi,
  removeRetroblurTheme,
  startRetroblurVolumeBoost,
  stopRetroblurVolumeBoost,
} from './renderer';
import style from './style.css?inline';
import { defaultRetroblurConfig, type RetroblurConfig } from './types';

export default createPlugin({
  name: () => t('plugins.retroblur.name'),
  description: () => t('plugins.retroblur.description'),
  restartNeeded: false,
  config: defaultRetroblurConfig,
  stylesheets: [style],
  menu: onMenu,
  renderer: {
    uiHandle: null as {
      updateConfig: (newConfig: RetroblurConfig) => void;
      dispose: () => void;
    } | null,
    async start({ getConfig }) {
      const config = { ...defaultRetroblurConfig, ...(await getConfig()) };
      applyRetroblurTheme(config);
      startRetroblurVolumeBoost(config);
    },
    async onPlayerApiReady(api, context) {
      this.uiHandle = await mountRetroblurPlayerUi(api, context);
    },
    onConfigChange(newConfig) {
      if (this.uiHandle) {
        this.uiHandle.updateConfig(newConfig);
      } else {
        const merged = { ...defaultRetroblurConfig, ...newConfig };
        applyRetroblurTheme(merged);
        startRetroblurVolumeBoost(merged);
      }
    },
    stop() {
      this.uiHandle?.dispose();
      stopRetroblurVolumeBoost();
      removeRetroblurTheme();
      this.uiHandle = null;
    },
  },
});
