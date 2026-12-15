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

import {
  insertMissingFarmCrops,
  mergeNoVarietyCandidates,
  insertMissingHiddenRows,
  undoCropPlanBackfill,
} from '../crop_plan_backfill.js';

const MIGRATION_NAME = 'backfill_crop_plans';

// Fills farm_crop and the hidden "No variety" rows from existing varieties and plans
export const up = async function (knex) {
  // Row locks: fail after 10s of waiting rather than hang
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  // Fail rather than run on if a statement takes far longer than on the production copy (under a minute)
  await knex.raw("SET LOCAL statement_timeout = '5min'");

  await insertMissingFarmCrops(knex, MIGRATION_NAME);
  await mergeNoVarietyCandidates(knex, MIGRATION_NAME);
  await insertMissingHiddenRows(knex, MIGRATION_NAME);
};

// Undoes up(); see undoCropPlanBackfill
export const down = async function (knex) {
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  // Fail rather than run on if a statement takes far longer than on the production copy (under a minute)
  await knex.raw("SET LOCAL statement_timeout = '5min'");

  await undoCropPlanBackfill(knex, MIGRATION_NAME);
};
