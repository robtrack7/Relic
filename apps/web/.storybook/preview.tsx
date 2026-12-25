import type { Preview } from '@storybook/nextjs-vite'
import { useEffect } from 'react';
import '../app/globals.css';
import { loadStoryWorld, storyWorldKey } from './worlds';

/**
 * Relic's light preference, as a toolbar switch: review any story in Daylight
 * or Lamplit (the low-light world for dim rooms). "System" follows the OS, as
 * the app does by default.
 */
const preview: Preview = {
  globalTypes: {
    light: {
      description: 'Relic light preference',
      toolbar: {
        title: 'Light',
        icon: 'mirror',
        items: [
          { value: 'system', title: 'Same as this device' },
          { value: 'daylight', title: 'Daylight' },
          { value: 'lamplit', title: 'Lamplit' },
        ],
        dynamicTitle: true,
      },
    },
    world: {
      description: 'Reference world for world stories',
      toolbar: {
        title: 'World',
        icon: 'globe',
        items: [
          { value: 'ironshore', title: 'Ironshore · eleven sessions deep' },
          { value: 'blank', title: 'Blank · a first evening' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { light: 'system', world: 'ironshore' },
  /**
   * The reference world a story renders (parameters.world): Ironshore, eleven
   * sessions deep, or Blank, a first evening. Seeded fresh per story into the
   * in-memory store the actions run against; the story reads `loaded.world`.
   */
  loaders: [
    async ({ parameters, globals }) => {
      // A board reopens where it was left, so one story must not leave its view to the next.
      for (const key of Object.keys(localStorage)) if (key.startsWith("relic.board")) localStorage.removeItem(key);
      const key = storyWorldKey(parameters.world, globals.world);
      return key ? { world: await loadStoryWorld(key, parameters.moment === "stage" ? "stage" : "prepare") } : {};
    },
  ],
  decorators: [
    (Story, context) => {
      const light = context.globals.light as string | undefined;
      useEffect(() => {
        const root = document.documentElement;
        if (!light || light === 'system') delete root.dataset.relicLight;
        else root.dataset.relicLight = light;
      }, [light]);
      return <Story />;
    },
  ],
  parameters: {
    a11y: { test: 'error' },
    controls: {
      matchers: {
       color: /(background|color)$/i,
       date: /Date$/i,
      },
    },
  },
};

export default preview;
