export const COOKIE_NAME = 'stockify-lang';
export const DEFAULT_LANG = 'en';

export const supportedLanguages = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'fr', name: 'Français', dir: 'ltr' },
  { code: 'ar', name: 'العربية', dir: 'rtl' }
] as const;

export type SupportedLanguage = typeof supportedLanguages[number]['code'];
