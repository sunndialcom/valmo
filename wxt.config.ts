import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: '.output',
  manifest: {
    name: 'Valmo',
    description: 'Extends Valmo UX.',
    version: '0.1.4',
    icons: {
      16: 'icons/valmo-16.png',
      32: 'icons/valmo-32.png',
      48: 'icons/valmo-48.png',
      128: 'icons/valmo-128.png',
    },
    host_permissions: ['https://console.valmo.in/*', 'https://valmo-metabase.meeshogcp.in/*'],
    permissions: ['scripting'],
  },
});
