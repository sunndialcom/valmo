import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: '.output',
  manifest: {
    name: 'Valmo',
    description: 'Valmo Console label printing and inventory tracking.',
    version: '0.1.2',
    host_permissions: ['https://console.valmo.in/*', 'https://valmo-metabase.meeshogcp.in/*'],
    permissions: [],
  },
});
