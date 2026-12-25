'use client';

import { createPreferencesStore } from './preferences-store';

export const ladderPreferencesStore = createPreferencesStore(
  'ladderPreferences',
  '/api/ladder/preferences',
  ['division', 'difficulty', 'rating', 'tags', 'onlyTags'],
  ['tags', 'rating'],
  true,
);
export const { flushPreferences: flushLadderPreferences } =
  ladderPreferencesStore;
