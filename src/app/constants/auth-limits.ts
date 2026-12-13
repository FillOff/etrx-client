export const authLimits = {
  maxEmailLength: 256,
  maxHandleLength: 100,
  minPasswordLength: 8,
  maxPasswordLength: 100,
  maxExternalSessionIdLength: 128,
} as const;

export const passwordPattern = '(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).*';

export const handlePattern = '[A-Za-z0-9_.\\-]+';
