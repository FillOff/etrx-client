import { cookies } from 'next/headers';
import LanguageProvider from './language-provider';

export default async function LanguageGate({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const value = (await cookies()).get('selected_language')?.value;
  const language = value === 'en' ? 'en' : 'ru';
  return <LanguageProvider language={language}>{children}</LanguageProvider>;
}
