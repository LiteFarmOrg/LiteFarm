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

export async function up(knex) {
  await knex.schema.createTable('task_series', (table) => {
    table.uuid('series_id').primary();
    table.uuid('farm_id').notNullable().references('farm_id').inTable('farm').onDelete('CASCADE');
    table
      .integer('source_task_id')
      .notNullable()
      .references('task_id')
      .inTable('task')
      .onDelete('CASCADE');
    table.jsonb('rule').notNullable();
    table.boolean('stopped').notNullable().defaultTo(false);
    table.index(['farm_id', 'source_task_id']);
  });
  await knex.schema.createTable('task_series_member', (table) => {
    table.integer('task_id').primary().references('task_id').inTable('task').onDelete('CASCADE');
    table
      .uuid('series_id')
      .notNullable()
      .references('series_id')
      .inTable('task_series')
      .onDelete('CASCADE');
    table.date('original_date').notNullable();
    table.unique(['series_id', 'original_date']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('task_series_member');
  await knex.schema.dropTable('task_series');
}
