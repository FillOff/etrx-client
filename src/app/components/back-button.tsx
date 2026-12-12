'use client';

import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

export default function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="actionButton"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push(fallback);
      }}
    >
      ← {t('common:back')}
    </button>
  );
}
