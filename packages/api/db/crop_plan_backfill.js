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
 * The crop plan backfill: fills the new model (farm_crop, the hidden "No variety" rows) from
 * existing crop varieties and plans. Run by the backfill migration, and again when the legacy
 * endpoints are removed, so every step only touches what is not backfilled yet.
 */

import { createNoVarietyCandidateTable } from './no_variety_candidate.js';

// Each variety's number of non-deleted plans; join it as "plan_counts"
const PLAN_COUNTS = `(
  SELECT crop_variety_id, COUNT(*) AS plan_count
  FROM management_plan
  WHERE deleted = false
  GROUP BY crop_variety_id
)`;

// Most plans first; ties go to the oldest, then the lowest id so every run picks the same one
const MOST_PLANNED_FIRST =
  'COALESCE(plan_counts.plan_count, 0) DESC, cv.created_at, cv.crop_variety_id';

// Sale quantities are stored in kg, l or as a count; quantity_unit is only the unit shown
const QUANTITY_KIND = `
  CASE
    WHEN s.quantity_unit IN ('kg', 'mt', 'lb', 't') THEN 'weight'
    WHEN s.quantity_unit IN ('ml', 'l', 'fl-oz', 'gal') THEN 'volume'
    ELSE s.quantity_unit
  END`;

/**
 * Inserts a farm_crop for every crop a farm has a non-deleted variety of, unless the farm already
 * has one. Its values are copied from the farm's most-planned variety of that crop; an empty
 * can_be_cover_crop becomes false, because farm_crop requires one, and an empty HS code falls back
 * to the catalogue crop's. Each new row's id is logged to migration_deletion_logs under
 * migrationName as { id, inserted: true }, so the migration's down() knows which rows it created.
 */
export const insertMissingFarmCrops = async (knex, migrationName) => {
  await knex.raw(
    `
    WITH inserted AS (
      INSERT INTO farm_crop (
        farm_id, crop_id, lifecycle, can_be_cover_crop, days_to_harvest, hs_code_id,
        created_by_user_id, updated_by_user_id
      )
      SELECT DISTINCT ON (cv.farm_id, cv.crop_id)
        cv.farm_id,
        cv.crop_id,
        cv.lifecycle,
        COALESCE(cv.can_be_cover_crop, false),
        cv.harvest_days,
        COALESCE(cv.hs_code_id, c.hs_code_id),
        '1',
        '1'
      FROM crop_variety cv
      JOIN crop c ON c.crop_id = cv.crop_id
      LEFT JOIN ${PLAN_COUNTS} plan_counts ON plan_counts.crop_variety_id = cv.crop_variety_id
      WHERE cv.deleted = false
      ORDER BY cv.farm_id, cv.crop_id, ${MOST_PLANNED_FIRST}
      ON CONFLICT (farm_id, crop_id) WHERE deleted = false DO NOTHING
      RETURNING id
    )
    INSERT INTO migration_deletion_logs (migration_name, table_name, data)
    SELECT :migrationName, 'farm_crop', jsonb_build_object('id', inserted.id, 'inserted', true)
    FROM inserted
  `,
    { migrationName },
  );
};

/**
 * Merges each farm crop's "No variety" candidates (and its hidden row, if it already has one) into
 * one variety, which becomes the hidden row: the existing hidden row, else the most-planned
 * candidate. The others' plans, sale lines and expense allocations move to it, and they are
 * soft-deleted. Lines that then collide (same sale or expense, same variety) are added together.
 *
 * Everything this changes is logged to migration_deletion_logs first, under migrationName, so the
 * migration's down() can undo it. data holds, per table_name:
 *   - management_plan: management_plan_id and its crop_variety_id before the merge
 *   - crop_variety_sale, farm_expense_crop_variety: the whole row before it was replaced
 *   - crop_variety: crop_variety_id with its deleted and represents_crop before the merge
 */
