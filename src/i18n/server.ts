import { createServerFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { COOKIE_NAME, DEFAULT_LANG, type SupportedLanguage } from './language';

export const getLanguageServerFn = createServerFn({ method: "GET" }).handler(async (): Promise<SupportedLanguage> => {
  const cookieLang = getCookie(COOKIE_NAME);
  if (cookieLang && ['en', 'fr', 'ar'].includes(cookieLang)) {
    return cookieLang as SupportedLanguage;
  }
  
  // You could add logic here to read the "Accept-Language" header via getRequestHeader('accept-language')
  // For simplicity and matching requirements, fallback to DEFAULT_LANG
  return DEFAULT_LANG;
});
