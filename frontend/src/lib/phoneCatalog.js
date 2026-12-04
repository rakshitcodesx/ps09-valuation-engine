/**
 * Phone brand/model catalog — single source of truth shared by the
 * target-phone form dropdowns and the scraper's launch-date table.
 *
 * Each entry carries:
 *   name         – display name shown in the <select>
 *   launchYear   – used to auto-compute age_months on model change
 *   launchMonth  – 1-indexed
 *   searchTerms  – array of lowercase fragments the backend scraper uses
 *                  to build Amazon India search queries and to match
 *                  titles in _age_months() / _LAUNCH_DATES
 */

/** @type {Array<{ brand: string, models: Array<{ name: string, launchYear: number, launchMonth: number, searchTerms: string[] }> }>} */
export const PHONE_CATALOG = [
  {
    brand: 'Apple (iPhone)',
    models: [
      { name: 'iPhone 18 Pro Max', launchYear: 2026, launchMonth: 9,  searchTerms: ['iphone 18 pro max'] },
      { name: 'iPhone 18 Pro',     launchYear: 2026, launchMonth: 9,  searchTerms: ['iphone 18 pro'] },
      { name: 'iPhone 17 Pro Max', launchYear: 2025, launchMonth: 9,  searchTerms: ['iphone 17 pro max'] },
      { name: 'iPhone 17 Pro',     launchYear: 2025, launchMonth: 9,  searchTerms: ['iphone 17 pro'] },
      { name: 'iPhone 17',         launchYear: 2025, launchMonth: 9,  searchTerms: ['iphone 17'] },
    ],
  },
  {
    brand: 'Samsung',
    models: [
      { name: 'Galaxy S26 Ultra', launchYear: 2026, launchMonth: 3,  searchTerms: ['galaxy s26 ultra'] },
      { name: 'Galaxy S26+',      launchYear: 2026, launchMonth: 2,  searchTerms: ['galaxy s26+', 'galaxy s26 plus'] },
      { name: 'Galaxy S26',       launchYear: 2026, launchMonth: 2,  searchTerms: ['galaxy s26'] },
      { name: 'Galaxy Z Fold 8',  launchYear: 2026, launchMonth: 7,  searchTerms: ['galaxy z fold 8'] },
      { name: 'Galaxy S25 Ultra', launchYear: 2025, launchMonth: 1,  searchTerms: ['galaxy s25 ultra'] },
    ],
  },
  {
    brand: 'Redmi',
    models: [
      { name: 'Redmi Note 17 Pro Max 5G', launchYear: 2026, launchMonth: 9,  searchTerms: ['redmi note 17 pro max'] },
      { name: 'Redmi Note 17 Pro 5G',     launchYear: 2026, launchMonth: 9,  searchTerms: ['redmi note 17 pro'] },
      { name: 'Redmi Note 17 5G',         launchYear: 2026, launchMonth: 8,  searchTerms: ['redmi note 17'] },
      { name: 'Redmi Turbo 5',            launchYear: 2026, launchMonth: 6,  searchTerms: ['redmi turbo 5'] },
      { name: 'Redmi 17 5G',              launchYear: 2026, launchMonth: 9,  searchTerms: ['redmi 17 5g', 'redmi 17'] },
    ],
  },
  {
    brand: 'OnePlus',
    models: [
      { name: 'OnePlus 13',   launchYear: 2025, launchMonth: 1,  searchTerms: ['oneplus 13'] },
      { name: 'OnePlus 13R',  launchYear: 2025, launchMonth: 1,  searchTerms: ['oneplus 13r'] },
      { name: 'OnePlus Nord 4', launchYear: 2024, launchMonth: 7, searchTerms: ['oneplus nord 4'] },
      { name: 'OnePlus 12',   launchYear: 2024, launchMonth: 1,  searchTerms: ['oneplus 12'] },
      { name: 'OnePlus 12R',  launchYear: 2024, launchMonth: 2,  searchTerms: ['oneplus 12r'] },
    ],
  },
  {
    brand: 'Google Pixel',
    models: [
      { name: 'Pixel 9 Pro XL', launchYear: 2024, launchMonth: 8,  searchTerms: ['pixel 9 pro xl'] },
      { name: 'Pixel 9 Pro',    launchYear: 2024, launchMonth: 8,  searchTerms: ['pixel 9 pro'] },
      { name: 'Pixel 9',        launchYear: 2024, launchMonth: 8,  searchTerms: ['pixel 9'] },
      { name: 'Pixel 8a',       launchYear: 2024, launchMonth: 5,  searchTerms: ['pixel 8a'] },
      { name: 'Pixel 8 Pro',    launchYear: 2023, launchMonth: 10, searchTerms: ['pixel 8 pro'] },
    ],
  },
];

/** Flat map: { brand, model } → { launchYear, launchMonth, searchTerms } */
export const MODEL_MAP = Object.fromEntries(
  PHONE_CATALOG.flatMap(({ brand, models }) =>
    models.map((m) => [`${brand}::${m.name}`, m])
  )
);

/** All brands in display order. */
export const BRANDS = PHONE_CATALOG.map((b) => b.brand);

/** Models for a given brand display name. */
export function modelsForBrand(brand) {
  return PHONE_CATALOG.find((b) => b.brand === brand)?.models ?? [];
}

/**
 * Compute age_months from a model's launch date to today.
 * Returns a rounded float ≥ 1.
 */
export function ageMonthsFromLaunch(launchYear, launchMonth) {
  const now = new Date();
  const months =
    (now.getFullYear() - launchYear) * 12 +
    (now.getMonth() + 1 - launchMonth);
  return Math.max(1, Math.round(months * 10) / 10);
}
