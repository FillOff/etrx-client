'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import GizmoSpinner from '../components/gizmo-spinner';
import { submissionUrl } from '../services/ladder';
import styles from './solution.module.css';

const apiUrl = process.env.NEXT_PUBLIC_API_URL;
const linesPerPage = 700;

function expandTabs(line: string) {
  return line.replace(/\t/g, '    ');
}

function drawCodePages(container: HTMLElement, rawSource: string) {
  container.replaceChildren();

  const clean = rawSource.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let lines = clean.split('\n');
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length === 0) lines = [''];

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  const font = '15px Consolas, "Courier New", monospace';
  const lineHeight = 23;
  if (measureCtx) measureCtx.font = font;

  const charWidth = measureCtx ? measureCtx.measureText('M').width : 9;
  const prepared = lines.map((line) => expandTabs(line));
  const maxLineLength = Math.min(
    Math.max(prepared.reduce((m, l) => Math.max(m, l.length), 0), 40),
    400,
  );
  const lineNumberWidth = String(prepared.length).length * charWidth;
  const codeStartX = Math.ceil(lineNumberWidth) + 32;
  const cssWidth = Math.ceil(codeStartX + (maxLineLength + 2) * charWidth);
  const dpr = window.devicePixelRatio || 1;

  for (let start = 0; start < prepared.length; start += linesPerPage) {
    const pageLines = prepared.slice(start, start + linesPerPage);
    const cssHeight = Math.round(pageLines.length * lineHeight + 12);

    const wrapper = document.createElement('div');
    wrapper.className = styles.canvasPage;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    canvas.setAttribute('aria-hidden', 'true');

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cssWidth, cssHeight);
      ctx.font = font;
      ctx.textBaseline = 'middle';

      pageLines.forEach((line, i) => {
        const index = start + i;
        const y = i * lineHeight + lineHeight / 2 + 6;
        if (index % 2 === 1) {
          ctx.fillStyle = '#f5f5fa';
          ctx.fillRect(0, i * lineHeight + 6, cssWidth, lineHeight);
        }
        ctx.fillStyle = '#646464';
        ctx.textAlign = 'right';
        ctx.fillText(String(index + 1), lineNumberWidth + 12, y);
        ctx.fillStyle = '#1f2328';
        ctx.textAlign = 'left';
        ctx.fillText(line, codeStartX, y);
      });

      ctx.fillStyle = '#990000';
      ctx.fillRect(
        codeStartX - 12,
        0,
        3,
        Math.round(pageLines.length * lineHeight + 8),
      );
    }

    wrapper.appendChild(canvas);
    container.appendChild(wrapper);
  }
}

function SolutionViewer() {
  const searchParams = useSearchParams();
  const { t } = useTranslation('ladder');
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [language, setLanguage] = useState<string>('');
  const [attempt, setAttempt] = useState(0);

  const contestId = searchParams.get('contestId') || '';
  const submissionId = searchParams.get('submissionId') || '';
  const gym = searchParams.get('gym') === 'true';
  const source = searchParams.get('source') || '';
  const participantName = searchParams.get('name')?.trim() || '';
  const participantHandle = searchParams.get('handle')?.trim() || '';
  const participantLabel = participantName || participantHandle;
  const valid =
    /^\d+$/.test(contestId) && /^\d+$/.test(submissionId) && contestId !== '';
  const codeforcesHref = valid
    ? submissionUrl(
        { contestId: Number(contestId), gym, source },
        submissionId,
      )
    : '';

  const retry = useCallback(() => setAttempt((v) => v + 1), []);

  useEffect(() => {
    if (!valid) {
      setStatus('error');
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);
    let cancelled = false;
    setStatus('loading');

    const query = new URLSearchParams({ contestId });
    if (gym) query.set('gym', 'true');
    if (source) query.set('source', source);

    fetch(`${apiUrl}/api/submissions/${submissionId}/source?${query}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: { source?: string; language?: string | null }) => {
        if (cancelled || !containerRef.current) return;
        if (!data?.source) throw new Error('Empty solution');
        const languageLabel = data.language || '';
        drawCodePages(containerRef.current, data.source);
        setLanguage(languageLabel);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('Solution load failed', err);
        if (containerRef.current) containerRef.current.replaceChildren();
        setStatus('error');
      })
      .finally(() => window.clearTimeout(timeoutId));

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
      if (containerRef.current) containerRef.current.replaceChildren();
    };
  }, [valid, contestId, submissionId, gym, source, attempt]);

  return (
    <main
      className={styles.page}
      onContextMenu={(event) => event.preventDefault()}
      onCopy={(event) => event.preventDefault()}
      onCut={(event) => event.preventDefault()}
    >
      <div className={styles.toolbar}>
        <span className={styles.title}>{t('ladder:solutionTitle')}</span>
        {participantLabel && (
          <span
            className={styles.participant}
            title={t('ladder:solutionParticipantHint')}
          >
            {participantLabel}
            {participantHandle &&
              participantHandle !== participantLabel && (
                <span className={styles.handle}>{participantHandle}</span>
              )}
          </span>
        )}
        <span className={styles.meta}>
          #{submissionId} · contest {contestId}
        </span>
        {status === 'ready' && language && (
          <span className={styles.badge}>{language}</span>
        )}
        <span className={styles.hint}>{t('ladder:solutionImageHint')}</span>
      </div>
      <div className={styles.body}>
        {status === 'loading' && (
          <div className={styles.status} role="status">
            {t('ladder:solutionLoading')}
          </div>
        )}
        {status === 'error' && (
          <div className={styles.errorBox} role="alert">
            <div>{t('ladder:solutionLoadFailed')}</div>
            <div className={styles.errorActions}>
              <button
                type="button"
                className={styles.retryBtn}
                onClick={retry}
              >
                {t('ladder:solutionRetry')}
              </button>
              {codeforcesHref && (
                <Link
                  href={codeforcesHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.codeforcesLink}
                >
                  {t('ladder:solutionOpenOnCodeforces')}
                </Link>
              )}
            </div>
          </div>
        )}
        <div
          ref={containerRef}
          style={{ display: status === 'ready' ? 'contents' : 'none' }}
        />
      </div>
    </main>
  );
}

export default function SolutionPage() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <SolutionViewer />
    </Suspense>
  );
}
