export const LANGUAGES = ['javascript', 'typescript', 'python', 'java'];

export const LANGUAGE_LABELS = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
};

export function normalizeLanguage(value) {
  if (value === undefined || value === null || value === '') return 'javascript';
  const key = String(value).trim().toLowerCase();
  return LANGUAGES.includes(key) ? key : null;
}
