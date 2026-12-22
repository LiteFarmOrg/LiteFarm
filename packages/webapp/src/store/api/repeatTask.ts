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

import { taskUrl } from '../../apiConfig';
import { getPlantingMethodReqBody } from '../../containers/Crop/AddManagementPlan/ManagementPlanName/getManagementPlanReqBody';
import { api } from './apiSlice';
import { getSubtaskName } from '../../util/task';

type Fields = Record<string, unknown>;
type Purpose = { purpose_id: number; other_purpose?: string | null };

export type RepeatSourceTask = Fields & {
  task_type_id: number;
  taskType: { farm_id?: string | null; task_translation_key: string };
  locations?: { location_id: string }[];
  managementPlans?: { planting_management_plan?: { planting_management_plan_id: number } }[];
  animals?: { id: number }[];
  animal_batches?: { id: number }[];
  field_work_task?: {
    field_work_type_id?: number | null;
    field_work_task_type?: { field_work_type_id: number }[];
  };
  soil_amendment_task_products?: (Fields & { purpose_relationships?: Purpose[] })[];
};

const taskFields: Record<string, string[]> = {
  cleaning_task: [
    'agent_used',
    'cleaning_target',
    'product_id',
    'product',
    'water_usage',
    'water_usage_unit',
    'product_quantity',
    'product_quantity_unit',
  ],
  pest_control_task: [
    'control_method',
    'pest_target',
    'other_method',
    'product_id',
    'product',
    'product_quantity',
    'product_quantity_unit',
  ],
  field_work_task: [],
  harvest_task: ['projected_quantity', 'projected_quantity_unit', 'harvest_everything'],
  irrigation_task: [
    'irrigation_type_id',
    'irrigation_type_name',
    'estimated_duration',
    'estimated_duration_unit',
    'estimated_flow_rate',
    'estimated_flow_rate_unit',
    'location_id',
    'estimated_water_usage',
    'estimated_water_usage_unit',
    'application_depth',
    'application_depth_unit',
    'measuring_type',
    'percent_of_location_irrigated',
  ],
  soil_amendment_task: [
    'method_id',
    'furrow_hole_depth',
    'furrow_hole_depth_unit',
    'other_application_method',
  ],
  soil_sample_task: [
    'samples_per_location',
    'sample_depths',
    'sample_depths_unit',
    'sampling_tool',
  ],
  animal_movement_task: [],
  transplant_task: [],
};

const soilAmendmentProductFields = [
  'product_id',
  'weight',
  'weight_unit',
  'application_rate_weight_unit',
  'volume',
  'volume_unit',
  'application_rate_volume_unit',
  'percent_of_location_amended',
  'total_area_amended',
];

const selectFields = (source: Fields, fields: string[]) =>
  Object.fromEntries(
    fields.filter((field) => field in source).map((field) => [field, source[field]]),
  );

const copyPurposes = (purposes: Purpose[] = []) =>
  purposes.map(({ purpose_id, other_purpose }) => ({ purpose_id, other_purpose }));

