// Public configuration. The publishable key is designed to be public; access is enforced by the database.
// NEVER put a service-role key or any secret in this file.
// Secretaría, Obreros and Congregación share this database; Finance has its own.
export const SUPABASE_URL = "https://djtxsjqjlbkadkixdulg.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_FwEYkQTgpcgzwzSE5np5JA_wa7ZkFs-";
export const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

export const HERO_IMAGE =
  "https://rayrtuqztdc8phcw.public.blob.vercel-storage.com/website/bg-hero-home-IDI-sfOcMjNX6V706uKIUE87EGyxu46Ju1.webp";
export const CHURCH_SITE = "https://www.iglesiadediosisraelita.org/";
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
// Needed by util.js (shared with Finance); Secretaría shows no money.
export const CURRENCY = "USD";
