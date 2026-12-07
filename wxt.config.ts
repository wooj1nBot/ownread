import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'ko',
    permissions: ['activeTab', 'scripting', 'storage', 'contextMenus'],
    host_permissions: [
      'https://generativelanguage.googleapis.com/*',
      'https://api.openai.com/*',
      'https://api.anthropic.com/*',
    ],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    commands: {
      'toggle-translate-page': {
        suggested_key: {
          default: 'Alt+T',
          mac: 'Alt+T',
        },
        description: '__MSG_cmdToggleTranslate__',
      },
      'toggle-display-mode': {
        suggested_key: {
          default: 'Alt+Shift+T',
          mac: 'Alt+Shift+T',
        },
        description: '__MSG_cmdToggleMode__',
      },
    },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: '__MSG_extName__',
    },
  },
});
