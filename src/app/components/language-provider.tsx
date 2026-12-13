'use client';

import { useEffect, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18next, { changeLanguage } from '../../i18n/client';

export default function LanguageProvider({
  language,
  children,
}: Readonly<{ language: string; children: React.ReactNode }>) {
  const [instance] = useState(() =>
    typeof window === 'undefined'
      ? i18next.cloneInstance({ lng: language })
      : i18next,
  );

  useEffect(() => {
    if (i18next.language !== language) changeLanguage(language);
  }, [language]);

  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
}
