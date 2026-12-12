import i18next from 'i18next';

export function tr(ru: string, en: string) {
  return i18next.language === 'en' ? en : ru;
}
