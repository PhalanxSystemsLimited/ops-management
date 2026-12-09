/** Shared by the server (zod schema) and the browser (live checklist). Keep this file dependency-free. */
export const PASSWORD_RULES = [
  { id: 'length', label: '12+ characters', test: (v: string) => v.length >= 12 },
  { id: 'upper', label: 'Uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { id: 'digit', label: 'Numeric digit', test: (v: string) => /\d/.test(v) },
  { id: 'symbol', label: 'Special symbol', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
] as const;
