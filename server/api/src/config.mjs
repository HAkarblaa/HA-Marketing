const need = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
};

export const config = {
  port: Number(process.env.PORT || 8080),
  databaseUrl: need('DATABASE_URL'),
  postgrestUrl: process.env.POSTGREST_URL || 'http://rest:3000',
  functionsUrl: process.env.FUNCTIONS_URL || 'http://functions:9000',
  jwtSecret: need('JWT_SECRET'),
  anonKey: need('ANON_KEY'),
  serviceKey: need('SERVICE_ROLE_KEY'),
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:8080').replace(/\/$/, ''),
  // عناوين Supabase القديمة: أي طلب داخلي موجّه إلها يتحوّل لهذا السيرفر
  legacyUrls: (process.env.LEGACY_URLS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  storageDir: process.env.STORAGE_DIR || '/data/storage',
  jwtExpiry: Number(process.env.JWT_EXPIRY || 3600),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 50 * 1024 * 1024),
  minPasswordLength: Number(process.env.MIN_PASSWORD_LENGTH || 6),
  allowSignup: process.env.DISABLE_SIGNUP !== 'true',
  allowAnonymous: process.env.DISABLE_ANONYMOUS !== 'true',
  // "أنا لست روبوت": إذا انحط المفتاح السري يصير التحقق إجباري بالدخول وإنشاء الحساب
  turnstileSecret: process.env.TURNSTILE_SECRET || '',
  loginMaxFails: Number(process.env.LOGIN_MAX_FAILS || 5),
  loginLockMinutes: Number(process.env.LOGIN_LOCK_MINUTES || 15),
};
