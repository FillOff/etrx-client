'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import GizmoSpinner from '../components/gizmo-spinner';
import { submissionUrl } from '../services/ladder';
import styles from './solution.module.css';

function SolutionViewer() {
  const searchParams = useSearchParams();
  const { t } = useTranslation('ladder');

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
    ? submissionUrl({ contestId: Number(contestId), gym, source }, submissionId)
    : '';

  return (
    <main className={styles.page}>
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
        <span className={styles.hint}>{t('ladder:solutionHint')}</span>
      </div>
      <div className={styles.body}>
        <div className={styles.noticeBox} role="note">
          <div>{t('ladder:solutionLoginRequired')}</div>
          {codeforcesHref && (
            <div className={styles.noticeActions}>
              <Link
                href={codeforcesHref}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.codeforcesLink}
              >
                {t('ladder:solutionOpenOnCodeforces')}
              </Link>
            </div>
          )}
        </div>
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
