import { defineConfig } from 'wxt';
import { z } from 'zod';

const DEFAULT_UPDATE_URL =
  'https://github.com/sunndialcom/valmo/releases/latest/download/update.xml';

const UpdateUrlSchema = z
  .string()
  .url()
  .refine((value) => value.startsWith('https://'), 'VALMO_UPDATE_URL must use https://');

function resolveUpdateUrl(): string {
  const override = process.env.VALMO_UPDATE_URL?.trim();
  if (!override) return DEFAULT_UPDATE_URL;
  return UpdateUrlSchema.parse(override);
}

export default defineConfig({
  srcDir: 'src',
  outDir: '.output',
  manifest: {
    name: 'Valmo',
    description: 'Extends Valmo UX.',
    update_url: resolveUpdateUrl(),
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
