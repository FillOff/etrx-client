'use client';

import { useCallback, useEffect, useState } from 'react';
import DdStyles from './dropdown.module.css';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Dropdown from './dropdown';
import { useAuth } from './auth-provider';

export default function Header() {
  const auth = useAuth();
  const [mounted, setMounted] = useState(false);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t, i18n } = useTranslation();

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleNavigation = useCallback(
    (targetPath: string) => {
      if (pathname === targetPath) {
        const currentParams = searchParams.toString();
        router.push(`${targetPath}?${currentParams}`);
      } else {
        router.push(targetPath);
      }
    },
    [pathname, router, searchParams],
  );

  if (!mounted) {
    return null;
  }

  return (
    <div
      key={i18n.language}
      className="flex items-center sticky top-0 z-50 w-full min-h-16 flex-wrap bg-main"
    >
      <div className="flex flex-1 flex-wrap items-center min-w-0">
        <h1
          className={`${DdStyles.header_elem_static} select-none bg-main-light font-bold italic text-[28px]`}
        >
          ETRX
        </h1>

        <button
          onClick={() => handleNavigation('/')}
          className={DdStyles.header_elem}
        >
          {t('header:main')}
        </button>

        <button
          onClick={() => handleNavigation('/contest')}
          className={DdStyles.header_elem}
        >
          {t('header:contests')}
        </button>

        <button
          onClick={() => handleNavigation('/students')}
          className={DdStyles.header_elem}
        >
          {t('header:users')}
        </button>

        <Dropdown
          header={t('header:problems')}
          onClick={() => handleNavigation('/problem')}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleNavigation('/tags');
            }}
            className={DdStyles.dropdown_elem}
          >
            {t('header:setup_tags_priority')}
          </button>
        </Dropdown>

        <button
          onClick={() => handleNavigation('/ladder')}
          className={DdStyles.header_elem}
        >
          {t('header:ladder')}
        </button>

        <button
          onClick={() => handleNavigation('/protocol')}
          className={DdStyles.header_elem}
        >
          {t('header:protocol')}
        </button>

        <button
          onClick={() => handleNavigation('/results')}
          className={DdStyles.header_elem}
        >
          {t('header:results')}
        </button>

        <button
          onClick={() => handleNavigation('/about')}
          className={DdStyles.header_elem}
        >
          {t('header:about')}
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-4 ml-auto mr-2 py-1">
        <div className="flex flex-col items-left text-xs text-white">
          <div>Version: {process.env.NEXT_PUBLIC_VERSION}</div>
        </div>
        <button
          type="button"
          className={DdStyles.profileButton}
          onClick={() => handleNavigation('/profile')}
          aria-label={t('account:profile')}
          title={
            auth.authenticated
              ? t('account:profileOf', {
                  name: auth.handle ?? auth.email ?? '',
                })
              : t('account:profile')
          }
        >
          <svg
            viewBox="0 0 24 24"
            width="26"
            height="26"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
          </svg>
          {auth.authenticated && !auth.handle && (
            <span className={DdStyles.profileBadge} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
