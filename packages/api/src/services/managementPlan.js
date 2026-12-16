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

import FieldWorkTypeModel from '../models/fieldWorkTypeModel.js';
import ManagementPlanModel from '../models/managementPlanModel.js';
import TaskModel from '../models/taskModel.js';
import TaskTypeModel from '../models/taskTypeModel.js';

/**
 * Inserts a management_plan and its tasks: a plant task unless the crop is already in the
 * ground, a transplant task when it needs one, and a harvest task, or a termination task for a
 * cover crop. Runs inside the caller's transaction.
 *
 * @param {import('objection').Transaction} trx
 * @param {object} auth - req.auth; tasks are inserted with it as their context.
 * @param {object} managementPlan - the management_plan to insert (crop_variety_id, name, notes), with its
 *   crop_management_plan nested, and the crop_management_plan's planting_management_plans nested in that.
 * @param {string | undefined} assigneeUserId - assigned to every task when set.
 * @returns {Promise<{ management_plan: object, tasks: object[] }>}
 */
export const createManagementPlanWithTasks = async (trx, auth, managementPlan, assigneeUserId) => {
  const { crop_management_plan } = managementPlan;

  const management_plan = await ManagementPlanModel.query(trx)
    .context({ user_id: auth.user_id })
    .upsertGraph(
      {
        crop_management_plan,
        crop_variety_id: managementPlan.crop_variety_id,
        name: managementPlan.name,
        notes: managementPlan.notes,
      },
      {
        noUpdate: true,
        noDelete: true,
        noInsert: ['location', 'crop_variety'],
      },
    );

  const tasks = [];
  const getTask = (due_date, task_type_id, task = {}) => {
    return {
      due_date,
      task_type_id,
      owner_user_id: auth.user_id,
      assignee_user_id: assigneeUserId,
      ...task,
    };
  };

  // Make plant task
  if (!crop_management_plan.already_in_ground) {
    const due_date = crop_management_plan.plant_date || crop_management_plan.seed_date;
    const { planting_management_plan_id } =
      management_plan.crop_management_plan.planting_management_plans.find(
        (planting_management_plan) => planting_management_plan.planting_task_type === 'PLANT_TASK',
      );

    const plantTaskType = await TaskTypeModel.query(trx)
      .where({
        farm_id: null,
        task_translation_key: 'PLANT_TASK',
      })
      .first();
    const plantTask = await TaskModel.query(trx)
      .context(auth)
      .upsertGraph(
        getTask(due_date, plantTaskType.task_type_id, {
          plant_task: { planting_management_plan_id },
        }),
      );
    tasks.push(plantTask);
  }

  //Make transplant task
  if (crop_management_plan.needs_transplant) {
    const due_date = crop_management_plan.transplant_date;
    const { planting_management_plan_id } =
      management_plan.crop_management_plan.planting_management_plans.find(
        (planting_management_plan) =>
          planting_management_plan.planting_task_type === 'TRANSPLANT_TASK',
      );
    const { planting_management_plan_id: prev_planting_management_plan_id } =
      management_plan.crop_management_plan.planting_management_plans.find(
        (planting_management_plan) =>
          planting_management_plan.is_final_planting_management_plan === false,
      );
    //TODO: move get task_type_id to frontend LF-1965
    const transplantTaskType = await TaskTypeModel.query(trx)
      .where({
        farm_id: null,
        task_translation_key: 'TRANSPLANT_TASK',
      })
      .first();
    const transplantTask = await TaskModel.query(trx)
      .context(auth)
      .upsertGraph(
        getTask(due_date, transplantTaskType.task_type_id, {
          transplant_task: {
            planting_management_plan_id,
            prev_planting_management_plan_id,
          },
        }),
      );
    tasks.push(transplantTask);
  }
  const { location_id, planting_management_plan_id } =
    management_plan.crop_management_plan.planting_management_plans.find(
      (planting_management_plan) =>
        management_plan.crop_management_plan.needs_transplant
          ? planting_management_plan.planting_task_type === 'TRANSPLANT_TASK'
          : planting_management_plan.planting_task_type !== 'TRANSPLANT_TASK',
    ) || {};
  const taskManagementPlansAndLocations = {
    //TODO: already_in_ground && is_wild && !needs_transplant test (pin location)
    locations: location_id ? [{ location_id }] : undefined,
    managementPlans: [{ planting_management_plan_id }],
  };

  // Make Harvest or Termination task
  if (!crop_management_plan.for_cover) {
    const due_date = crop_management_plan.harvest_date;
    const harvestTaskType = await TaskTypeModel.query(trx)
      .where({
        farm_id: null,
        task_translation_key: 'HARVEST_TASK',
      })
      .first();
    const harvestTask = await TaskModel.query(trx)
      .context(auth)
      .upsertGraph(
        getTask(due_date, harvestTaskType.task_type_id, {
          harvest_task: { harvest_everything: true },
          ...taskManagementPlansAndLocations,
        }),
        {
          relate: ['locations', 'managementPlans'],
        },
      );
    tasks.push(harvestTask);
  } else {
    const due_date = crop_management_plan.termination_date;
    const fieldWorkTaskType = await TaskTypeModel.query(trx)
      .where({
        farm_id: null,
        task_translation_key: 'FIELD_WORK_TASK',
      })
      .first();
    const fieldWorkType = await FieldWorkTypeModel.query(trx)
      .select('field_work_type_id')
      .where({ field_work_type_translation_key: 'TERMINATION' })
      .first();
    const fieldWorkTask = await TaskModel.query(trx)
      .context(auth)
      .upsertGraph(
        getTask(due_date, fieldWorkTaskType.task_type_id, {
          field_work_task: fieldWorkType,
          ...taskManagementPlansAndLocations,
        }),
        {
          relate: ['locations', 'managementPlans'],
        },
      );
    tasks.push(fieldWorkTask);
  }

  return { management_plan, tasks };
};
