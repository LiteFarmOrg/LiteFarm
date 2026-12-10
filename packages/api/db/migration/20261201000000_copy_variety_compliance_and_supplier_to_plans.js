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

const MIGRATION_NAME = 'copy_variety_compliance_and_supplier_to_plans';

// Copy each variety's compliance info (organic, searched, genetically engineered, treated) and
// the supplier onto its plans. The variety keeps its own: old cached apps still read them.
// Each plan written is logged to migration_deletion_logs, so down() clears only those.
export const up = async function (knex) {
  // Row locks on management_plan: fail after 10s of waiting rather than hang
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  // Fail rather than run on if a statement takes far longer than on the production copy (under a minute)
  await knex.raw("SET LOCAL statement_timeout = '5min'");

  // Skip varieties with no values to avoid writing nulls over nulls
  await knex.raw(
    `
    WITH updated AS (
      UPDATE management_plan mp
      SET seed_supplier = cv.supplier,
          organic = cv.organic,
          treated = cv.treated,
          genetically_engineered = cv.genetically_engineered,
          searched = cv.searched
      FROM crop_variety cv
      WHERE mp.crop_variety_id = cv.crop_variety_id
        AND (
          cv.supplier IS NOT NULL
          OR cv.organic IS NOT NULL
          OR cv.treated IS NOT NULL
          OR cv.genetically_engineered IS NOT NULL
          OR cv.searched IS NOT NULL
        )
      RETURNING mp.management_plan_id
    )
    INSERT INTO migration_deletion_logs (migration_name, table_name, data)
    SELECT :migrationName, 'management_plan',
      jsonb_build_object('management_plan_id', updated.management_plan_id)
    FROM updated
  `,
    { migrationName: MIGRATION_NAME },
  );
};

// Clears the values only on the plans up() wrote, so values users entered on other plans stay.
// A value a user changed since on one of those plans is cleared too.
export const down = async function (knex) {
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  // Fail rather than run on if a statement takes far longer than on the production copy (under a minute)
  await knex.raw("SET LOCAL statement_timeout = '5min'");

  await knex.raw(
    `
    UPDATE management_plan mp
    SET seed_supplier = NULL,
        organic = NULL,
        treated = NULL,
        genetically_engineered = NULL,
        searched = NULL
    FROM migration_deletion_logs l
    WHERE l.migration_name = :migrationName
      AND l.table_name = 'management_plan'
      AND mp.management_plan_id = (l.data ->> 'management_plan_id')::int
  `,
    { migrationName: MIGRATION_NAME },
  );

  await knex('migration_deletion_logs').where('migration_name', MIGRATION_NAME).del();
};