export const getRepeatTaskRequest = (task: RepeatSourceTask) => {
  const endpoint = task.taskType.farm_id
    ? 'custom_task'
    : getSubtaskName(task.taskType.task_translation_key);
  const details = task[endpoint] as (Fields & { purpose_relationships?: Purpose[] }) | undefined;
  const irrigationType = details?.irrigation_type as Fields | undefined;
  const irrigationTypeName = irrigationType?.irrigation_type_name ?? details?.irrigation_type_name;
  if (
    endpoint !== 'custom_task' &&
    (!Object.hasOwn(taskFields, endpoint) ||
      !details ||
      details.irrigation_prescription_external_id ||
      (details.product_id && !(details.product as Fields | undefined)?.product_id))
  ) {
    return null;
  }
  if (endpoint === 'irrigation_task' && !irrigationTypeName) {
    return null;
  }

  const body: Fields = {
    ...selectFields(task, ['notes', 'assignee_user_id', 'override_hourly_wage']),
    task_type_id: task.task_type_id,
    wage_at_moment: task.override_hourly_wage ? task.wage_at_moment : null,
  };

  if (endpoint === 'transplant_task') {
    const sourceId = details?.prev_planting_management_plan_id;
    const destination = details?.planting_management_plan as Fields | undefined;
    if (
      !sourceId ||
      !destination?.location_id ||
      !destination.management_plan_id ||
      typeof destination.planting_method !== 'string'
    ) {
      return null;
    }

    const methodKey = destination.planting_method.toLowerCase();
    const method = destination[methodKey];
    if (!method || typeof method !== 'object') {
      return null;
    }

    const methodFields: Fields = { ...method };
    delete methodFields.planting_management_plan_id;
    body.transplant_task = {
      prev_planting_management_plan_id: sourceId,
      planting_management_plan: getPlantingMethodReqBody(
        { ...destination, [methodKey]: methodFields },
        { management_plan_id: destination.management_plan_id },
      ),
    };
    return { endpoint, body };
  }

  body.locations = task.locations?.map(({ location_id }) => ({ location_id }));

  if (endpoint !== 'animal_movement_task' && endpoint !== 'soil_sample_task') {
    body.managementPlans = task.managementPlans?.flatMap(({ planting_management_plan }) =>
      planting_management_plan
        ? [{ planting_management_plan_id: planting_management_plan.planting_management_plan_id }]
        : [],
    );
  }

  if (endpoint === 'animal_movement_task' || endpoint === 'custom_task') {
    body.related_animal_ids = task.animals?.map(({ id }) => id);
    body.related_batch_ids = task.animal_batches?.map(({ id }) => id);
  }

  if (details && endpoint !== 'custom_task') {
    body[endpoint] = selectFields(details, taskFields[endpoint]);
  }

  if (endpoint === 'field_work_task') {
    const fieldWork = task.field_work_task;
    body[endpoint] = {
      field_work_type_id:
        fieldWork?.field_work_type_id ?? fieldWork?.field_work_task_type?.[0]?.field_work_type_id,
    };
  }

  if (endpoint === 'irrigation_task') {
    body[endpoint] = {
      ...(body[endpoint] as Fields),
      irrigation_type_name: irrigationTypeName,
      irrigation_type_id: irrigationType?.irrigation_type_id ?? details?.irrigation_type_id,
    };
  }

  if (endpoint === 'animal_movement_task') {
    const purposes = details?.purpose_relationships ?? [];
    body[endpoint] = {
      purpose_ids: purposes.map(({ purpose_id }) => purpose_id),
      other_purpose: purposes.find(({ other_purpose }) => other_purpose)?.other_purpose,
    };
  }

  if (endpoint === 'soil_amendment_task') {
    body.soil_amendment_task_products =
      task.soil_amendment_task_products?.map((product) => ({
        ...selectFields(product, soilAmendmentProductFields),
        purpose_relationships: copyPurposes(product.purpose_relationships),
      })) ?? [];
  }

  return { endpoint, body };
};

type TaskSeries = {
  series_id: string;
  source_task_id: number;
  rule: Fields;
  stopped: boolean;
  tasks: {
    task_id: number;
    due_date: string;
    assignee_user_id: string | null;
    complete_date: string | null;
    abandon_date: string | null;
  }[];
};

const repeatTaskApi = api.injectEndpoints({
  endpoints: (build) => ({
    getTaskSeries: build.query<TaskSeries[], { taskId: number; farmId: string }>({
      query: ({ taskId }) => `${taskUrl}/series/${taskId}`,
    }),
    updateTaskSeries: build.mutation<void, { taskId: number; seriesId: string; body: Fields }>({
      query: ({ taskId, seriesId, body }) => ({
        url: `${taskUrl}/series/${taskId}/${seriesId}`,
        method: 'PATCH',
        body,
      }),
    }),
    createRepeatTask: build.mutation<unknown, { endpoint: string; body: Fields }>({
      query: ({ endpoint, body }) => ({
        url: `${taskUrl}/${endpoint}`,
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const { useCreateRepeatTaskMutation, useGetTaskSeriesQuery, useUpdateTaskSeriesMutation } =
  repeatTaskApi;
