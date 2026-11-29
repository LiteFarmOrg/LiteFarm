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

export const up = async function (knex) {
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  await knex.schema.alterTable('management_plan_group', (table) => {
    table.smallint('repetition_count').nullable().alter();
    table.jsonb('repetition_config').nullable().alter();
  });
};

export const down = async function (knex) {
  await knex.raw("SET LOCAL lock_timeout = '10s'");
  await knex('management_plan')
    .whereIn(
      'management_plan_group_id',
      knex('management_plan_group').select('management_plan_group_id').whereNull('repetition_count'),
    )
    .update({ management_plan_group_id: null });
  await knex('management_plan_group').whereNull('repetition_count').del();
  await knex.schema.alterTable('management_plan_group', (table) => {
    table.smallint('repetition_count').notNullable().alter();
    table.jsonb('repetition_config').notNullable().alter();
  });
};
