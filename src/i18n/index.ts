import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import Cookies from 'js-cookie';

import { COOKIE_NAME, DEFAULT_LANG, type SupportedLanguage } from './language';

import enCommon from './locales/en/common.json';
import enMarketing from './locales/en/marketing.json';
import enAuth from './locales/en/auth.json';

import frCommon from './locales/fr/common.json';
import frMarketing from './locales/fr/marketing.json';
import frAuth from './locales/fr/auth.json';

import arCommon from './locales/ar/common.json';
import arMarketing from './locales/ar/marketing.json';
import arAuth from './locales/ar/auth.json';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { common: enCommon, marketing: enMarketing, auth: enAuth },
      fr: { common: frCommon, marketing: frMarketing, auth: frAuth },
      ar: { common: arCommon, marketing: arMarketing, auth: arAuth },
    },
    // We will initialize the language explicitly from the router context or client detection
    lng: DEFAULT_LANG,
    fallbackLng: DEFAULT_LANG,
    ns: ['common', 'marketing', 'auth'],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
  });

export function changeLanguageAndDirection(lang: SupportedLanguage) {
  i18n.changeLanguage(lang);
  Cookies.set(COOKIE_NAME, lang, { expires: 365, path: '/' });
  
  try {
    localStorage.setItem(COOKIE_NAME, lang);
  } catch (e) {
    // Ignore localStorage errors
  }

  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}

export function detectLanguageFromClient(): SupportedLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANG;
  
  const cookieLang = Cookies.get(COOKIE_NAME);
  if (cookieLang && ['en', 'fr', 'ar'].includes(cookieLang)) return cookieLang as SupportedLanguage;
  
  try {
    const lsLang = localStorage.getItem(COOKIE_NAME);
    if (lsLang && ['en', 'fr', 'ar'].includes(lsLang)) return lsLang as SupportedLanguage;
  } catch(e) {
    // Ignore error
  }
  
  const browserLang = navigator.language.split('-')[0];
  if (['en', 'fr', 'ar'].includes(browserLang)) return browserLang as SupportedLanguage;
  
  return DEFAULT_LANG;
}

export default i18n;
