/*
 *  Copyright 2026 LiteFarm.org
 *  This file is part of LiteFarm.
 *
 *  LiteFarm is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  LiteFarm is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 *  GNU General Public License for more details, see <https://www.gnu.org/licenses/>.
 */

/*
 * The "No variety" rule for the crop plan backfill. A variety becomes the crop's hidden "No variety"
 * row if its name, normalized (lowercase, accents removed, only letters and digits kept), is:
 *   1. empty, or has no letters or digits;
 *   2. a placeholder (PLACEHOLDERS);
 *   3. the crop's name in any webapp language (crop_names_data.js), or crop.crop_common_name,
 *      which also covers custom crops;
 *   4. one of the crop's old names (OLD_CROP_NAMES);
 *   5. the crop's short name: the part of a name in 3 or 4 before a comma or bracket.
 *
 * Everything runs in temporary tables and a temporary function, dropped when the migration's
 * transaction ends.
 */

import cropNames from './crop_names_data.js';

const PLACEHOLDERS = [
  'comum',
  'comun',
  'desc',
  'ne',
  'naosei',
  'na',
  'unknown',
  'common',
  'normal',
  'variety',
];

// Crop names before the crop translations were updated: English in 855902543 (2026-11-13), the
// other languages in 70e93594e (2026-11-18). Farmers named varieties after the crop name they saw
// at the time.
const OLD_CROP_NAMES = [
  ['LIME', 'Lime'],
  ['LIME', 'Lima'],
  ['LIME', 'Limão'],
  ['LIME', 'Limette'],
  ['LIME', 'चूना'],
  ['LIME', 'ក្រូចឆ្មារ'],
  ['LIME', 'നാരങ്ങ'],
  ['LIME', 'ਨਿੰਬੂ'],
  ['LIME_SWEET', 'Lime, sweet'],
  ['LIME_SWEET', 'Limette, süß'],
  ['LIME_SWEET', 'Citron doux, Limette'],
  ['LIME_SWEET', 'मीठा चूना'],
  ['LIME_SWEET', 'നാരങ്ങ, മധുരമുള്ളത്'],
  ['LIME_SWEET', 'ਨਿੰਬੂ, ਮਿੱਠਾ'],
  ['ENDIVE', 'Chicória'],
  ['CHICORY_FOR_GREENS', 'Chicória para hortaliça'],
];

// pg_temp.normalize_name(name): lowercase, accents removed, only letters and digits kept.
// e.g., 'Lime, sweet' → 'limesweet', ' Limão-Tahiti!' → 'limaotahiti', NULL → ''.
// Lives in this connection's temporary schema, so it is never saved to the database.
// COLLATE "und-x-icu" makes lower() and [:alnum:] follow Unicode rules instead of the database's
// locale, so letters in any script count. Under the C locale only ASCII letters count, and a Hindi
// name would normalize to ''.
const createNormalizeNameFunction = async (knex) => {
  await knex.raw(`
    CREATE OR REPLACE FUNCTION pg_temp.normalize_name(name text) RETURNS text
    LANGUAGE sql IMMUTABLE AS $$
      SELECT regexp_replace(
        translate(
          lower(coalesce(name, '') COLLATE "und-x-icu"),
          'áàâãäåéèêëíìîïóòôõöúùûüçñý',
          'aaaaaaeeeeiiiiooooouuuucny'
        ),
        '[^[:alnum:]]', '', 'g'
      )
    $$
  `);
};

// crop_name_normalized (crop_id, full_name, short_name): one row per name of each crop (its
// translations, its old names and its crop_common_name), normalized
const createCropNameTable = async (knex) => {
  await knex.raw(`
    CREATE TEMP TABLE crop_translation_name (
      crop_translation_key text NOT NULL,
      name text NOT NULL
    ) ON COMMIT DROP
  `);

  await knex('crop_translation_name').insert(
    [...cropNames, ...OLD_CROP_NAMES].map(([key, name]) => ({ crop_translation_key: key, name })),
  );

  await knex.raw(`
    CREATE TEMP TABLE crop_name_normalized ON COMMIT DROP AS
    WITH names AS (
      SELECT c.crop_id, n.name
      FROM crop c
      JOIN crop_translation_name n ON n.crop_translation_key = c.crop_translation_key
      UNION
      SELECT crop_id, crop_common_name
      FROM crop
    )
    SELECT DISTINCT
      crop_id,
      pg_temp.normalize_name(name) AS full_name,
      pg_temp.normalize_name(split_part(regexp_replace(name, '\\s*\\(.*$', ''), ',', 1)) AS short_name
    FROM names
  `);

  await knex.raw('CREATE INDEX ON crop_name_normalized (crop_id, full_name)');
  await knex.raw('CREATE INDEX ON crop_name_normalized (crop_id, short_name)');
  // Temp tables are never analyzed automatically; give the planner statistics for the joins below
  await knex.raw('ANALYZE crop_name_normalized');
};

/**
 * Finds the varieties that should become "No variety" and lists them in a temporary table,
 * no_variety_candidate (crop_variety_id, farm_id, crop_id). Calling this twice in one transaction
 * fails, because the tables already exist.
 */
export const createNoVarietyCandidateTable = async (knex) => {
  await createNormalizeNameFunction(knex);
  await createCropNameTable(knex);

  // Normalizes each non-deleted variety's name once (the LATERAL subquery), then keeps the variety
  // if that name matches any of the rules at the top of this file
  await knex.raw(
    `
    CREATE TEMP TABLE no_variety_candidate ON COMMIT DROP AS
    SELECT cv.crop_variety_id, cv.farm_id, cv.crop_id
    FROM crop_variety cv
    CROSS JOIN LATERAL (SELECT pg_temp.normalize_name(cv.crop_variety_name) AS name) normalized
    WHERE cv.deleted = false
      AND (
        normalized.name = ''
        OR normalized.name = ANY(?)
        OR EXISTS (
          SELECT 1
          FROM crop_name_normalized n
          WHERE n.crop_id = cv.crop_id
            AND (n.full_name = normalized.name OR n.short_name = normalized.name)
        )
      )
  `,
    [PLACEHOLDERS],
  );

  await knex.raw('CREATE INDEX ON no_variety_candidate (crop_variety_id)');
  // Temp tables are never analyzed automatically; give the planner statistics for the joins below
  await knex.raw('ANALYZE no_variety_candidate');
};
