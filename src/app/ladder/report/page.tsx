'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import { useTranslation } from 'react-i18next';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import RatingMultiSelect from '@/app/components/rating-multiselect';
import {
  allDivisionsValue,
  divisionLabel,
  divisionOrder,
  fetchLadderData,
  formatRatingSelection,
  LadderLevel,
  LadderReport,
  ladderApi,
  ladderDefaultDivision,
  problemUrl,
} from '@/app/services/ladder';
import styles from './report.module.css';

function ReportClientPage() {
  const { t, i18n } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const topRef = useRef<HTMLDivElement>(null);
  const tableSectionRef = useRef<HTMLElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const pendingTableScrollRef = useRef(false);
  const [tagSearch, setTagSearch] = useState('');
  const [tableScrollWidth, setTableScrollWidth] = useState(0);
  const [tableOverflow, setTableOverflow] = useState(false);

  const division = searchParams.get('division') || ladderDefaultDivision;
  const ratings = searchParams.getAll('rating').filter(Boolean);
  const ratingKey = ratings.join('\n');
  const difficulty = searchParams.get('difficulty') || '';
  const tags = searchParams.getAll('tags').filter(Boolean);
  const tagKey = tags.join('\n');
  const branchMode = searchParams.get('exactTags') === 'true';
  const currentLanguage = i18n.language || 'ru';

  const requestQuery = new URLSearchParams();
  requestQuery.set('division', division);
  for (const rating of ratings) requestQuery.append('rating', rating);
  if (difficulty) requestQuery.set('difficulty', difficulty);
  for (const tag of tags) requestQuery.append('tags', tag);
  requestQuery.set('exactTags', branchMode ? 'true' : 'false');
  requestQuery.set('lang', currentLanguage);
  const reportUrl = `${ladderApi}/report?${requestQuery.toString()}`;

  const { data, error, isLoading, mutate } = useSWR<LadderReport>(
    reportUrl,
    fetchLadderData<LadderReport>,
  );

  const levels = useSWR(
    branchMode ? null : ladderApi + '/levels',
    fetchLadderData<LadderLevel[]>,
  );
  const ratingQuery = new URLSearchParams({ division });
  const ratingOptions = useSWR(
    !branchMode && division
      ? `${ladderApi}/ratings?${ratingQuery.toString()}`
      : null,
    fetchLadderData<number[]>,
  );
  const difficultyQuery = new URLSearchParams({ division });
  for (const rating of ratings) difficultyQuery.append('rating', rating);
  const difficultyOptions = useSWR(
    !branchMode && division
      ? `${ladderApi}/difficulties?${difficultyQuery.toString()}`
      : null,
    fetchLadderData<number[]>,
  );

  const knownDivisions = new Set(levels.data?.map((level) => level.division));
  const divisionOptions = [
    ...divisionOrder.filter(
      (value) => value === allDivisionsValue || knownDivisions.has(value),
    ),
    ...[...knownDivisions].filter((value) => !divisionOrder.includes(value)),
  ];
  if (!divisionOptions.includes(division)) divisionOptions.unshift(division);

  const filteredTags = useMemo(() => {
    const query = tagSearch.trim().toLowerCase();
    return (data?.availableTags || []).filter(
      (tag) => !query || tag.name.toLowerCase().includes(query),
    );
  }, [data?.availableTags, tagSearch]);

  const backQuery = new URLSearchParams();
  backQuery.set('division', division);
  for (const rating of ratings) backQuery.append('rating', rating);
  if (difficulty) backQuery.set('difficulty', difficulty);
  for (const tag of tags) backQuery.append('tags', tag);
  const backHref = `/ladder?${backQuery.toString()}`;

  const ratingText =
    ratings.length > 0
      ? formatRatingSelection(
          ratings.map(Number).filter(Number.isFinite),
          t('ladder:noRating'),
        )
      : t('ladder:anyRating');
  const tagsTitle = tags.length > 0 ? tags.join(' + ') : t('ladder:noTags');

  function replaceQuery(change: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(searchParams.toString());
    change(next);
    next.delete('exactTags');
    const query = next.toString();
    router.replace(`${pathname}${query ? `?${query}` : ''}`);
  }

  function setTags(nextTags: string[]) {
    pendingTableScrollRef.current = true;
    replaceQuery((next) => {
      next.delete('tags');
      for (const tag of nextTags) next.append('tags', tag);
    });
  }

  function toggleTag(name: string) {
    setTags(
      tags.includes(name)
        ? tags.filter((tag) => tag !== name)
        : [...tags, name],
    );
  }

  function changeDivision(value: string) {
    replaceQuery((next) => {
      next.set('division', value);
      next.delete('rating');
      next.delete('difficulty');
    });
  }

  function changeRatings(value: string[]) {
    replaceQuery((next) => {
      next.delete('rating');
      for (const rating of value) next.append('rating', rating);
      next.delete('difficulty');
    });
  }

  function changeDifficulty(value: string) {
    replaceQuery((next) => {
      if (value) next.set('difficulty', value);
      else next.delete('difficulty');
    });
  }

  function scrollToTop() {
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  useEffect(() => {
    if (!pendingTableScrollRef.current || !data) return;
    pendingTableScrollRef.current = false;
    if (data.tasks.length > 0)
      tableSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
  }, [data]);

  useEffect(() => {
    const node = tableScrollRef.current;
    if (!node || !data || data.tasks.length === 0) {
      setTableOverflow(false);
      return;
    }
    const update = () => {
      setTableScrollWidth(node.scrollWidth);
      setTableOverflow(node.scrollWidth > node.clientWidth + 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [data, tagKey, ratingKey, difficulty, division, currentLanguage]);

  function handleTableScroll() {
    const table = tableScrollRef.current;
    const top = topScrollRef.current;
    if (!table || !top) return;
    if (top.scrollLeft !== table.scrollLeft) top.scrollLeft = table.scrollLeft;
  }

  function handleTopScroll() {
    const table = tableScrollRef.current;
    const top = topScrollRef.current;
    if (!table || !top) return;
    if (table.scrollLeft !== top.scrollLeft) table.scrollLeft = top.scrollLeft;
  }

  return (
    <main className={styles.page} ref={topRef}>
      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.title}>{t('ladder:reportTitle')}</h1>
          <div className={styles.meta}>
            <span>
              {t('problem:tableHeaders.division')}:{' '}
              {divisionLabel(
                division,
                t('ladder:allDivisions'),
                t('ladder:noDivision'),
              )}
            </span>
            <span>
              {t('problem:tableHeaders.rating')}: {ratingText}
            </span>
            <span>
              {t('problem:tableHeaders.difficulty')}:{' '}
              {difficulty || t('ladder:anyDifficulty')}
            </span>
            <span>
              {t('ladder:reportTasks')}: {data?.totalTasks ?? '…'}
            </span>
          </div>
        </div>
        <Link className="actionButton" href={backHref}>
          {t('ladder:backToLadder')}
        </Link>
      </div>

      {!branchMode && (
        <>
          <section className={styles.controlsPanel}>
            <div className={styles.filterField}>
              <label htmlFor="report-division" className={styles.filterLabel}>
                {t('problem:tableHeaders.division')}
              </label>
              <select
                id="report-division"
                className={styles.selectInput}
                value={division}
                onChange={(event) => changeDivision(event.target.value)}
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
            </div>
            <div className={styles.filterField}>
              <span className={styles.filterLabel}>
                {t('problem:tableHeaders.rating')}
              </span>
              <RatingMultiSelect
                options={ratingOptions.data || []}
                value={ratings}
                onChange={changeRatings}
                disabled={
                  !division ||
                  ratingOptions.isLoading ||
                  Boolean(ratingOptions.error)
                }
                anyLabel={t('ladder:anyRating')}
                noRatingLabel={t('ladder:noRating')}
              />
            </div>
            <div className={styles.filterField}>
              <label htmlFor="report-difficulty" className={styles.filterLabel}>
                {t('problem:tableHeaders.difficulty')}
              </label>
              <select
                id="report-difficulty"
                className={styles.selectInput}
                value={difficulty}
                disabled={
                  !division ||
                  difficultyOptions.isLoading ||
                  Boolean(difficultyOptions.error)
                }
                onChange={(event) => changeDifficulty(event.target.value)}
              >
                <option value="">{t('ladder:anyDifficulty')}</option>
                {difficultyOptions.data?.map((value) => (
                  <option key={value} value={String(value)}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className={styles.tagPanel}>
            <h2 className={styles.sectionTitle}>
              {t('ladder:reportChooseTags')}
            </h2>
            <input
              type="search"
              className={styles.searchInput}
              placeholder={t('ladder:reportTagSearch')}
              value={tagSearch}
              onChange={(event) => setTagSearch(event.target.value)}
              aria-label={t('ladder:reportTagSearch')}
            />
            <div className={styles.tagPicker}>
              {filteredTags.map((tag) => (
                <label
                  key={tag.name}
                  className={`${styles.tagOption} ${
                    tags.includes(tag.name) ? styles.tagOptionActive : ''
                  }`}
                  title={`${tag.name} (${tag.priority})`}
                >
                  <input
                    type="checkbox"
                    checked={tags.includes(tag.name)}
                    onChange={() => toggleTag(tag.name)}
                  />
                  <span>
                    {tag.name} ({tag.priority})
                  </span>
                </label>
              ))}
            </div>
            {tags.length > 0 && (
              <div className={styles.selectedTags}>
                <span>{t('ladder:reportSelected')}:</span>
                {tags.map((tag) => (
                  <span key={tag} className={styles.selectedChip}>
                    {tag}
                    <button
                      type="button"
                      aria-label={`${t('ladder:reportClearTags')}: ${tag}`}
                      onClick={() => toggleTag(tag)}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => setTags([])}
                >
                  {t('ladder:reportClearTags')}
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {isLoading && <p role="status">{t('ladder:loading')}</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {t('ladder:reportLoadFailed')}{' '}
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => void mutate()}
          >
            {t('ladder:reportRetry')}
          </button>
        </p>
      )}

      {data && (
        <section className={styles.report} ref={tableSectionRef}>
          <h2 className={styles.tableTitle}>
            {tagsTitle}
            {data.tasks.length > 0 && (
              <span className={styles.taskCount}>
                {' '}
                ({data.tasks.length})
              </span>
            )}
          </h2>
          {data.tasks.length === 0 ? (
            <p className={styles.empty}>
              {branchMode || tags.length > 0
                ? t('ladder:reportEmpty')
                : t('ladder:reportChooseTagsHint')}
            </p>
          ) : (
            <>
              {tableOverflow && (
                <div
                  ref={topScrollRef}
                  className={styles.topScroll}
                  onScroll={handleTopScroll}
                  aria-hidden="true"
                >
                  <div
                    className={styles.topScrollInner}
                    style={{ width: tableScrollWidth }}
                  />
                </div>
              )}
              <div
                ref={tableScrollRef}
                className={styles.tableScroll}
                onScroll={handleTableScroll}
              >
                <table className={styles.reportTable}>
                  <thead>
                    <tr>
                      <th className={styles.participantHeader}>
                        {t('ladder:reportParticipant')}
                      </th>
                      {data.tasks.map((task) => (
                        <th key={`${task.contestId}/${task.index}`}>
                          <a
                            href={problemUrl(task)}
                            target="_blank"
                            rel="noreferrer"
                            title={`${task.contestId}${task.index}${
                              task.rating ? ` · ${task.rating}` : ''
                            }`}
                          >
                            {task.name}
                          </a>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => {
                      const fullName =
                        `${row.lastName} ${row.firstName}`.trim();
                      const label = fullName
                        ? `${fullName} (${row.handle})`
                        : row.handle;
                      const completed =
                        row.solvedCount === data.tasks.length &&
                        data.tasks.length > 0;
                      return (
                        <tr key={row.handle}>
                          <th
                            scope="row"
                            className={`${styles.participantCell} ${
                              completed ? styles.participantComplete : ''
                            }`}
                          >
                            <span className={styles.solvedCount}>
                              {row.solvedCount}
                            </span>
                            <span className={styles.participantName}>
                              {label}
                            </span>
                          </th>
                          {row.cells.map((status, index) => (
                            <td
                              key={`${row.handle}-${index}`}
                              className={
                                status === 'solved'
                                  ? styles.cellSolved
                                  : status === 'failed'
                                    ? styles.cellFailed
                                    : styles.cellEmpty
                              }
                              title={
                                status === 'solved'
                                  ? t('problem:progress.solved')
                                  : status === 'failed'
                                    ? t('problem:progress.failed')
                                    : undefined
                              }
                            >
                              {status === 'solved' ? (
                                <span aria-label={t('problem:progress.solved')}>
                                  ✓
                                </span>
                              ) : status === 'failed' ? (
                                <span aria-label={t('problem:progress.failed')}>
                                  ✗
                                </span>
                              ) : (
                                ''
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      <button
        type="button"
        className={styles.toTop}
        onClick={scrollToTop}
        title={t('ladder:toTop')}
      >
        ↑ {t('ladder:toTop')}
      </button>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <ReportClientPage />
    </Suspense>
  );
}
