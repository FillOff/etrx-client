'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWRInfinite from 'swr/infinite';
import Link from 'next/link';
import { useProblemPreferences } from '@/hooks/useProblemPreferences';
import { ladderPreferencesStore } from '../services/ladder-preferences';
import { useAuth } from '../components/auth-provider';
import { apiFetch } from '../services/auth';
import { syncProgress } from '../services/problems';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import {
  allDivisionsValue,
  divisionLabel,
  divisionOrder,
  fetchLadderData,
  formatRatingSelection,
  Ladder,
  ladderApi,
  ladderDefaultDivision,
  ladderDefaultRating,
  LadderLevel,
  participantReportHref,
  problemUrl,
} from '../services/ladder';
import styles from './page.module.css';
import progressStyles from '../problem/progress.module.css';
import sidebarStyles from '../components/filter-sidebar.module.css';
import { CollapsibleGrid } from '../components/filter-sidebar';
import RatingMultiSelect from '../components/rating-multiselect';
import { useErrorToast } from '../components/toast';
import { useFilterPanelCollapsed } from '../services/ui-settings';

async function fetchAccountLadder([url]: readonly [
  string,
  string | null,
  string | null,
]): Promise<Ladder> {
  const response = await apiFetch('/api/ladder' + url.slice(ladderApi.length));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function sameValues(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

const navigationDivisions = ['Div4', 'Div3', 'Div2', 'Div1'] as const;


export default function LadderPage() {
  const { t, i18n } = useTranslation();
  const { authenticated, handle, userId, loading: authLoading } = useAuth();
  const owner = authenticated ? handle : null;
  const progress = useSWR(
    !authLoading && owner ? ['ladder-progress-sync', owner] : null,
    () => syncProgress(),
    { refreshInterval: 60_000 },
  );
  const progressRevision = progress.data?.lastSuccessAt ?? null;
  const {
    searchParams: params,
    setQueryParams,
    ready: preferencesReady,
  } = useProblemPreferences(
    authenticated ? userId : null,
    authLoading,
    ladderPreferencesStore,
  );
  const division = params.get('division') || '';
  const difficulty = params.get('difficulty') || '';
  const selectedTags = params.getAll('tags');
  const onlyTags = params.get('onlyTags') !== 'false';
  const selectedRatings = params.getAll('rating').filter(Boolean);
  const selectedTagsKey = selectedTags.join('\n');
  const selectedRatingsKey = selectedRatings.join('\n');
  const selectedRatingNumbers = selectedRatingsKey
    ? selectedRatingsKey
        .split('\n')
        .map(Number)
        .filter(Number.isFinite)
    : [];
  const [isFiltersCollapsed, setIsFiltersCollapsed, filterShellClassName] =
    useFilterPanelCollapsed('ladder');
  const [showTags, setShowTags] = useState(false);
  const [startOffset, setStartOffset] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [draft, setDraft] = useState({
    division,
    rating: selectedRatings,
    difficulty,
    tags: selectedTags,
    onlyTags,
  });
  useEffect(() => {
    setDraft({
      division,
      rating: selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
      difficulty,
      tags: selectedTagsKey ? selectedTagsKey.split('\n') : [],
      onlyTags,
    });
  }, [division, selectedRatingsKey, difficulty, selectedTagsKey, onlyTags]);

  // Guests and users without saved ladder preferences start at division 4 / rating 800.
  useEffect(() => {
    if (!preferencesReady || division) return;
    setQueryParams({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: null,
      tags: null,
    });
  }, [preferencesReady, division, setQueryParams]);

  const ratingQuery = new URLSearchParams({ division: draft.division });
  const ratings = useSWR(
    preferencesReady && draft.division
      ? ladderApi + '/ratings?' + ratingQuery
      : null,
    fetchLadderData<number[]>,
  );
  useEffect(() => {
    if (!preferencesReady || !ratings.data) return;
    const invalid = draft.rating.some(
      (value) => !ratings.data!.includes(Number(value)),
    );
    if (!invalid) return;
    const valid = draft.rating.filter((value) =>
      ratings.data!.includes(Number(value)),
    );
    setDraft((current) => ({ ...current, rating: valid }));
    if (
      draft.division === division &&
      sameValues(
        draft.rating,
        selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
      )
    )
      setQueryParams({ rating: valid.length > 0 ? valid : null });
  }, [
    preferencesReady,
    ratings.data,
    draft.rating,
    draft.division,
    division,
    selectedRatingsKey,
    setQueryParams,
  ]);
  const levels = useSWR(ladderApi + '/levels', fetchLadderData<LadderLevel[]>);
  const navigationUrls = preferencesReady
    ? [allDivisionsValue, ...navigationDivisions].map(
        (value) =>
          `${ladderApi}/ratings?${new URLSearchParams({ division: value })}`,
      )
    : null;
  const navigationKey = navigationUrls
    ? JSON.stringify(['ladder-navigation-ratings', ...navigationUrls])
    : null;
  const navigationRatings = useSWR<number[][]>(
    navigationKey,
    async (key: string) => {
      const [, ...urls] = JSON.parse(key) as string[];
      return Promise.all(urls.map((url) => fetchLadderData<number[]>(url)));
    },
  );
  const difficultyQuery = new URLSearchParams({ division: draft.division });
  for (const rating of draft.rating) difficultyQuery.append('rating', rating);
  const difficulties = useSWR(
    preferencesReady && draft.division
      ? ladderApi + '/difficulties?' + difficultyQuery
      : null,
    fetchLadderData<number[]>,
  );
  useEffect(() => {
    if (
      preferencesReady &&
      difficulties.data &&
      draft.difficulty &&
      !difficulties.data.includes(Number(draft.difficulty))
    ) {
      setDraft((current) => ({ ...current, difficulty: '' }));
      if (
        draft.division === division &&
        sameValues(
          draft.rating,
          selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
        ) &&
        draft.difficulty === difficulty
      )
        setQueryParams({ difficulty: null });
    }
  }, [
    preferencesReady,
    difficulties.data,
    draft.difficulty,
    draft.division,
    draft.rating,
    division,
    selectedRatingsKey,
    difficulty,
    setQueryParams,
  ]);
  const query = new URLSearchParams(params.toString());
  query.set('lang', i18n.language || 'ru');
  const selection = query.toString();
  useEffect(() => {
    setStartOffset(0);
    setShowAll(false);
  }, [selection, owner]);
  const ladder = useSWRInfinite(
    (page, previous: Ladder | null) => {
      if (
        authLoading ||
        !preferencesReady ||
        !division ||
        (previous && previous.groups.length < 8)
      )
        return null;
      const pageQuery = new URLSearchParams(selection);
      pageQuery.set('groupOffset', String(startOffset + page * 8));
      pageQuery.set('groupLimit', '8');
      pageQuery.set('includeProblems', 'false');
      return [ladderApi + '?' + pageQuery, owner, progressRevision] as const;
    },
    fetchAccountLadder,
    { revalidateFirstPage: false, persistSize: false },
  );
  const defaulting = preferencesReady && !division;
  const firstPage = ladder.data?.[0];
  const groups = ladder.data?.flatMap((page) => page.groups) || [];
  const totalGroups = firstPage?.totalGroups ?? 0;
  const allQuery = new URLSearchParams(selection);
  allQuery.set('groupOffset', '0');
  allQuery.set('groupLimit', String(Math.min(Math.max(totalGroups, 1), 1_000_000)));
  allQuery.set('includeProblems', 'false');
  const all = useSWR(
    showAll && firstPage
      ? ([ladderApi + '?' + allQuery, owner, progressRevision] as const)
      : null,
    fetchAccountLadder,
  );
  const visibleGroups = showAll ? all.data?.groups ?? [] : groups;
  const visibleStartOffset = showAll ? 0 : startOffset;
  const loadingMore =
    ladder.isValidating ||
    Boolean(ladder.data && !ladder.data[ladder.size - 1]);
  const nextWindowOffset = startOffset + groups.length;
  const hasMoreGroups = nextWindowOffset < totalGroups;
  const canLoadAll = totalGroups > groups.length || startOffset > 0;
  const allLoading = showAll && !all.data && !all.error;
  const knownDivisions = new Set(levels.data?.map((level) => level.division));
  const divisionOptions = [
    ...divisionOrder.filter(
      (value) => value === allDivisionsValue || knownDivisions.has(value),
    ),
    ...[...knownDivisions].filter((value) => !divisionOrder.includes(value)),
  ];

  const navigationStates = useMemo(() => {
    if (!navigationRatings.data) return [];
    const [allRatings, ...divisionRatings] = navigationRatings.data;
    const availableInDivision = new Map<string, Set<number>>(
      navigationDivisions.map((name, index) => [
        name,
        new Set(divisionRatings[index] ?? []),
      ]),
    );
    const states: { division: string; rating: number }[] = [];
    for (const rating of [...new Set(allRatings)].sort(
      (left, right) => left - right,
    )) {
      for (const name of [...navigationDivisions, allDivisionsValue]) {
        if (name === allDivisionsValue || availableInDivision.get(name)?.has(rating))
          states.push({ division: name, rating });
      }
    }
    return states;
  }, [navigationRatings.data]);

  const selectedRatingValues = selectedRatingsKey
    ? selectedRatingsKey.split('\n').map(Number).filter(Number.isFinite)
    : [];

  const currentNavigationIndex =
    navigationStates.length === 0 || selectedRatingValues.length !== 1
      ? -1
      : navigationStates.findIndex(
          (state) =>
            state.rating === selectedRatingValues[0] &&
            state.division === division,
        );

  const navigationTargets = (() => {
    if (navigationStates.length === 0) return { previous: null, next: null };
    if (currentNavigationIndex >= 0) {
      return {
        previous: navigationStates[currentNavigationIndex - 1] ?? null,
        next: navigationStates[currentNavigationIndex + 1] ?? null,
      };
    }
    if (selectedRatingValues.length === 0) {
      return {
        previous: navigationStates[navigationStates.length - 1],
        next: navigationStates[0],
      };
    }
    if (selectedRatingValues.length === 1) {
      const rating = selectedRatingValues[0];
      const sameRating = navigationStates.filter(
        (state) => state.rating === rating,
      );
      return {
        previous:
          sameRating[sameRating.length - 1] ??
          [...navigationStates].reverse().find((state) => state.rating < rating) ??
          null,
        next:
          sameRating[0] ??
          navigationStates.find((state) => state.rating > rating) ??
          null,
      };
    }
    const minRating = Math.min(...selectedRatingValues);
    const maxRating = Math.max(...selectedRatingValues);
    return {
      previous:
        [...navigationStates].reverse().find((state) => state.rating < minRating) ??
        null,
      next:
        navigationStates.find((state) => state.rating > maxRating) ?? null,
    };
  })();

  function navigateToLevel(target: { division: string; rating: number } | null) {
    if (!target) return;
    setQueryParams({
      division: target.division,
      rating: [String(target.rating)],
    });
  }

  const draftMatchesApplied =
    draft.division === division &&
    draft.difficulty === difficulty &&
    sameValues(draft.rating, selectedRatings);

  const divisionSummary = division
    ? divisionLabel(
        division,
        t('ladder:allDivisions'),
        t('ladder:noDivision'),
      )
    : '';
  const ratingSummary =
    selectedRatingNumbers.length > 0
      ? formatRatingSelection(selectedRatingNumbers, t('ladder:noRating'))
      : t('ladder:anyRating');

  const levelTitle = (target: { division: string; rating: number } | null) =>
    target
      ? `${divisionLabel(target.division, t('ladder:allDivisions'), t('ladder:noDivision'))} · ${target.rating}`
      : '';

  function changeDivision(value: string) {
    setDraft((current) => ({
      ...current,
      division: value,
      rating: [],
      difficulty: '',
      tags: current.tags,
    }));
  }

  function changeRating(value: string[]) {
    setDraft((current) => ({ ...current, rating: value }));
  }

  function changeDifficulty(value: string) {
    setDraft((current) => ({ ...current, difficulty: value }));
  }

  function toggleTag(tag: string) {
    setDraft((current) => ({
      ...current,
      tags: current.tags.includes(tag)
        ? current.tags.filter((value) => value !== tag)
        : [...current.tags, tag],
    }));
  }

  function applyFilters() {
    setQueryParams({
      division: draft.division || ladderDefaultDivision,
      rating: draft.rating.length > 0 ? draft.rating : null,
      difficulty: draft.difficulty || null,
      tags: draft.tags.length > 0 ? draft.tags : null,
      onlyTags: draft.onlyTags ? null : 'false',
    });
  }

  function resetFilters() {
    setDraft({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: '',
      tags: [],
      onlyTags: true,
    });
    setShowTags(false);
    setQueryParams({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: null,
      tags: null,
      onlyTags: null,
    });
  }

  function loadNextWindow() {
    const nextOffset = startOffset + groups.length;
    if (nextOffset >= totalGroups) return;
    setShowAll(false);
    setStartOffset(nextOffset);
    ladder.setSize(1);
  }

  function loadPreviousWindow() {
    if (startOffset === 0) return;
    setShowAll(false);
    setStartOffset(Math.max(0, startOffset - 8));
    ladder.setSize(1);
  }

  function loadFirstWindow() {
    setShowAll(false);
    setStartOffset(0);
    ladder.setSize(1);
  }

  function loadAllGroups() {
    if (!firstPage) return;
    setShowAll(true);
  }

  const progressFailed =
    owner && progress.data?.success === false && !progress.data.skipped
      ? progress.data
      : null;
  useErrorToast(owner ? (progress.error ?? progressFailed) : null, {
    message: t('problem:progress.syncFailed'),
    action: {
      label: t('problem:progress.retry'),
      onClick: () => void progress.mutate(),
    },
  });
  useErrorToast(
    levels.error ??
      ratings.error ??
      difficulties.error ??
      ladder.error ??
      all.error,
    {
      message: t('ladder:error'),
      action: {
        label: t('problem:progress.retry'),
        onClick: () =>
          void (levels.error
            ? levels.mutate()
            : ratings.error
              ? ratings.mutate()
              : difficulties.error
                ? difficulties.mutate()
                : all.error
                  ? all.mutate()
                  : ladder.mutate()),
      },
    },
  );

  return (
    <main className={styles.page}>
      <div className="flex flex-col md:flex-row gap-8 items-start mt-6">
        <div className={filterShellClassName}>
          <aside className={sidebarStyles.sidebar}>
            <fieldset
              className={styles.sidebarFields}
              disabled={!preferencesReady}
            >
              <div className={sidebarStyles.section}>
                <label className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.division')}
                  </span>
                  <select
                    className={sidebarStyles.inputText}
                    value={draft.division}
                    onChange={(e) => changeDivision(e.target.value)}
                  >
                    {divisionOptions.map((value) => (
                      <option key={value} value={value}>
                        {divisionLabel(
                          value,
                          t('ladder:allDivisions'),
                          t('ladder:noDivision'),
                        )}
                      </option>
                    ))}
                  </select>
                </label>
                {Boolean(levels.data?.length) && !draft.division && (
                  <p className={sidebarStyles.caption}>
                    {t('ladder:selectLevel')}
                  </p>
                )}
              </div>
              <div className={sidebarStyles.section}>
                <div className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.rating')}
                  </span>
                  <RatingMultiSelect
                    options={ratings.data || []}
                    value={draft.rating}
                    onChange={changeRating}
                    disabled={
                      !draft.division ||
                      ratings.isLoading ||
                      Boolean(ratings.error)
                    }
                    anyLabel={t('ladder:anyRating')}
                    noRatingLabel={t('ladder:noRating')}
                  />
                </div>
              </div>
              <div className={sidebarStyles.section}>
                <label className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.difficulty')}
                  </span>
                  <select
                    className={sidebarStyles.inputText}
                    disabled={
                      !draft.division ||
                      difficulties.isLoading ||
                      Boolean(difficulties.error)
                    }
                    value={draft.difficulty}
                    onChange={(e) => changeDifficulty(e.target.value)}
                  >
                    <option value="">{t('ladder:anyDifficulty')}</option>
                    {difficulties.data?.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              </div>
              {preferencesReady && firstPage && draftMatchesApplied && (
                <div className={sidebarStyles.section}>
                  <div className={sidebarStyles.title}>
                    {t('problem:filters.tags')}
                  </div>
                  <div className={sidebarStyles.switcher}>
                    <button
                      type="button"
                      className={`${sidebarStyles.swBtn} ${
                        !draft.onlyTags ? sidebarStyles.active : ''
                      }`}
                      title={t('ladder:tagModeAnyHint')}
                      onClick={() =>
                        setDraft((current) => ({ ...current, onlyTags: false }))
                      }
                    >
                      {t('problem:filters:any')}
                    </button>
                    <button
                      type="button"
                      className={`${sidebarStyles.swBtn} ${
                        draft.onlyTags ? sidebarStyles.active : ''
                      }`}
                      title={t('ladder:tagModeOnlyHint')}
                      onClick={() =>
                        setDraft((current) => ({ ...current, onlyTags: true }))
                      }
                    >
                      {t('problem:filters:only')}
                    </button>
                  </div>
                  <button
                    type="button"
                    className={styles.tagsToggle}
                    aria-expanded={showTags}
                    onClick={() => setShowTags((current) => !current)}
                  >
                    <span>
                      {showTags
                        ? t('ladder:hideTags')
                        : t('ladder:showTags')}
                    </span>
                    {draft.tags.length > 0 && (
                      <span className={styles.tagsCount}>
                        {draft.tags.length}
                      </span>
                    )}
                  </button>
                  {showTags && (
                    <CollapsibleGrid
                      items={firstPage.availableTags.map((tag) => tag.name)}
                      columns={2}
                      className={sidebarStyles.tagGrid}
                      renderItem={(name) => {
                        const tag = firstPage.availableTags.find(
                          (value) => value.name === name,
                        );
                        const label = `${name} (${tag?.priority ?? ''})`;
                        return (
                          <label
                            key={name}
                            className={sidebarStyles.gridItem}
                            title={label}
                          >
                            <input
                              type="checkbox"
                              checked={draft.tags.includes(name)}
                              onChange={() => toggleTag(name)}
                            />
                            <span>{label}</span>
                          </label>
                        );
                      }}
                      expandLabel={t('problem:filters.showAll')}
                      collapseLabel={t('problem:filters.collapse')}
                    />
                  )}
                </div>
              )}
            </fieldset>
            <div className={sidebarStyles.applyWrapper}>
              <button
                type="button"
                className={sidebarStyles.applyBtn}
                disabled={!preferencesReady}
                onClick={applyFilters}
              >
                {t('problem:filters.apply')}
              </button>
              <button
                type="button"
                className={sidebarStyles.resetBtn}
                disabled={!preferencesReady}
                onClick={resetFilters}
              >
                {t('problem:filters.reset')}
              </button>
            </div>
          </aside>
          <button
            type="button"
            className="filterSidebarToggle"
            aria-label={
              isFiltersCollapsed
                ? t('common:showFilters')
                : t('common:hideFilters')
            }
            aria-expanded={!isFiltersCollapsed}
            onClick={() => setIsFiltersCollapsed(!isFiltersCollapsed)}
          >
            <span aria-hidden="true">{isFiltersCollapsed ? '›' : '‹'}</span>
          </button>
        </div>

        <div
          className={`flex-1 w-full min-w-0 ${isFiltersCollapsed ? styles.contentCollapsed : ''}`}
        >
          <div className={styles.ladderHeader}>
            <div className={styles.titleGroup}>
              <h1>{t('header:ladder')}</h1>
              {division && preferencesReady && (
                <div
                  className={`${styles.summaryBadges} ${
                    isFiltersCollapsed ? '' : styles.summaryBadgesHidden
                  }`}
                  aria-hidden={!isFiltersCollapsed}
                >
                  <span
                    className={styles.summaryBadge}
                    title={t('problem:tableHeaders.division')}
                  >
                    {divisionSummary}
                  </span>
                  <span
                    className={styles.summaryBadge}
                    title={t('problem:tableHeaders.rating')}
                  >
                    {ratingSummary}
                  </span>
                  {difficulty && (
                    <span
                      className={styles.summaryBadge}
                      title={t('problem:tableHeaders.difficulty')}
                    >
                      {difficulty}
                    </span>
                  )}
                  {selectedTags.length > 0 && (
                    <span
                      className={styles.summaryBadge}
                      title={selectedTags.join(', ')}
                    >
                      {t('problem:tableHeaders.tags')}:{' '}
                      {selectedTags.length}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          {(!preferencesReady ||
            defaulting ||
            levels.isLoading ||
            ladder.isLoading ||
            allLoading) && <p role="status">{t('ladder:loading')}</p>}
          {levels.data?.length === 0 && <p>{t('ladder:noLevels')}</p>}
          {Boolean(levels.data?.length) && !division && !defaulting && (
            <div className="text-center py-10">{t('ladder:noData')}</div>
          )}
          {preferencesReady && firstPage && (
            <>
              <div className={styles.toolbar}>
                <div className={styles.toolbarLeft}>
                  <p className={styles.stats}>
                    <Link
                      className={styles.reportButton}
                      href={participantReportHref(selection)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <svg
                        className={styles.reportIcon}
                        viewBox="0 0 20 20"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 17h14M5.5 14v-4M10 14V6M14.5 14V9"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>{t('ladder:statistics')}</span>
                    </Link>
                  </p>
                  {division && (
                    <div
                      className={styles.navSwitcher}
                      role="group"
                      aria-label={t('ladder:levelNavigation')}
                    >
                      <button
                        type="button"
                        className={styles.navBtn}
                        disabled={!navigationTargets.previous}
                        title={levelTitle(navigationTargets.previous)}
                        onClick={() =>
                          navigateToLevel(navigationTargets.previous)
                        }
                      >
                        <svg
                          className={styles.navPrevIcon}
                          viewBox="0 0 16 16"
                          aria-hidden="true"
                        >
                          <path
                            d="M10 3.5 5.5 8l4.5 4.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>{t('ladder:prevLevel')}</span>
                      </button>
                      <span
                        className={styles.navDivider}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        className={styles.navBtn}
                        disabled={!navigationTargets.next}
                        title={levelTitle(navigationTargets.next)}
                        onClick={() => navigateToLevel(navigationTargets.next)}
                      >
                        <span>{t('ladder:nextLevel')}</span>
                        <svg
                          className={styles.navNextIcon}
                          viewBox="0 0 16 16"
                          aria-hidden="true"
                        >
                          <path
                            d="M6 3.5 10.5 8 6 12.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
                {totalGroups > 8 && (
                  <div
                    className={styles.pagerGroup}
                    role="group"
                    aria-label={t('ladder:pagination')}
                  >
                    <button
                      className={`${styles.pagerBtn} ${styles.pagerBtnIcon}`}
                      type="button"
                      disabled={startOffset === 0 && !showAll}
                      title={t('ladder:loadFirstEight')}
                      aria-label={t('ladder:loadFirstEight')}
                      onClick={loadFirstWindow}
                    >
                      <svg
                        className={styles.pagerPrevIcon}
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 3.5v9M13 3.5 8.5 8l4.5 4.5M9 3.5 4.5 8 9 12.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                    <button
                      className={`${styles.pagerBtn} ${styles.pagerBtnIcon}`}
                      type="button"
                      disabled={startOffset === 0}
                      title={t('ladder:loadPreviousEight')}
                      aria-label={t('ladder:loadPreviousEight')}
                      onClick={loadPreviousWindow}
                    >
                      <svg
                        className={styles.pagerPrevIcon}
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path
                          d="M10 3.5 5.5 8l4.5 4.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                    {!showAll && (hasMoreGroups || canLoadAll) && (
                      <span
                        className={styles.pagerDivider}
                        aria-hidden="true"
                      />
                    )}
                    {!showAll && hasMoreGroups && (
                      <>
                        <button
                          className={styles.pagerBtn}
                          type="button"
                          disabled={loadingMore}
                          title={t('ladder:loadMore')}
                          onClick={() => void ladder.setSize(ladder.size + 1)}
                        >
                          {loadingMore ? (
                            t('ladder:loading')
                          ) : (
                            <>
                              <svg
                                className={styles.pagerMoreIcon}
                                viewBox="0 0 16 16"
                                aria-hidden="true"
                              >
                                <path
                                  d="M8 3.5v9M3.5 8h9"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                />
                              </svg>
                              <span>{t('ladder:shortLoadMore')}</span>
                            </>
                          )}
                        </button>
                        <button
                          className={styles.pagerBtn}
                          type="button"
                          disabled={loadingMore}
                          title={t('ladder:loadNextEight')}
                          onClick={loadNextWindow}
                        >
                          <span>{t('ladder:shortNextEight')}</span>
                          <svg
                            className={styles.pagerNextIcon}
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path
                              d="M6 3.5 10.5 8 6 12.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      </>
                    )}
                    {!showAll && canLoadAll && (
                      <button
                        className={styles.pagerBtn}
                        type="button"
                        title={t('ladder:loadAll')}
                        onClick={loadAllGroups}
                      >
                        {t('ladder:shortLoadAll')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {!showAll && groups.length === 0 && !loadingMore && (
                <p>{t('ladder:empty')}</p>
              )}
              {visibleGroups.map((group, index) => (
                <ProblemGroup
                  key={
                    owner +
                    ':' +
                    selection +
                    JSON.stringify(group.tags)
                  }
                  group={group}
                  selection={selection}
                  groupOffset={visibleStartOffset + index}
                  owner={owner}
                  progressRevision={progressRevision}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function ProblemGroup({
  group,
  selection,
  groupOffset,
  owner,
  progressRevision,
}: {
  group: Ladder['groups'][number];
  selection: string;
  groupOffset: number;
  owner: string | null;
  progressRevision: string | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = new URLSearchParams(selection);
  query.set('groupOffset', String(groupOffset));
  query.set('groupLimit', '1');
  query.set('includeProblems', 'true');
  const { data, error, isLoading, mutate } = useSWR(
    open ? ([ladderApi + '?' + query, owner, progressRevision] as const) : null,
    fetchAccountLadder,
  );
  useErrorToast(error, {
    message: t('ladder:error'),
    action: {
      label: t('problem:progress.retry'),
      onClick: () => void mutate(),
    },
  });
  const branch = data?.groups[0] ?? group;
  const solvedCount = owner ? branch.solvedCount : 0;
  const failedCount = owner ? branch.failedCount : 0;
  const completed =
    branch.problemCount > 0 && solvedCount === branch.problemCount;
  const progressPercent =
    branch.problemCount > 0
      ? Math.min(100, Math.round((solvedCount / branch.problemCount) * 100))
      : 0;
  return (
    <details
      className={`${styles.group} ${
        completed
          ? styles.groupCompleted
          : failedCount > 0
            ? styles.groupFailed
            : ''
      }`}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span className={styles.groupHeading}>
          <span className={styles.groupName}>
            {group.tags.join(' + ') || t('ladder:noTags')}
          </span>
          <span className={styles.groupCount}>{group.problemCount}</span>
        </span>
        {owner && (
          <span className={styles.groupProgress}>
            <span className={styles.progressTrack} aria-hidden="true">
              <span
                className={styles.progressFill}
                style={{ width: `${progressPercent}%` }}
              />
            </span>
            <span className={styles.completion}>
              {t('ladder:completed', {
                count: solvedCount,
                total: branch.problemCount,
              })}
            </span>
            {completed && (
              <span className={styles.completedMark} aria-hidden="true">
                ✓
              </span>
            )}
            {failedCount > 0 && (
              <span className={styles.failedProgress}>
                {t('ladder:failedCount', { count: failedCount })}
              </span>
            )}
          </span>
        )}
      </summary>
      {open && (
        <div className={styles.groupBody}>
          <p className={styles.stats}>
            <Link
              className="actionButton"
              href={participantReportHref(selection, group.tags)}
              target="_blank"
              rel="noreferrer"
            >
              {t('ladder:branchStatistics')}
            </Link>
          </p>
          {isLoading && <p role="status">{t('ladder:loading')}</p>}
          {data && (
            <table>
              <thead>
                <tr>
                  <th>{t('problem:tableHeaders.name')}</th>
                  <th>{t('problem:tableHeaders.rating')}</th>
                  <th>{t('problem:tableHeaders.solvedCount')}</th>
                </tr>
              </thead>
              <tbody>
                {(data?.groups[0]?.problems || []).map((problem) => (
                  <tr
                    key={problem.contestId + '/' + problem.index}
                    className={
                      owner && problem.isSolved
                        ? progressStyles.solved
                        : owner && problem.status === 'failed'
                          ? progressStyles.failed
                          : undefined
                    }
                  >
                    <td>
                      <a
                        href={problemUrl(problem)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {problem.contestId}
                        {problem.index} · {problem.name}
                        {owner && problem.isSolved && (
                          <span
                            title={t('problem:progress.solved')}
                            aria-label={t('problem:progress.solved')}
                          >
                            {' '}
                            ✓
                          </span>
                        )}
                        {owner &&
                          !problem.isSolved &&
                          problem.status === 'failed' && (
                            <span
                              title={t('problem:progress.failed')}
                              aria-label={t('problem:progress.failed')}
                            >
                              {' '}
                              ✗
                            </span>
                          )}
                      </a>
                    </td>
                    <td>{problem.rating || '-'}</td>
                    <td>{problem.solvedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </details>
  );
}
