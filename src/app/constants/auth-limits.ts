export const authLimits = {
  maxEmailLength: 40,
  maxLoginEmailLength: 256,
  maxNameLength: 20,
  minHandleLength: 3,
  maxHandleLength: 24,
  minPasswordLength: 8,
  maxPasswordLength: 100,
  maxExternalSessionIdLength: 128,
} as const;

export const passwordPattern = '(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).*';

export const handlePattern = '[A-Za-z0-9_.\\-]+';
