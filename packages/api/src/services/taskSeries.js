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

import { isDeepStrictEqual } from 'node:util';
import TaskModel from '../models/taskModel.js';
import knex from '../util/knex.js';
import { customError } from '../util/customErrors.js';
import { fromTaskId } from '../middleware/acl/hasFarmAccess.js';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function validDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value)
  );
}

function validateRule(rule) {
  if (
    !rule ||
    !['day', 'week', 'month', 'year'].includes(rule.interval) ||
    !Number.isInteger(rule.frequency) ||
    rule.frequency < 1 ||
    rule.frequency > 50 ||
    !validDate(rule.start) ||
    (rule.interval === 'week' &&
      (!Array.isArray(rule.days) ||
        !rule.days.length ||
        !rule.days.every((day) => weekdays.includes(day))))
  ) {
    throw customError('Invalid repeat settings');
  }
}

export async function linkRepeat(trx, req, repeat, task) {
  if (!repeat) return;
  const { series_id, source_task_id, rule } = repeat;
  const { farm_id } = req.headers;
  validateRule(rule);
  if (
    !Number.isInteger(source_task_id) ||
    source_task_id === task.task_id ||
    (await fromTaskId(source_task_id, trx))?.farm_id !== farm_id
  ) {
    throw customError('Invalid source task', 403);
  }
  const source = await trx('task').where({ task_id: source_task_id, deleted: false }).first();
  if (
    !source ||
    source.task_type_id !== task.task_type_id ||
    (source.owner_user_id !== req.auth.user_id &&
      !(await trx('userFarm')
        .where({ farm_id, user_id: req.auth.user_id, status: 'Active' })
        .whereIn('role_id', [1, 2, 5])
        .first()))
  ) {
    throw customError('Cannot repeat this task', 403);
  }
  await trx('task_series')
    .insert({ series_id, source_task_id, farm_id, rule })
    .onConflict('series_id')
    .ignore();
  const series = await trx('task_series')
    .where({ series_id, source_task_id, farm_id })
    .forUpdate()
    .first();
  if (!series || series.stopped || !isDeepStrictEqual(series.rule, rule)) {
    throw customError('The task series has changed', 409);
  }
  await trx('task_series_member').insert({
    series_id,
    task_id: task.task_id,
    original_date: task.due_date,
  });
}

function seriesForTask(db, farm_id, task_id) {
  return db('task_series')
    .where({ farm_id })
    .where((query) => {
      query
        .where({ source_task_id: task_id })
        .orWhereIn('series_id', db('task_series_member').select('series_id').where({ task_id }));
    });
}

function tasksInSeries(db, series) {
  return db('task')
    .where({ deleted: false })
    .where((query) => {
      query
        .where({ task_id: series.source_task_id })
        .orWhereIn(
          'task_id',
          db('task_series_member').select('task_id').where({ series_id: series.series_id }),
        );
    })
    .select(
      'task_id',
      'assignee_user_id',
      'complete_date',
      'abandon_date',
      db.raw("to_char(due_date, 'YYYY-MM-DD') as due_date"),
    )
    .orderBy(['due_date', 'task_id']);
}

export async function getTaskSeries(req, res, next) {
  try {
    const series = await seriesForTask(knex, req.headers.farm_id, req.params.task_id);
    const result = await Promise.all(
      series.map(async (item) => ({
        ...item,
        tasks: await tasksInSeries(knex, item),
      })),
    );
    return res.json(result);
  } catch (error) {
    return next(error);
  }
}

export async function updateTaskSeries(req, res, next) {
  if (![1, 2, 5].includes(req.role)) return res.sendStatus(403);
  try {
    const { expected, dates, rule, stop } = req.body;
    if (stop !== true) {
      validateRule(rule);
    }
    await knex.transaction(async (trx) => {
      const series = await seriesForTask(trx, req.headers.farm_id, req.params.task_id)
        .where({ series_id: req.params.series_id, stopped: false })
        .forUpdate()
        .first();
      if (!series) throw customError('Series unavailable', 409);
      const tasks = await tasksInSeries(trx, series).forUpdate();
      const selected = tasks.find((task) => task.task_id === Number(req.params.task_id));
      if (!selected) throw customError('Task unavailable', 409);
      const [{ today }] = await trx.select(trx.raw("to_char(current_date, 'YYYY-MM-DD') as today"));
      const future = tasks.filter(
        (task) =>
          task.task_id !== series.source_task_id &&
          task.due_date > selected.due_date &&
          task.due_date >= today &&
          !task.complete_date &&
          !task.abandon_date,
      );
      const current = future.map(({ task_id, due_date }) => ({ task_id, due_date }));
      if (!future.length || !isDeepStrictEqual(expected, current)) {
        throw customError('Refresh the task series before editing', 409);
      }
      if (stop === true) {
        await trx('task_series_member')
          .where({ series_id: series.series_id })
          .whereIn(
            'task_id',
            future.map((task) => task.task_id),
          )
          .del();
        await trx('task_series').where({ series_id: series.series_id }).update({ stopped: true });
        return;
      }
      const fixedDates = new Set(
        tasks.filter((task) => !future.includes(task)).map((task) => task.due_date),
      );
      if (
        !Array.isArray(dates) ||
        dates.length !== future.length ||
        dates.some(
          (date, index) =>
            !validDate(date) ||
            date < today ||
            date <= selected.due_date ||
            fixedDates.has(date) ||
            (index > 0 && date <= dates[index - 1]),
        )
      ) {
        throw customError('Invalid replacement dates');
      }
      for (const [index, task] of future.entries()) {
        if (task.due_date !== dates[index]) {
          await TaskModel.query(trx)
            .context(req.auth)
            .findById(task.task_id)
            .patch({ due_date: dates[index] });
        }
      }
      await trx('task_series').where({ series_id: series.series_id }).update({ rule });
    });
    return res.sendStatus(204);
  } catch (error) {
    if (error.type === 'LiteFarmCustom') return res.status(error.code).send(error.message);
    return next(error);
  }
}