export const mergeNoVarietyCandidates = async (knex, migrationName) => {
  await createNoVarietyCandidateTable(knex);

  // no_variety_group (crop_variety_id, hidden_row_id): every variety of a farm crop's "No variety"
  // group, with the variety that becomes the group's hidden row. The hidden row's own
  // hidden_row_id is its crop_variety_id.
  await knex.raw(`
    CREATE TEMP TABLE no_variety_group ON COMMIT DROP AS
    WITH group_variety_ids AS (
      SELECT crop_variety_id FROM no_variety_candidate
      UNION
      SELECT crop_variety_id FROM crop_variety WHERE represents_crop = true AND deleted = false
    )
    SELECT
      cv.crop_variety_id,
      first_value(cv.crop_variety_id) OVER (
        PARTITION BY cv.farm_id, cv.crop_id
        ORDER BY cv.represents_crop DESC, ${MOST_PLANNED_FIRST}
      ) AS hidden_row_id
    FROM group_variety_ids ids
    JOIN crop_variety cv ON cv.crop_variety_id = ids.crop_variety_id
    LEFT JOIN ${PLAN_COUNTS} plan_counts ON plan_counts.crop_variety_id = cv.crop_variety_id
  `);
  await knex.raw('CREATE INDEX ON no_variety_group (crop_variety_id)');
  await knex.raw('ANALYZE no_variety_group');

  // Sale lines that will be added together must measure the same thing (weight, volume or count)
  const mismatched = await knex.raw(`
    SELECT COUNT(*)::int AS count FROM (
      SELECT s.sale_id, g.hidden_row_id
      FROM crop_variety_sale s
      JOIN no_variety_group g ON g.crop_variety_id = s.crop_variety_id
      GROUP BY s.sale_id, g.hidden_row_id
      HAVING COUNT(DISTINCT ${QUANTITY_KIND}) > 1
    ) colliding
  `);
  if (mismatched.rows[0].count > 0) {
    throw new Error(
      `${mismatched.rows[0].count} sales have lines to merge with different kinds of quantity`,
    );
  }

  // Lines of merged-away varieties, and the hidden row's lines in the same sale or expense: these
  // are replaced by one line per sale or expense
  await knex.raw(`
    CREATE TEMP TABLE sale_line_to_replace ON COMMIT DROP AS
    SELECT s.*, g.hidden_row_id
    FROM crop_variety_sale s
    JOIN no_variety_group g ON g.crop_variety_id = s.crop_variety_id
    WHERE (s.sale_id, g.hidden_row_id) IN (
      SELECT s2.sale_id, g2.hidden_row_id
      FROM crop_variety_sale s2
      JOIN no_variety_group g2 ON g2.crop_variety_id = s2.crop_variety_id
      WHERE g2.crop_variety_id <> g2.hidden_row_id
    )
  `);
  await knex.raw(`
    CREATE TEMP TABLE expense_line_to_replace ON COMMIT DROP AS
    SELECT e.*, g.hidden_row_id
    FROM farm_expense_crop_variety e
    JOIN no_variety_group g ON g.crop_variety_id = e.crop_variety_id
    WHERE (e.farm_expense_id, g.hidden_row_id) IN (
      SELECT e2.farm_expense_id, g2.hidden_row_id
      FROM farm_expense_crop_variety e2
      JOIN no_variety_group g2 ON g2.crop_variety_id = e2.crop_variety_id
      WHERE g2.crop_variety_id <> g2.hidden_row_id
    )
  `);

  await knex.raw(
    `
    INSERT INTO migration_deletion_logs (migration_name, table_name, data)

    SELECT :migrationName, 'management_plan',
      jsonb_build_object('management_plan_id', mp.management_plan_id, 'crop_variety_id', mp.crop_variety_id)
    FROM management_plan mp
    JOIN no_variety_group g ON g.crop_variety_id = mp.crop_variety_id
    WHERE g.crop_variety_id <> g.hidden_row_id

    UNION ALL

    SELECT :migrationName, 'crop_variety_sale', to_jsonb(s) - 'hidden_row_id'
    FROM sale_line_to_replace s

    UNION ALL

    SELECT :migrationName, 'farm_expense_crop_variety', to_jsonb(e) - 'hidden_row_id'
    FROM expense_line_to_replace e

    UNION ALL

    SELECT :migrationName, 'crop_variety',
      jsonb_build_object(
        'crop_variety_id', cv.crop_variety_id,
        'deleted', cv.deleted,
        'represents_crop', cv.represents_crop
      )
    FROM crop_variety cv
    JOIN no_variety_group g ON g.crop_variety_id = cv.crop_variety_id
    WHERE g.crop_variety_id <> g.hidden_row_id OR cv.represents_crop = false
  `,
    { migrationName },
  );

  // Point plans at the hidden row (including deleted ones, so none stays on a merged-away variety)
  await knex.raw(`
    UPDATE management_plan mp
    SET crop_variety_id = g.hidden_row_id
    FROM no_variety_group g
    WHERE g.crop_variety_id = mp.crop_variety_id
      AND g.crop_variety_id <> g.hidden_row_id
  `);

  // Replace the lines with one line per sale on the hidden row, adding up quantity and value.
  // The unit comes from the hidden row's own line, or from one of the other lines if the sale
  // didn't have a line for the hidden row
  await knex.raw(`
    DELETE FROM crop_variety_sale s
    USING sale_line_to_replace l
    WHERE s.sale_id = l.sale_id AND s.crop_variety_id = l.crop_variety_id
  `);
  await knex.raw(`
    INSERT INTO crop_variety_sale (sale_id, crop_variety_id, quantity, sale_value, quantity_unit)
    SELECT
      sale_id,
      hidden_row_id,
      SUM(quantity),
      SUM(sale_value),
      (array_agg(quantity_unit ORDER BY crop_variety_id = hidden_row_id DESC, crop_variety_id))[1]
    FROM sale_line_to_replace
    GROUP BY sale_id, hidden_row_id
  `);

  // Replace the lines with one line per expense on the hidden row, adding up allocated_value
  await knex.raw(`
    DELETE FROM farm_expense_crop_variety e
    USING expense_line_to_replace l
    WHERE e.farm_expense_id = l.farm_expense_id AND e.crop_variety_id = l.crop_variety_id
  `);
  await knex.raw(`
    INSERT INTO farm_expense_crop_variety (farm_expense_id, crop_variety_id, allocated_value)
    SELECT farm_expense_id, hidden_row_id, SUM(allocated_value)
    FROM expense_line_to_replace
    GROUP BY farm_expense_id, hidden_row_id
  `);

  // Soft-delete merged-away varieties, and make the hidden row represent the crop if it didn't
  // already
  await knex.raw(`
    UPDATE crop_variety cv
    SET deleted = true
    FROM no_variety_group g
    WHERE g.crop_variety_id = cv.crop_variety_id
      AND g.crop_variety_id <> g.hidden_row_id
  `);
  await knex.raw(`
    UPDATE crop_variety cv
    SET represents_crop = true
    FROM no_variety_group g
    WHERE g.crop_variety_id = cv.crop_variety_id
      AND g.crop_variety_id = g.hidden_row_id
      AND cv.represents_crop = false
  `);
};

