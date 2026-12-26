import type { StorybookConfig } from '@storybook/nextjs-vite';
import { fileURLToPath } from 'node:url';

const config: StorybookConfig = {
  async viteFinal(config) {
    const existing = config.resolve?.alias ?? [];
    const aliases = Array.isArray(existing) ? existing : Object.entries(existing).map(([find, replacement]) => ({ find, replacement }));
    config.resolve = { ...config.resolve, alias: [{ find: '@/app/prepare/actions', replacement: fileURLToPath(new URL('./prepare-actions.ts', import.meta.url)) }, { find: '@/app/narrative/shelf', replacement: fileURLToPath(new URL('./shelf-actions.ts', import.meta.url)) }, { find: '@/app/mechanic-template-actions', replacement: fileURLToPath(new URL('./mechanic-template-actions.ts', import.meta.url)) }, { find: '@/app/mechanic-actions', replacement: fileURLToPath(new URL('./mechanic-actions.ts', import.meta.url)) }, { find: '@/app/settlement/actions', replacement: fileURLToPath(new URL('../app/__mocks__/actions.ts', import.meta.url)) }, { find: '@/lib/world/store', replacement: fileURLToPath(new URL('./world-store.ts', import.meta.url)) }, { find: '@/app/entity-actions', replacement: fileURLToPath(new URL('../app/__mocks__/actions.ts', import.meta.url)) }, { find: '@/app/actions', replacement: fileURLToPath(new URL('../app/__mocks__/actions.ts', import.meta.url)) }, ...aliases] };
    return config;
  },
  staticDirs: ["../public"],
  "stories": [
    "../{stories,components}/**/*.mdx",
    "../{stories,components}/**/*.stories.@(js|jsx|mjs|ts|tsx)"
  ],
  "addons": [
    "@chromatic-com/storybook",
    "@storybook/addon-vitest",
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "@storybook/addon-mcp"
  ],
  "framework": "@storybook/nextjs-vite"
};
export default config;