/**
 * Inserts a hidden "No variety" row for every farm crop that has none yet, mirroring
 * createFarmCrop: named after the crop, with the farm crop's lifecycle, cover crop, days to harvest
 * and HS code, and the crop's transplant values and photo. Each new row's id is logged to
 * migration_deletion_logs under migrationName as { crop_variety_id, inserted: true }, so the
 * migration's down() knows which rows it created.
 */
export const insertMissingHiddenRows = async (knex, migrationName) => {
  await knex.raw(
    `
    WITH inserted AS (
      INSERT INTO crop_variety (
        farm_id, crop_id, crop_variety_name, represents_crop, lifecycle, can_be_cover_crop,
        needs_transplant, transplant_days, harvest_days, hs_code_id, crop_variety_photo_url,
        created_by_user_id, updated_by_user_id, created_at, updated_at
      )
      SELECT
        fc.farm_id,
        fc.crop_id,
        COALESCE(c.crop_common_name, ''),
        true,
        -- crop_variety.lifecycle can't be empty; 'ANNUAL' is its column default
        COALESCE(fc.lifecycle, 'ANNUAL'),
        fc.can_be_cover_crop,
        c.needs_transplant,
        c.transplant_days,
        fc.days_to_harvest,
        fc.hs_code_id,
        c.crop_photo_url,
        '1',
        '1',
        now(),
        now()
      FROM farm_crop fc
      JOIN crop c ON c.crop_id = fc.crop_id
      WHERE fc.deleted = false
        AND NOT EXISTS (
          SELECT 1
          FROM crop_variety cv
          WHERE cv.farm_id = fc.farm_id
            AND cv.crop_id = fc.crop_id
            AND cv.represents_crop = true
            AND cv.deleted = false
        )
      RETURNING crop_variety_id
    )
    INSERT INTO migration_deletion_logs (migration_name, table_name, data)
    SELECT :migrationName, 'crop_variety',
      jsonb_build_object('crop_variety_id', inserted.crop_variety_id, 'inserted', true)
    FROM inserted
  `,
    { migrationName },
  );
};
