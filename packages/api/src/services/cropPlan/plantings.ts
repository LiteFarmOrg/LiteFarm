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

import type { Knex } from 'knex';
import type { Transaction } from 'objection';
import knex from '../../util/knex.js';
import CropVarietyModel from '../../models/cropVarietyModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import FarmModel from '../../models/farmModel.js';
import FieldWorkTypeModel from '../../models/fieldWorkTypeModel.js';
import ManagementPlanModel from '../../models/managementPlanModel.js';
import TaskModel from '../../models/taskModel.js';
import TaskTypeModel from '../../models/taskTypeModel.js';
import { createFarmCrop } from './farmCrop.js';
import {
  formatFarmCrop,
  mapManagementPlansToPlantings,
  type CropVarietyRow,
  type FarmCropRow,
  type ManagementPlanRow,
} from './readMapping.js';
import { getPlantingStatus } from './status.js';
import type { CropLifecycleType } from '../../models/types.js';
import type { FarmCrop, Planting, PlantingStatus } from './types.js';

export class CropPlanError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const STARTING_FROM = ['DIRECT_SEED', 'SEED_TRANSPLANT', 'SEEDLING'] as const;
export type StartingFrom = (typeof STARTING_FROM)[number];

export const getFarmToday = async (farm_id: string): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farm = await FarmModel.query().findById(farm_id).select('utc_offset');
  const offsetSeconds = farm?.utc_offset ?? 0;
  return new Date(Date.now() + offsetSeconds * 1000).toISOString().split('T')[0];
};

const getFarmCropRows = async (farm_id: string): Promise<FarmCropRow[]> =>
  /* @ts-expect-error known issue with models */
  FarmCropModel.query().where({ farm_id, deleted: false }).withGraphFetched('crop');

const getCropVarietyRows = async (farm_id: string): Promise<CropVarietyRow[]> =>
  knex('crop_variety').where({ farm_id, deleted: false });

const getPlanRows = async (
  farm_id: string,
  filter: { crop_id?: number; management_plan_ids?: number[] } = {},
): Promise<ManagementPlanRow[]> => {
  const varietyIds = knex('crop_variety')
    .select('crop_variety_id')
    .where({ farm_id, deleted: false })
    .modify((builder: { where: (column: string, value: number) => void }) => {
      if (filter.crop_id !== undefined) {
        builder.where('crop_id', filter.crop_id);
      }
    });
  /* @ts-expect-error known issue with models */
  const query = ManagementPlanModel.query()
    .withGraphFetched(
      '[crop_variety, crop_management_plan.planting_management_plans.transplant_task.task]',
    )
    .where('management_plan.deleted', false)
    .whereIn('management_plan.crop_variety_id', varietyIds);
  if (filter.management_plan_ids) {
    query.whereIn('management_plan.management_plan_id', filter.management_plan_ids);
  }
  return query;
};

export interface PlantingTask {
  task_id: number;
  type: string;
  due_date: string | null;
  completed: boolean;
  complete_date: string | null;
  abandoned: boolean;
  abandon_date: string | null;
  assignee: { user_id: string; first_name: string } | null;
  task_type: { task_type_id: number; task_translation_key: string; farm_id: string | null };
  location_id: string | null;
  shared_with: { planting_id: number; name: string; location_id: string | null }[];
  harvested: { quantity: number; unit: string } | null;
}

const getTasksByPlan = async (management_plan_ids: number[]) => {
  const pmpIds = knex('planting_management_plan')
    .select('planting_management_plan_id')
    .whereIn('management_plan_id', management_plan_ids);
  const links = await knex
    .select('link.task_id', 'pmp.management_plan_id', 'pmp.location_id')
    .from(
      knex
        .select('task_id', 'planting_management_plan_id')
        .from('plant_task')
        .whereIn('planting_management_plan_id', pmpIds)
        .union((qb) =>
          qb
            .select('task_id', 'planting_management_plan_id')
            .from('transplant_task')
            .whereIn('planting_management_plan_id', pmpIds),
        )
        .union((qb) =>
          qb
            .select('task_id', 'planting_management_plan_id')
            .from('management_tasks')
            .whereIn('planting_management_plan_id', pmpIds),
        )
        .as('link'),
    )
    .join(
      'planting_management_plan as pmp',
      'pmp.planting_management_plan_id',
      'link.planting_management_plan_id',
    );
  const tasks = await knex('task')
    .join('task_type', 'task_type.task_type_id', 'task.task_type_id')
    .leftJoin('field_work_task', 'field_work_task.task_id', 'task.task_id')
    .leftJoin(
      'field_work_type',
      'field_work_type.field_work_type_id',
      'field_work_task.field_work_type_id',
    )
    .leftJoin('users', 'users.user_id', 'task.assignee_user_id')
    .leftJoin('harvest_task', 'harvest_task.task_id', 'task.task_id')
    .whereIn(
      'task.task_id',
      links.map((link: { task_id: number }) => link.task_id),
    )
    .where('task.deleted', false)
    .select(
      'task.task_id',
      'task_type.task_translation_key',
      'field_work_type.field_work_type_translation_key',
      'task.due_date',
      'task.complete_date',
      'task.abandon_date',
      'task.assignee_user_id',
      'users.first_name',
      'task_type.task_type_id',
      'task_type.farm_id as task_type_farm_id',
      'harvest_task.actual_quantity',
      'harvest_task.actual_quantity_unit',
    )
    .orderBy('task.due_date');
  const taskLocations = await knex('location_tasks')
    .select('task_id', 'location_id')
    .whereIn(
      'task_id',
      links.map((link: { task_id: number }) => link.task_id),
    );
  const sharers: {
    task_id: number;
    management_plan_id: number;
    location_id: string | null;
    crop_variety_name: string;
  }[] = await knex('management_tasks')
    .join(
      'planting_management_plan as pmp',
      'pmp.planting_management_plan_id',
      'management_tasks.planting_management_plan_id',
    )
    .join('management_plan as mp', 'mp.management_plan_id', 'pmp.management_plan_id')
    .join('crop_variety as cv', 'cv.crop_variety_id', 'mp.crop_variety_id')
    .where('mp.deleted', false)
    .whereIn(
      'management_tasks.task_id',
      links.map((link: { task_id: number }) => link.task_id),
    )
    .select(
      'management_tasks.task_id',
      'pmp.management_plan_id',
      'pmp.location_id',
      'cv.crop_variety_name',
    );
  const byPlan = new Map<number, PlantingTask[]>();
  for (const link of links) {
    const task = tasks.find((row: { task_id: number }) => row.task_id === link.task_id);
    if (!task) {
      continue;
    }
    const list = byPlan.get(link.management_plan_id) ?? [];
    if (!list.some((existing) => existing.task_id === task.task_id)) {
      list.push({
        task_id: task.task_id,
        type:
          task.field_work_type_translation_key === 'TERMINATION'
            ? 'TERMINATION_TASK'
            : task.task_translation_key,
        due_date: task.due_date ? task.due_date.toISOString().split('T')[0] : null,
        completed: Boolean(task.complete_date),
        complete_date: task.complete_date ? task.complete_date.toISOString().split('T')[0] : null,
        abandoned: Boolean(task.abandon_date),
        abandon_date: task.abandon_date ? task.abandon_date.toISOString().split('T')[0] : null,
        assignee: task.assignee_user_id
          ? { user_id: task.assignee_user_id, first_name: task.first_name }
          : null,
        task_type: {
          task_type_id: task.task_type_id,
          task_translation_key: task.task_translation_key,
          farm_id: task.task_type_farm_id,
        },
        location_id:
          taskLocations.find((row: { task_id: number }) => row.task_id === task.task_id)
            ?.location_id ?? link.location_id,
        shared_with: sharers
          .filter(
            (row) =>
              row.task_id === task.task_id && row.management_plan_id !== link.management_plan_id,
          )
          .map((row) => ({
            planting_id: row.management_plan_id,
            name: row.crop_variety_name,
            location_id: row.location_id,
          })),
        harvested:
          task.actual_quantity != null
            ? { quantity: Number(task.actual_quantity), unit: task.actual_quantity_unit ?? 'kg' }
            : null,
      });
    }
    byPlan.set(link.management_plan_id, list);
  }
  for (const list of byPlan.values()) {
    list.sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
  }
  return byPlan;
};

export const startOf = (planting: {
  starting_from: string;
  sowing_date: string | null;
  planting_date: string | null;
}) =>
  planting.starting_from === 'SEEDLING'
    ? planting.planting_date
    : planting.starting_from === 'NOT_SURE'
      ? (planting.sowing_date ?? planting.planting_date)
      : planting.sowing_date;

const withStartDate = <T extends { starting_from: string; sowing_date?: string | null }>(
  body: T & { planting_date?: string | null },
): T =>
  body.starting_from === 'SEEDLING' ? { ...body, sowing_date: body.planting_date ?? null } : body;

const NEEDS_UPDATE_STAGES = ['HARVEST_TASK', 'TRANSPLANT_TASK', 'PLANT_TASK'] as const;
export type NeedsUpdateStage = (typeof NEEDS_UPDATE_STAGES)[number];
const NEEDS_UPDATE_AFTER_DAYS = 30;

const getNeedsUpdateStage = (
  status: PlantingStatus,
  tasks: PlantingTask[],
  today: string,
): NeedsUpdateStage | null => {
  if (status === 'HARVESTED' || status === 'ABANDONED') {
    return null;
  }
  const cutoff = addDays(today, -NEEDS_UPDATE_AFTER_DAYS);
  return (
    NEEDS_UPDATE_STAGES.find((stage) =>
      tasks.some(
        (task) =>
          task.type === stage &&
          !task.completed &&
          !task.abandoned &&
          task.due_date &&
          task.due_date <= cutoff,
      ),
    ) ?? null
  );
};

export type PlantingWithTasks = Planting & {
  transplant_date: string | null;
  tasks: PlantingTask[];
  needs_update: NeedsUpdateStage | null;
};

const withTasks = async (
  rows: ManagementPlanRow[],
  plantings: Planting[],
  today: string,
): Promise<PlantingWithTasks[]> => {
  const tasksByPlan = await getTasksByPlan(plantings.map((planting) => planting.id));
  return plantings.map((planting) => {
    const row = rows.find(
      (plan) => plan.management_plan_id === planting.id,
    ) as ManagementPlanRow & {
      crop_management_plan: { transplant_date: Date | null };
    };
    const tasks = tasksByPlan.get(planting.id) ?? [];
    return {
      ...planting,
      transplant_date: row.crop_management_plan.transplant_date
        ? row.crop_management_plan.transplant_date.toISOString().split('T')[0]
        : null,
      tasks,
      needs_update: getNeedsUpdateStage(planting.status, tasks, today),
    };
  });
};

export const getPlantings = async (
  farm_id: string,
  filter: { farm_crop_id?: number; ids?: number[] },
): Promise<PlantingWithTasks[]> => {
  const farmCrops = await getFarmCropRows(farm_id);
  let crop_id: number | undefined;
  if (filter.farm_crop_id !== undefined) {
    const farmCrop = farmCrops.find((row) => row.id === filter.farm_crop_id);
    if (!farmCrop) {
      throw new CropPlanError(404, 'Farm crop not found');
    }
    crop_id = farmCrop.crop_id;
  }
  const rows = await getPlanRows(farm_id, { crop_id, management_plan_ids: filter.ids });
  const today = await getFarmToday(farm_id);
  const plantings = mapManagementPlansToPlantings(rows, farmCrops, today);
  return withTasks(rows, plantings, today);
};

const countStatuses = (statuses: PlantingStatus[], needsUpdate: number) => ({
  active: statuses.filter((status) => status === 'ACTIVE').length,
  planned: statuses.filter((status) => status === 'PLANNED').length,
  past: statuses.filter((status) => status === 'HARVESTED' || status === 'ABANDONED').length,
  needs_update: needsUpdate,
});

export interface CropDetails {
  custom: boolean;
  crop_genus: string | null;
  crop_specie: string | null;
  crop_group: string | null;
}

const getCropDetails = (farmCrop: FarmCropRow, farm_id: string): CropDetails => {
  const crop = farmCrop.crop as FarmCropRow['crop'] & {
    farm_id: string | null;
    crop_genus: string | null;
    crop_specie: string | null;
    crop_group: string | null;
  };
  return {
    custom: crop.farm_id === farm_id,
    crop_genus: crop.crop_genus,
    crop_specie: crop.crop_specie,
    crop_group: crop.crop_group,
  };
};

export type FarmCropWithCounts = FarmCrop &
  CropDetails & {
    counts: { active: number; planned: number; past: number; needs_update: number };
  };

export const getFarmCrops = async (
  farm_id: string,
  ids?: number[],
): Promise<FarmCropWithCounts[]> => {
  const farmCrops = (await getFarmCropRows(farm_id)).filter((row) => !ids || ids.includes(row.id));
  const varieties = await getCropVarietyRows(farm_id);
  const plans = await getPlanRows(farm_id);
  const today = await getFarmToday(farm_id);
  const tasksByPlan = await getTasksByPlan(plans.map((plan) => plan.management_plan_id));
  return farmCrops.map((farmCrop) => {
    const statuses = plans
      .filter((plan) => plan.crop_variety.crop_id === farmCrop.crop_id)
      .map((plan) => {
        const status = getPlantingStatus(plan, today);
        return {
          status,
          stage: getNeedsUpdateStage(status, tasksByPlan.get(plan.management_plan_id) ?? [], today),
        };
      });
    const formatted = formatFarmCrop(
      farmCrop,
      varieties.filter((variety) => variety.crop_id === farmCrop.crop_id),
    );
    return {
      ...formatted,
      varieties: formatted.varieties.map((variety) => ({
        ...variety,
        photo_url:
          (
            varieties.find((row) => row.crop_variety_id === variety.id) as
              | { crop_variety_photo_url?: string | null }
              | undefined
          )?.crop_variety_photo_url ?? null,
      })),
      ...getCropDetails(farmCrop, farm_id),
      counts: countStatuses(
        statuses.map(({ status }) => status),
        statuses.filter(({ stage }) => stage).length,
      ),
    };
  });
};

export interface NewCropBody {
  crop_common_name: string;
  crop_photo_url?: string | null;
  crop_genus?: string | null;
  crop_specie?: string | null;
  crop_group?: string | null;
}

export interface FarmCropBody {
  crop_id?: number;
  new_crop?: NewCropBody;
  lifecycle?: CropLifecycleType | null;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
}

export const addFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  body: FarmCropBody,
): Promise<number> => {
  const { crop_id: catalogueCropId, new_crop, ...values } = body;
  let crop_id = catalogueCropId;
  if (new_crop) {
    const duplicate = await trx('farm_crop')
      .join('crop', 'crop.crop_id', 'farm_crop.crop_id')
      .where({ 'farm_crop.farm_id': farm_id, 'farm_crop.deleted': false })
      .whereRaw('upper(trim(crop.crop_common_name)) = upper(trim(?))', [new_crop.crop_common_name])
      .first();
    if (duplicate) {
      throw new CropPlanError(409, 'This farm already has a crop with this name');
    }
    const [crop] = await trx('crop')
      .insert({
        ...new_crop,
        farm_id,
        user_added: true,
        crop_translation_key: new_crop.crop_common_name,
        created_by_user_id: user_id,
        updated_by_user_id: user_id,
      })
      .returning('crop_id');
    crop_id = crop.crop_id;
  }
  if (!crop_id) {
    throw new CropPlanError(400, 'crop_id or new_crop is required');
  }
  const catalogueCrop = await trx('crop').where({ crop_id, deleted: false }).first();
  if (!catalogueCrop || (catalogueCrop.farm_id && !new_crop)) {
    throw new CropPlanError(404, 'Crop not found');
  }
  /* @ts-expect-error known issue with models */
  const existing = await FarmCropModel.query(trx).findOne({ farm_id, crop_id, deleted: false });
  if (existing) {
    throw new CropPlanError(409, 'This farm already grows this crop');
  }
  const farmCrop = await createFarmCrop(trx, user_id, {
    farm_id,
    crop_id,
    lifecycle: values.lifecycle ?? catalogueCrop.lifecycle ?? null,
    can_be_cover_crop: values.can_be_cover_crop ?? catalogueCrop.can_be_cover_crop ?? false,
    days_to_harvest:
      values.days_to_harvest !== undefined
        ? values.days_to_harvest
        : (catalogueCrop.harvest_days ?? null),
    hs_code_id: catalogueCrop.hs_code_id ?? null,
  });
  return farmCrop.id;
};

export const addVariety = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  farm_crop_id: number,
  body: { name: string; days_to_harvest?: number | null; photo_url?: string | null },
): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farmCrop = await FarmCropModel.query(trx)
    .findOne({
      id: farm_crop_id,
      farm_id,
      deleted: false,
    })
    .withGraphFetched('crop');
  if (!farmCrop) {
    throw new CropPlanError(404, 'Farm crop not found');
  }
  /* @ts-expect-error known issue with models */
  const variety = await CropVarietyModel.query(trx)
    .context({ user_id })
    .insert({
      farm_id,
      crop_id: farmCrop.crop_id,
      crop_variety_name: body.name,
      crop_variety_photo_url: body.photo_url ?? farmCrop.crop.crop_photo_url,
      harvest_days: body.days_to_harvest ?? null,
      ...(farmCrop.lifecycle && { lifecycle: farmCrop.lifecycle }),
      can_be_cover_crop: farmCrop.can_be_cover_crop,
      needs_transplant: farmCrop.crop.needs_transplant,
      transplant_days: farmCrop.crop.transplant_days,
    });
  return variety.crop_variety_id;
};

export interface LocationInput {
  location_id: string;
  share_percent?: number | null;
}

export interface PlantingBody {
  farm_crop_id: number;
  variety_ids: (string | null)[];
  name?: string | null;
  notes?: string | null;
  starting_from: StartingFrom;
  cover_crop?: boolean;
  sowing_date: string;
  planting_date?: string | null;
  sowing_date_precision?: 'DAY' | 'MONTH';
  transplant_date?: string | null;
  harvest_date?: string | null;
  termination_date?: string | null;
  nursery?: LocationInput | null;
  final: LocationInput;
  final_overrides?: ({ variety_id: string | null } & LocationInput)[];
  seed_supplier?: string | null;
  organic?: boolean | null;
  treated?: 'YES' | 'NO' | 'NOT_SURE' | null;
  genetically_engineered?: boolean | null;
  searched?: boolean | null;
  assignee_user_id?: string | null;
}

const addDays = (date: string, days: number): string => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().split('T')[0];
};

const splitShares = (
  locationIds: string[],
  explicit: (number | null | undefined)[],
): { share_percent: number }[] =>
  locationIds.map((location_id, index) => {
    if (explicit[index] != null) {
      return { share_percent: explicit[index] as number };
    }
    const sharing = locationIds.filter(
      (other, otherIndex) => other === location_id && explicit[otherIndex] == null,
    ).length;
    return { share_percent: Math.floor((100 / sharing) * 100) / 100 };
  });

const getTaskType = async (trx: Transaction, task_translation_key: string) =>
  /* @ts-expect-error known issue with models */
  TaskTypeModel.query(trx).where({ farm_id: null, task_translation_key }).first();

export const createPlantings = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  body: PlantingBody,
): Promise<number[]> => {
  /* @ts-expect-error known issue with models */
  const farmCrop = await FarmCropModel.query(trx)
    .findOne({
      id: body.farm_crop_id,
      farm_id,
      deleted: false,
    })
    .withGraphFetched('crop');
  if (!farmCrop) {
    throw new CropPlanError(404, 'Farm crop not found');
  }
  if (!STARTING_FROM.includes(body.starting_from)) {
    throw new CropPlanError(400, `starting_from must be one of ${STARTING_FROM.join(', ')}`);
  }
  body = withStartDate(body);
  if (!body.sowing_date || !body.final?.location_id) {
    throw new CropPlanError(
      400,
      `${body.starting_from === 'SEEDLING' ? 'planting_date' : 'sowing_date'} and final.location_id are required`,
    );
  }
  if (!body.variety_ids?.length) {
    throw new CropPlanError(400, 'variety_ids needs at least one entry (null = no variety)');
  }
  const cover = Boolean(body.cover_crop);
  if (cover && !farmCrop.can_be_cover_crop) {
    throw new CropPlanError(400, 'This crop is not set as one that can be grown as a cover crop');
  }
  const needs_transplant = body.starting_from === 'SEED_TRANSPLANT';
  if (needs_transplant && !body.transplant_date) {
    throw new CropPlanError(400, 'transplant_date is required for SEED_TRANSPLANT');
  }

  const cropVarieties = await trx('crop_variety').where({
    farm_id,
    crop_id: farmCrop.crop_id,
    deleted: false,
  });
  const hiddenRow = cropVarieties.find((row: CropVarietyRow) => row.represents_crop);
  const resolvedVarieties: CropVarietyRow[] = body.variety_ids.map((variety_id) => {
    const row =
      variety_id === null
        ? hiddenRow
        : cropVarieties.find(
            (variety: CropVarietyRow) =>
              variety.crop_variety_id === variety_id && !variety.represents_crop,
          );
    if (!row) {
      throw new CropPlanError(400, `Unknown variety ${variety_id}`);
    }
    return row;
  });

  const finals = body.variety_ids.map((variety_id) => {
    const override = body.final_overrides?.find((entry) => entry.variety_id === variety_id);
    return override ?? body.final;
  });
  const finalShares = splitShares(
    finals.map((final) => final.location_id),
    finals.map((final) => final.share_percent),
  );

  const plantTaskType = await getTaskType(trx, 'PLANT_TASK');
  const transplantTaskType = await getTaskType(trx, 'TRANSPLANT_TASK');
  const harvestTaskType = await getTaskType(trx, 'HARVEST_TASK');
  const fieldWorkTaskType = await getTaskType(trx, 'FIELD_WORK_TASK');
  /* @ts-expect-error known issue with models */
  const terminationType = await FieldWorkTypeModel.query(trx)
    .select('field_work_type_id')
    .where({ field_work_type_translation_key: 'TERMINATION' })
    .first();

  const is_seed = body.starting_from !== 'SEEDLING';
  const perennial = (farmCrop.lifecycle ?? farmCrop.crop.lifecycle) === 'PERENNIAL';
  const today = await getFarmToday(farm_id);
  const ids: number[] = [];
  for (const [index, cropVariety] of resolvedVarieties.entries()) {
    const daysToHarvest = cropVariety.represents_crop
      ? farmCrop.days_to_harvest
      : (cropVariety.harvest_days ?? farmCrop.days_to_harvest);
    const fromDays =
      daysToHarvest != null
        ? needs_transplant
          ? addDays(body.transplant_date!, daysToHarvest)
          : addDays(body.sowing_date, daysToHarvest)
        : null;
    const endDate = cover
      ? (body.termination_date ?? null)
      : (body.harvest_date ?? (perennial && fromDays && fromDays < today ? null : fromDays));
    if (!endDate) {
      throw new CropPlanError(
        400,
        cover
          ? 'termination_date is required for a cover crop'
          : perennial
            ? 'harvest_date (the next harvest) is required when the planting date and days to first harvest give no date from today on'
            : 'harvest_date is required when the crop and variety have no days to harvest',
      );
    }
    const finalRow = {
      is_final_planting_management_plan: true,
      planting_task_type: needs_transplant ? 'TRANSPLANT_TASK' : 'PLANT_TASK',
      location_id: finals[index].location_id,
      ...finalShares[index],
    };
    const nurseryRow = needs_transplant
      ? {
          is_final_planting_management_plan: false,
          planting_task_type: 'PLANT_TASK',
          location_id: body.nursery?.location_id ?? null,
        }
      : null;

    /* @ts-expect-error known issue with models */
    const plan = await ManagementPlanModel.query(trx)
      .context({ user_id })
      .upsertGraph(
        {
          crop_variety_id: cropVariety.crop_variety_id,
          name: body.name || null,
          notes: body.notes ?? null,
          sowing_date_precision: body.sowing_date_precision ?? 'DAY',
          seed_supplier: body.seed_supplier ?? null,
          organic: body.organic ?? null,
          treated: body.treated ?? null,
          genetically_engineered: body.genetically_engineered ?? null,
          searched: body.searched ?? null,
          crop_management_plan: {
            already_in_ground: false,
            is_seed,
            needs_transplant,
            for_cover: cover,
            seed_date: is_seed ? body.sowing_date : undefined,
            plant_date: is_seed ? undefined : body.sowing_date,
            transplant_date: needs_transplant ? body.transplant_date : undefined,
            harvest_date: cover ? undefined : endDate,
            termination_date: cover ? endDate : undefined,
            planting_management_plans: nurseryRow ? [finalRow, nurseryRow] : [finalRow],
          },
        },
        { noUpdate: true, noDelete: true, noInsert: ['location', 'crop_variety'] },
      );
    const rows = plan.crop_management_plan.planting_management_plans;
    const finalPmp = rows.find(
      (row: { is_final_planting_management_plan: boolean }) =>
        row.is_final_planting_management_plan,
    );
    const nurseryPmp = rows.find(
      (row: { is_final_planting_management_plan: boolean }) =>
        !row.is_final_planting_management_plan,
    );
    const getTask = (due_date: string, task_type_id: number, extra: object) => ({
      due_date,
      task_type_id,
      owner_user_id: user_id,
      assignee_user_id: body.assignee_user_id ?? null,
      ...extra,
    });
    /* @ts-expect-error known issue with models */
    await TaskModel.query(trx)
      .context({ user_id })
      .upsertGraph(
        getTask(body.sowing_date, plantTaskType.task_type_id, {
          plant_task: {
            planting_management_plan_id: (nurseryPmp ?? finalPmp).planting_management_plan_id,
          },
        }),
      );
    if (needs_transplant) {
      /* @ts-expect-error known issue with models */
      await TaskModel.query(trx)
        .context({ user_id })
        .upsertGraph(
          getTask(body.transplant_date!, transplantTaskType.task_type_id, {
            transplant_task: {
              planting_management_plan_id: finalPmp.planting_management_plan_id,
              prev_planting_management_plan_id: nurseryPmp.planting_management_plan_id,
            },
          }),
        );
    }
    const links = {
      locations: [{ location_id: finalPmp.location_id }],
      managementPlans: [{ planting_management_plan_id: finalPmp.planting_management_plan_id }],
    };
    /* @ts-expect-error known issue with models */
    await TaskModel.query(trx)
      .context({ user_id })
      .upsertGraph(
        cover
          ? getTask(endDate, fieldWorkTaskType.task_type_id, {
              field_work_task: terminationType,
              ...links,
            })
          : getTask(endDate, harvestTaskType.task_type_id, {
              harvest_task: { harvest_everything: true },
              ...links,
            }),
        { relate: ['locations', 'managementPlans'] },
      );
    ids.push(plan.management_plan_id);
  }
  return ids;
};

export interface LogBody {
  farm_crop_id: number;
  variety_ids: (string | null)[];
  starting_from: StartingFrom | 'NOT_SURE';
  sowing_date: string | null;
  planting_date?: string | null;
  sowing_date_precision?: 'DAY' | 'MONTH';
  approximate_age?: string | null;
  location_id: string;
  harvested_on?: string | null;
  amount?: number | null;
  next_harvest_date?: string | null;
  other_location_ids?: string[];
}

export const logPlantings = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  body: LogBody,
): Promise<number[]> => {
  /* @ts-expect-error known issue with models */
  const farmCrop = await FarmCropModel.query(trx)
    .findOne({ id: body.farm_crop_id, farm_id, deleted: false })
    .withGraphFetched('crop');
  if (!farmCrop) {
    throw new CropPlanError(404, 'Farm crop not found');
  }
  if (![...STARTING_FROM, 'NOT_SURE'].includes(body.starting_from)) {
    throw new CropPlanError(
      400,
      `starting_from must be one of ${[...STARTING_FROM, 'NOT_SURE'].join(', ')}`,
    );
  }
  if (!body.location_id) {
    throw new CropPlanError(400, 'location_id is required');
  }
  const locationIds = [body.location_id, ...(body.other_location_ids ?? [])];
  if (new Set(locationIds).size !== locationIds.length || locationIds.some((id) => !id)) {
    throw new CropPlanError(400, 'Each location is listed once');
  }
  if (!body.variety_ids?.length) {
    throw new CropPlanError(400, 'variety_ids needs at least one entry (null = no variety)');
  }
  const perennial = (farmCrop.lifecycle ?? farmCrop.crop.lifecycle) === 'PERENNIAL';
  body = withStartDate(body);
  if (body.other_location_ids?.length && !perennial) {
    throw new CropPlanError(400, 'other_location_ids is for a perennial');
  }
  if (!body.sowing_date && !perennial) {
    throw new CropPlanError(400, 'An annual needs a sowing date, to the day or the month');
  }
  const today = await getFarmToday(farm_id);
  if (body.sowing_date && body.sowing_date > today) {
    throw new CropPlanError(400, 'sowing_date is in the future: plan it instead');
  }
  const harvestedOn = perennial ? null : body.harvested_on || null;
  if (perennial && body.next_harvest_date && body.next_harvest_date < today) {
    throw new CropPlanError(400, "next_harvest_date can't be in the past");
  }
  if (harvestedOn && harvestedOn > today) {
    throw new CropPlanError(400, "harvested_on can't be in the future");
  }
  if (harvestedOn && body.sowing_date && harvestedOn < body.sowing_date) {
    throw new CropPlanError(400, 'harvested_on comes before sowing_date');
  }
  if (body.amount != null && body.variety_ids.length > 1) {
    throw new CropPlanError(400, 'amount is for a single planting');
  }

  const cropVarieties = await trx('crop_variety').where({
    farm_id,
    crop_id: farmCrop.crop_id,
    deleted: false,
  });
  const resolvedVarieties: CropVarietyRow[] = body.variety_ids.map((variety_id) => {
    const row = cropVarieties.find((variety: CropVarietyRow) =>
      variety_id === null
        ? variety.represents_crop
        : variety.crop_variety_id === variety_id && !variety.represents_crop,
    );
    if (!row) {
      throw new CropPlanError(400, `Unknown variety ${variety_id}`);
    }
    return row;
  });
  const shares = splitShares(
    body.variety_ids.map(() => body.location_id),
    body.variety_ids.map(() => null),
  );

  const harvestTaskType = await getTaskType(trx, 'HARVEST_TASK');
  const is_seed = body.starting_from === 'NOT_SURE' ? null : body.starting_from !== 'SEEDLING';

  const ids: number[] = [];
  for (const location_id of locationIds) {
    for (const [index, cropVariety] of resolvedVarieties.entries()) {
      const daysToHarvest = cropVariety.represents_crop
        ? farmCrop.days_to_harvest
        : (cropVariety.harvest_days ?? farmCrop.days_to_harvest);
      const fromDays =
        body.sowing_date && daysToHarvest != null ? addDays(body.sowing_date, daysToHarvest) : null;
      const harvestDate = perennial
        ? (body.next_harvest_date ?? (fromDays && fromDays >= today ? fromDays : null))
        : (harvestedOn ?? fromDays);
      if (perennial && !harvestDate) {
        throw new CropPlanError(
          400,
          'next_harvest_date is required when the planting date and days to first harvest give no date from today on',
        );
      }

      /* @ts-expect-error known issue with models */
      const plan = await ManagementPlanModel.query(trx)
        .context({ user_id })
        .upsertGraph(
          {
            crop_variety_id: cropVariety.crop_variety_id,
            name: null,
            start_date: body.sowing_date,
            complete_date: harvestedOn,
            sowing_date_precision: body.sowing_date ? (body.sowing_date_precision ?? 'DAY') : 'DAY',
            approximate_age: perennial ? body.approximate_age || null : null,
            crop_management_plan: {
              already_in_ground: true,
              is_seed,
              needs_transplant: body.starting_from === 'SEED_TRANSPLANT',
              for_cover: false,
              seed_date: is_seed !== false ? (body.sowing_date ?? undefined) : undefined,
              plant_date: is_seed === false ? (body.sowing_date ?? undefined) : undefined,
              harvest_date: harvestDate ?? undefined,
              planting_management_plans: [
                {
                  is_final_planting_management_plan: true,
                  planting_task_type: 'PLANT_TASK',
                  location_id,
                  ...shares[index],
                },
              ],
            },
          },
          { noUpdate: true, noDelete: true, noInsert: ['location', 'crop_variety'] },
        );
      const finalPmp = plan.crop_management_plan.planting_management_plans[0];
      if (harvestDate) {
        /* @ts-expect-error known issue with models */
        await TaskModel.query(trx)
          .context({ user_id })
          .upsertGraph(
            {
              due_date: harvestDate,
              task_type_id: harvestTaskType.task_type_id,
              owner_user_id: user_id,
              ...(harvestedOn
                ? {
                    complete_date: harvestedOn,
                    assignee_user_id: user_id,
                    harvest_task: body.amount
                      ? { actual_quantity: body.amount, actual_quantity_unit: 'kg' }
                      : { harvest_everything: false },
                  }
                : { assignee_user_id: null, harvest_task: { harvest_everything: true } }),
              locations: [{ location_id }],
              managementPlans: [
                { planting_management_plan_id: finalPmp.planting_management_plan_id },
              ],
            },
            { relate: ['locations', 'managementPlans'] },
          );
      }
      ids.push(plan.management_plan_id);
    }
  }
  return ids;
};

const perennialPlanIds = () =>
  knex('management_plan as mp')
    .join('crop_variety as cv', 'cv.crop_variety_id', 'mp.crop_variety_id')
    .join('crop', 'crop.crop_id', 'cv.crop_id')
    .leftJoin('farm_crop as fc', function () {
      this.on('fc.farm_id', 'cv.farm_id')
        .andOn('fc.crop_id', 'cv.crop_id')
        .andOnVal('fc.deleted', false);
    })
    .whereRaw("coalesce(fc.lifecycle, crop.lifecycle) = 'PERENNIAL'")
    .select('mp.management_plan_id');

export const firstPerennialHarvestTaskId = async (
  planting: PlantingWithTasks,
): Promise<number | null> => {
  const harvests = planting.tasks.filter((task) => task.type === 'HARVEST_TASK');
  if (harvests.some((task) => task.completed)) {
    return null;
  }
  const firstOpen = harvests
    .filter((task) => !task.abandoned)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''))[0];
  if (!firstOpen) {
    return null;
  }
  const perennial = await knex
    .from(perennialPlanIds().as('perennial'))
    .where('management_plan_id', planting.id)
    .first();
  return perennial ? firstOpen.task_id : null;
};

export const endPlantingsForTask = async (
  trx: Transaction,
  user_id: string,
  task_id: number,
  complete_date: string,
  onlyCoverCrops: boolean,
) => {
  const planIds = knex('management_tasks')
    .join(
      'planting_management_plan',
      'planting_management_plan.planting_management_plan_id',
      'management_tasks.planting_management_plan_id',
    )
    .where('management_tasks.task_id', task_id)
    .select('planting_management_plan.management_plan_id');
  const query = trx('management_plan')
    .whereIn('management_plan_id', planIds)
    .whereNull('complete_date')
    .whereNull('abandon_date');
  if (onlyCoverCrops) {
    query.whereIn(
      'management_plan_id',
      knex('crop_management_plan').select('management_plan_id').where('for_cover', true),
    );
  } else {
    query.whereNotIn('management_plan_id', perennialPlanIds());
  }
  const ended: { management_plan_id: number }[] = await query
    .update({
      complete_date,
      updated_by_user_id: user_id,
      updated_at: new Date().toISOString(),
    })
    .returning('management_plan_id');
  if (!onlyCoverCrops) {
    await closeOpenTasks(
      trx,
      user_id,
      ended.map((row) => row.management_plan_id),
      complete_date,
    );
  }
  return ended.length;
};

const closeOpenTasks = async (
  trx: Transaction,
  user_id: string,
  management_plan_ids: number[],
  date: string,
) => {
  for (const management_plan_id of management_plan_ids) {
    const pmpIds = trx('planting_management_plan')
      .select('planting_management_plan_id')
      .where({ management_plan_id });
    const openTask = (builder: Knex.QueryBuilder) =>
      builder
        .join('task', 'task.task_id', 'link.task_id')
        .whereNull('task.complete_date')
        .whereNull('task.abandon_date')
        .where('task.deleted', false);
    const managementTasks: { task_id: number; count: string }[] = await trx(
      'management_tasks as link',
    )
      .modify(openTask)
      .whereIn(
        'link.task_id',
        trx('management_tasks').select('task_id').whereIn('planting_management_plan_id', pmpIds),
      )
      .groupBy('link.task_id')
      .select('link.task_id')
      .count('link.planting_management_plan_id');
    const ownTaskIds = [
      ...managementTasks.filter((task) => Number(task.count) === 1),
      ...(await trx('plant_task as link')
        .modify(openTask)
        .whereIn('link.planting_management_plan_id', pmpIds)
        .select('link.task_id')),
      ...(await trx('transplant_task as link')
        .modify(openTask)
        .whereIn('link.planting_management_plan_id', pmpIds)
        .select('link.task_id')),
    ].map((task) => task.task_id);
    if (ownTaskIds.length) {
      await trx('task').whereIn('task_id', ownTaskIds).update({
        abandon_date: date,
        abandonment_reason: 'OTHER',
        other_abandonment_reason: 'Last harvest of the season',
        updated_by_user_id: user_id,
        updated_at: new Date().toISOString(),
      });
    }
    const sharedTaskIds = managementTasks
      .filter((task) => Number(task.count) > 1)
      .map((task) => task.task_id);
    if (sharedTaskIds.length) {
      await trx('management_tasks')
        .whereIn('task_id', sharedTaskIds)
        .whereIn('planting_management_plan_id', pmpIds)
        .delete();
    }
  }
};

export const assignToCompleterIfUnassigned = async (task_id: number | string, user_id: string) =>
  knex('task')
    .where({ task_id })
    .whereNull('assignee_user_id')
    .update({ assignee_user_id: user_id, updated_by_user_id: user_id });

export const followConfirmedDate = async (
  trx: Transaction,
  user_id: string,
  task_id: number,
  typeOfTask: 'plant_task' | 'transplant_task',
  complete_date: string,
) => {
  const link = await trx(typeOfTask).where({ task_id }).first();
  if (!link) {
    return;
  }
  const plan = await trx('planting_management_plan as pmp')
    .join('management_plan as mp', 'mp.management_plan_id', 'pmp.management_plan_id')
    .join('crop_variety as cv', 'cv.crop_variety_id', 'mp.crop_variety_id')
    .where('pmp.planting_management_plan_id', link.planting_management_plan_id)
    .select(
      'mp.management_plan_id',
      'cv.farm_id',
      'cv.crop_id',
      'cv.represents_crop',
      'cv.harvest_days',
    )
    .first();
  if (!plan) {
    return;
  }
  const [planting] = await getPlantings(plan.farm_id, { ids: [plan.management_plan_id] });
  const isPlant = typeOfTask === 'plant_task';
  const plannedTask = planting?.tasks.find(
    (task) => task.type === (isPlant ? 'PLANT_TASK' : 'TRANSPLANT_TASK'),
  );
  if (!planting || plannedTask?.task_id !== task_id) {
    return;
  }
  const day = complete_date.slice(0, 10);
  const planned = (isPlant ? startOf(planting) : planting.transplant_date)?.slice(0, 10);
  if (planned === day) {
    return;
  }
  await trx('crop_management_plan')
    .where({ management_plan_id: planting.id })
    .update(
      isPlant
        ? planting.starting_from === 'SEEDLING'
          ? { plant_date: day }
          : { seed_date: day }
        : { transplant_date: day },
    );
  const goesIntoFinal = !isPlant || planting.starting_from !== 'SEED_TRANSPLANT';
  const harvest = planting.tasks.find((task) => task.type === 'HARVEST_TASK');
  if (planting.cover_crop || !goesIntoFinal || !harvest || harvest.completed || harvest.abandoned) {
    return;
  }
  const farmCrop = await trx('farm_crop')
    .where({ farm_id: plan.farm_id, crop_id: plan.crop_id })
    .first();
  const days = plan.represents_crop
    ? farmCrop?.days_to_harvest
    : (plan.harvest_days ?? farmCrop?.days_to_harvest);
  if (days == null) {
    return;
  }
  const harvest_date = addDays(day, days);
  await trx('crop_management_plan')
    .where({ management_plan_id: planting.id })
    .update({ harvest_date });
  await trx('task')
    .where({ task_id: harvest.task_id })
    .update({ due_date: harvest_date, ...audit(user_id) });
};

export const isTerminationTask = async (task_id: number) =>
  Boolean(
    await knex('field_work_task')
      .join(
        'field_work_type',
        'field_work_type.field_work_type_id',
        'field_work_task.field_work_type_id',
      )
      .where({ 'field_work_task.task_id': task_id })
      .where('field_work_type.field_work_type_translation_key', 'TERMINATION')
      .first(),
  );

export interface OccupancyItem {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  share_percent: number;
  start: string | null;
  end: string | null;
}

export interface LocationOccupancy {
  location_id: string;
  used: number;
  free: number;
  plantings: OccupancyItem[];
}

const NEG = '0000-01-01';
const POS = '9999-12-31';

const spanOf = (planting: PlantingWithTasks, today: string): [string, string] => {
  const start =
    planting.starting_from === 'SEED_TRANSPLANT' ? planting.transplant_date : startOf(planting);
  let end = planting.cover_crop ? planting.termination_date : planting.harvest_date;
  if (planting.status === 'ACTIVE' && end && end < today) {
    end = null;
  }
  return [start?.slice(0, 10) ?? NEG, end?.slice(0, 10) ?? POS];
};

const peakOf = (items: { share: number; s: string; e: string }[], from: string, to: string) => {
  const points = new Set([from]);
  items.forEach((item) => {
    if (item.s >= from && item.s <= to) {
      points.add(item.s);
    }
  });
  let best = 0;
  points.forEach((point) => {
    const sum = items
      .filter((item) => item.s <= point && item.e >= point)
      .reduce((total, item) => total + item.share, 0);
    best = Math.max(best, sum);
  });
  return Math.round(best * 100) / 100;
};

type LocationRoleName = 'NURSERY' | 'FINAL';

interface LiveRow {
  planting: PlantingWithTasks;
  role: LocationRoleName;
  location_id: string;
  share: number;
  s: string;
  e: string;
}

const isTransplanted = (planting: PlantingWithTasks) =>
  planting.tasks.some((task) => task.type === 'TRANSPLANT_TASK' && task.completed);

const nurserySpanOf = (planting: PlantingWithTasks, today: string): [string, string] => {
  let end = planting.transplant_date;
  if (planting.status === 'ACTIVE' && end && end < today) {
    end = null;
  }
  return [planting.sowing_date?.slice(0, 10) ?? NEG, end?.slice(0, 10) ?? POS];
};

const getLiveRows = (plantings: PlantingWithTasks[], today: string): LiveRow[] =>
  plantings
    .filter((planting) => planting.status === 'PLANNED' || planting.status === 'ACTIVE')
    .filter((planting) => !planting.needs_update)
    .flatMap((planting) => {
      const rows: LiveRow[] = [];
      if (planting.final.location_id) {
        const [s, e] = spanOf(planting, today);
        rows.push({
          planting,
          role: 'FINAL',
          location_id: planting.final.location_id,
          share: Number(planting.final.share_percent ?? 0),
          s,
          e,
        });
      }
      if (
        planting.starting_from === 'SEED_TRANSPLANT' &&
        planting.nursery?.location_id &&
        !isTransplanted(planting)
      ) {
        const [s, e] = nurserySpanOf(planting, today);
        rows.push({
          planting,
          role: 'NURSERY',
          location_id: planting.nursery.location_id,
          share: Number(planting.nursery.share_percent ?? 0),
          s,
          e,
        });
      }
      return rows;
    });

const getAllPlantings = async (farm_id: string) => {
  const farmCropIds = (await getFarmCropRows(farm_id)).map((row) => row.id);
  return (
    await Promise.all(farmCropIds.map((farm_crop_id) => getPlantings(farm_id, { farm_crop_id })))
  )
    .flat()
    .filter(
      (planting, index, list) => list.findIndex((other) => other.id === planting.id) === index,
    );
};

export const getOccupancy = async (
  farm_id: string,
  from: string,
  to: string | null,
  excludeIds: number[] = [],
): Promise<LocationOccupancy[]> => {
  const today = await getFarmToday(farm_id);
  const all = await getAllPlantings(farm_id);
  const windowEnd = to ?? POS;
  const byLocation = new Map<string, LiveRow[]>();
  for (const row of getLiveRows(all, today)) {
    if (excludeIds.includes(row.planting.id) || (row.role === 'NURSERY' && row.share === 0)) {
      continue;
    }
    if (row.s > windowEnd || row.e < from) {
      continue;
    }
    const list = byLocation.get(row.location_id) ?? [];
    list.push(row);
    byLocation.set(row.location_id, list);
  }
  return [...byLocation.entries()].map(([location_id, list]) => {
    const used = peakOf(
      list.map(({ share, s, e }) => ({ share, s, e })),
      from,
      windowEnd,
    );
    return {
      location_id,
      used,
      free: Math.max(0, Math.round((100 - used) * 100) / 100),
      plantings: list.map(({ planting, share, s, e }) => ({
        id: planting.id,
        farm_crop_id: planting.farm_crop_id,
        variety_id: planting.variety_id,
        share_percent: share,
        start: s === NEG ? null : s,
        end: e === POS ? null : e,
      })),
    };
  });
};

export interface LocationRecordPlanting {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  role: LocationRoleName;
  share_percent: number;
  start: string | null;
  end: string | null;
}

export interface LocationRecordPast {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  ended: string | null;
  sowing_date: string | null;
}

export interface LocationRecordNeedsUpdate {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  stage: NeedsUpdateStage;
  role: LocationRoleName;
  sowing_date: string | null;
}

export interface LocationRecord {
  location_id: string;
  plantings: LocationRecordPlanting[];
  needs_update: LocationRecordNeedsUpdate[];
  past: LocationRecordPast[];
}

const toDay = (value: Date | string | null | undefined) =>
  value ? new Date(value).toISOString().split('T')[0] : null;

export const getLocationRecord = async (
  farm_id: string,
  location_id: string,
): Promise<LocationRecord> => {
  const today = await getFarmToday(farm_id);
  const all = await getAllPlantings(farm_id);
  const plantings = getLiveRows(all, today)
    .filter((row) => row.location_id === location_id)
    .sort((a, b) => a.s.localeCompare(b.s))
    .map(({ planting, role, share, s, e }) => ({
      id: planting.id,
      farm_crop_id: planting.farm_crop_id,
      variety_id: planting.variety_id,
      name: planting.name,
      status: planting.status,
      role,
      share_percent: share,
      start: s === NEG ? null : s,
      end: e === POS ? null : e,
    }));
  const needs_update = all
    .filter((planting) => planting.needs_update)
    .flatMap((planting) => {
      const role: LocationRoleName | null =
        planting.final.location_id === location_id
          ? 'FINAL'
          : planting.starting_from === 'SEED_TRANSPLANT' &&
              planting.nursery?.location_id === location_id &&
              !isTransplanted(planting)
            ? 'NURSERY'
            : null;
      return role
        ? [
            {
              id: planting.id,
              farm_crop_id: planting.farm_crop_id,
              variety_id: planting.variety_id,
              name: planting.name,
              status: planting.status,
              stage: planting.needs_update!,
              role,
              sowing_date: startOf(planting),
            },
          ]
        : [];
    });
  const pastPlantings = all.filter(
    (planting) =>
      (planting.status === 'HARVESTED' || planting.status === 'ABANDONED') &&
      planting.final.location_id === location_id,
  );
  const ends = pastPlantings.length
    ? await knex('management_plan')
        .whereIn(
          'management_plan_id',
          pastPlantings.map((planting) => planting.id),
        )
        .select('management_plan_id', 'complete_date', 'abandon_date')
    : [];
  const past = pastPlantings
    .map((planting) => {
      const end = ends.find(
        (row: { management_plan_id: number }) => row.management_plan_id === planting.id,
      );
      const lastHarvest = planting.tasks
        .filter(
          (task) =>
            (task.type === 'HARVEST_TASK' || task.type === 'TERMINATION_TASK') && task.completed,
        )
        .map((task) => task.complete_date!)
        .sort()
        .pop();
      return {
        id: planting.id,
        farm_crop_id: planting.farm_crop_id,
        variety_id: planting.variety_id,
        name: planting.name,
        status: planting.status,
        ended:
          planting.status === 'ABANDONED'
            ? toDay(end?.abandon_date)
            : (lastHarvest ?? toDay(end?.complete_date)),
        sowing_date: startOf(planting),
      };
    })
    .sort((a, b) => (b.ended ?? b.sowing_date ?? '').localeCompare(a.ended ?? a.sowing_date ?? ''));
  return { location_id, plantings, needs_update, past };
};

export interface ShareChange {
  id: number;
  role: LocationRoleName;
  share_percent: number;
}

export const setLocationShares = async (
  trx: Transaction,
  farm_id: string,
  location_id: string,
  changes: ShareChange[],
) => {
  const owned = await getPlantings(farm_id, { ids: changes.map((change) => change.id) });
  for (const change of changes) {
    const share = Number(change.share_percent);
    if (!Number.isFinite(share) || share < 0 || share > 100) {
      throw new CropPlanError(400, 'A share must be between 0 and 100');
    }
    if (change.role === 'FINAL' && share === 0) {
      throw new CropPlanError(400, 'A planting needs more than 0% of its location');
    }
    if (!owned.some((planting) => planting.id === change.id)) {
      throw new CropPlanError(404, 'Planting not found');
    }
    const updated = await trx('planting_management_plan')
      .where({ management_plan_id: change.id, location_id })
      .whereRaw(
        change.role === 'NURSERY'
          ? 'is_final_planting_management_plan = false'
          : 'is_final_planting_management_plan is distinct from false',
      )
      .update({ share_percent: share });
    if (!updated) {
      throw new CropPlanError(404, 'This planting is not in this location');
    }
  }
};

const getFarmCropRow = async (trx: Transaction, farm_id: string, farm_crop_id: number) => {
  const farmCrop = await trx('farm_crop')
    .where({ id: farm_crop_id, farm_id, deleted: false })
    .first();
  if (!farmCrop) {
    throw new CropPlanError(404, 'Farm crop not found');
  }
  return farmCrop;
};

const audit = (user_id: string) => ({
  updated_by_user_id: user_id,
  updated_at: new Date().toISOString(),
});

const quantityKind = (alias: string) => `
  CASE
    WHEN ${alias}.quantity_unit IN ('kg', 'mt', 'lb', 't') THEN 'weight'
    WHEN ${alias}.quantity_unit IN ('ml', 'l', 'fl-oz', 'gal') THEN 'volume'
    ELSE ${alias}.quantity_unit
  END`;

const moveLinkRows = async (
  trx: Transaction,
  table: 'crop_variety_sale' | 'farm_expense_crop_variety',
  key: 'sale_id' | 'farm_expense_id',
  sums: string[],
  from: string,
  to: string,
) => {
  const lines = await trx(table).where({ crop_variety_id: from });
  for (const line of lines) {
    const existing = await trx(table)
      .where({ [key]: line[key], crop_variety_id: to })
      .first();
    if (existing) {
      await trx(table)
        .where({ [key]: line[key], crop_variety_id: to })
        .update(
          Object.fromEntries(
            sums.map((column) => [
              column,
              Number(existing[column] ?? 0) + Number(line[column] ?? 0),
            ]),
          ),
        );
      await trx(table)
        .where({ [key]: line[key], crop_variety_id: from })
        .delete();
    } else {
      await trx(table)
        .where({ [key]: line[key], crop_variety_id: from })
        .update({ crop_variety_id: to });
    }
  }
  return lines.length;
};

export const editVariety = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  farm_crop_id: number,
  variety_id: string,
  body: { name?: string; photo_url?: string | null },
) => {
  const farmCrop = await getFarmCropRow(trx, farm_id, farm_crop_id);
  const where = { farm_id, crop_id: farmCrop.crop_id, deleted: false, represents_crop: false };
  const variety = await trx('crop_variety')
    .where({ ...where, crop_variety_id: variety_id })
    .first();
  if (!variety) {
    throw new CropPlanError(404, 'Variety not found');
  }
  const values: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) {
      throw new CropPlanError(400, 'A variety needs a name');
    }
    const duplicate = await trx('crop_variety')
      .where(where)
      .whereNot({ crop_variety_id: variety_id })
      .whereRaw('lower(crop_variety_name) = lower(?)', [name])
      .first();
    if (duplicate) {
      throw new CropPlanError(409, 'This crop already has a variety with this name');
    }
    values.crop_variety_name = name;
  }
  if (body.photo_url !== undefined) {
    values.crop_variety_photo_url =
      body.photo_url ??
      (await trx('crop').where({ crop_id: farmCrop.crop_id }).first('crop_photo_url'))
        .crop_photo_url;
  }
  await trx('crop_variety')
    .where({ crop_variety_id: variety_id })
    .update({ ...values, ...audit(user_id) });
};

export const deleteVariety = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  farm_crop_id: number,
  variety_id: string,
) => {
  const farmCrop = await getFarmCropRow(trx, farm_id, farm_crop_id);
  const variety = await trx('crop_variety')
    .where({
      crop_variety_id: variety_id,
      farm_id,
      crop_id: farmCrop.crop_id,
      deleted: false,
      represents_crop: false,
    })
    .first();
  if (!variety) {
    throw new CropPlanError(404, 'Variety not found');
  }
  const noVariety = await trx('crop_variety')
    .where({ farm_id, crop_id: farmCrop.crop_id, represents_crop: true, deleted: false })
    .first();
  if (!noVariety) {
    throw new CropPlanError(409, 'This crop has no "No variety" row');
  }
  const mixedSale = await trx('crop_variety_sale as own')
    .join('crop_variety_sale as hidden', 'hidden.sale_id', 'own.sale_id')
    .join('sale', 'sale.sale_id', 'own.sale_id')
    .where('own.crop_variety_id', variety_id)
    .where('hidden.crop_variety_id', noVariety.crop_variety_id)
    .whereRaw(`${quantityKind('own')} <> ${quantityKind('hidden')}`)
    .first('sale.customer_name', 'sale.sale_date');
  if (mixedSale) {
    throw new CropPlanError(
      409,
      `The sale to ${mixedSale.customer_name} on ${new Date(mixedSale.sale_date).toISOString().slice(0, 10)} has a line for ${variety.crop_variety_name} and one for no variety that measure different things, so they can't be added together`,
    );
  }
  const plantings = await trx('management_plan')
    .where({ crop_variety_id: variety_id })
    .update({ crop_variety_id: noVariety.crop_variety_id, ...audit(user_id) });
  const sale_lines = await moveLinkRows(
    trx,
    'crop_variety_sale',
    'sale_id',
    ['quantity', 'sale_value'],
    variety_id,
    noVariety.crop_variety_id,
  );
  const expense_allocations = await moveLinkRows(
    trx,
    'farm_expense_crop_variety',
    'farm_expense_id',
    ['allocated_value'],
    variety_id,
    noVariety.crop_variety_id,
  );
  await trx('crop_variety')
    .where({ crop_variety_id: variety_id })
    .update({ deleted: true, ...audit(user_id) });
  return { plantings, sale_lines, expense_allocations };
};

export const deleteFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  farm_crop_id: number,
) => {
  const farmCrop = await getFarmCropRow(trx, farm_id, farm_crop_id);
  const varietyIds = trx('crop_variety')
    .select('crop_variety_id')
    .where({ farm_id, crop_id: farmCrop.crop_id });
  const [{ count: plantings }] = await trx('management_plan')
    .whereIn('crop_variety_id', varietyIds)
    .where({ deleted: false })
    .count();
  const [{ count: saleLines }] = await trx('crop_variety_sale')
    .whereIn('crop_variety_id', varietyIds)
    .count();
  const [{ count: expenses }] = await trx('farm_expense_crop_variety')
    .whereIn('crop_variety_id', varietyIds)
    .count();
  if (Number(plantings) + Number(saleLines) + Number(expenses) > 0) {
    throw new CropPlanError(
      409,
      `In use: ${plantings} plantings, ${saleLines} sale lines, ${expenses} expense allocations`,
    );
  }
  await trx('crop_variety')
    .where({ farm_id, crop_id: farmCrop.crop_id, deleted: false })
    .update({ deleted: true, ...audit(user_id) });
  await trx('farm_crop')
    .where({ id: farm_crop_id })
    .update({ deleted: true, ...audit(user_id) });
};

export interface CropEdit {
  crop_common_name?: string;
  crop_photo_url?: string | null;
  crop_genus?: string | null;
  crop_specie?: string | null;
  crop_group?: string | null;
}

export interface FarmCropEdit {
  archived?: boolean;
  lifecycle?: CropLifecycleType;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  hs_code_id?: string | null;
  crop?: CropEdit;
}

export const editFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  farm_crop_id: number,
  body: FarmCropEdit,
) => {
  const farmCrop = await getFarmCropRow(trx, farm_id, farm_crop_id);
  const crop = await trx('crop').where({ crop_id: farmCrop.crop_id }).first();
  const hidden = trx('crop_variety').where({
    farm_id,
    crop_id: farmCrop.crop_id,
    represents_crop: true,
    deleted: false,
  });
  const farmCropValues: Record<string, unknown> = {};
  const hiddenValues: Record<string, unknown> = {};
  if (body.archived !== undefined) {
    farmCropValues.archived_at = body.archived ? new Date() : null;
  }
  const hasPlantings = async () => {
    const [{ count }] = await trx('management_plan')
      .whereIn(
        'crop_variety_id',
        trx('crop_variety').select('crop_variety_id').where({ farm_id, crop_id: farmCrop.crop_id }),
      )
      .where({ deleted: false })
      .count();
    return Number(count) > 0;
  };
  if (body.lifecycle !== undefined && body.lifecycle !== farmCrop.lifecycle) {
    if (body.lifecycle !== 'ANNUAL' && body.lifecycle !== 'PERENNIAL') {
      throw new CropPlanError(400, 'Lifecycle must be ANNUAL or PERENNIAL');
    }
    if (await hasPlantings()) {
      throw new CropPlanError(409, "Lifecycle can't change while the crop has plantings");
    }
    farmCropValues.lifecycle = body.lifecycle;
    hiddenValues.lifecycle = body.lifecycle;
  }
  if (body.can_be_cover_crop !== undefined) {
    farmCropValues.can_be_cover_crop = body.can_be_cover_crop;
    hiddenValues.can_be_cover_crop = body.can_be_cover_crop;
  }
  if (body.days_to_harvest !== undefined) {
    if (await hasPlantings()) {
      throw new CropPlanError(409, "A crop's days to harvest can't change while it has plantings");
    }
    if (body.days_to_harvest !== null && !(body.days_to_harvest > 0)) {
      throw new CropPlanError(400, 'Days to harvest must be more than 0');
    }
    const stored = body.days_to_harvest;
    farmCropValues.days_to_harvest = stored;
    hiddenValues.harvest_days = stored;
  }
  if (body.hs_code_id !== undefined) {
    const digits = String(body.hs_code_id ?? '')
      .trim()
      .replace(/\./g, '');
    if (digits && !(/^\d+$/.test(digits) && BigInt(digits) <= BigInt('9223372036854775807'))) {
      throw new CropPlanError(400, 'An HS code has only digits and periods');
    }
    const code = digits || null;
    farmCropValues.hs_code_id = code;
    hiddenValues.hs_code_id = code;
  }
  if (body.crop && Object.keys(body.crop).length) {
    if (crop.farm_id !== farm_id) {
      throw new CropPlanError(409, "A catalogue crop can't be changed");
    }
    const { crop_common_name, ...rest } = body.crop;
    const cropValues: Record<string, unknown> = { ...rest };
    if (rest.crop_photo_url === null) {
      cropValues.crop_photo_url = trx.raw('DEFAULT');
    }
    if (crop_common_name !== undefined) {
      const name = crop_common_name.trim();
      if (!name) {
        throw new CropPlanError(400, 'A crop needs a name');
      }
      const duplicate = await trx('farm_crop')
        .join('crop', 'crop.crop_id', 'farm_crop.crop_id')
        .where({ 'farm_crop.farm_id': farm_id, 'farm_crop.deleted': false })
        .whereNot('farm_crop.id', farm_crop_id)
        .whereRaw('upper(trim(crop.crop_common_name)) = upper(trim(?))', [name])
        .first();
      if (duplicate) {
        throw new CropPlanError(409, 'This farm already has a crop with this name');
      }
      cropValues.crop_common_name = name;
      cropValues.crop_translation_key = name;
      hiddenValues.crop_variety_name = name;
    }
    if (rest.crop_photo_url !== undefined) {
      hiddenValues.crop_variety_photo_url =
        rest.crop_photo_url === null ? trx.raw('DEFAULT') : rest.crop_photo_url;
    }
    await trx('crop')
      .where({ crop_id: crop.crop_id })
      .update({ ...cropValues, ...audit(user_id) });
  }
  if (Object.keys(farmCropValues).length) {
    await trx('farm_crop')
      .where({ id: farm_crop_id })
      .update({ ...farmCropValues, ...audit(user_id) });
  }
  if (Object.keys(hiddenValues).length) {
    await hidden.update({ ...hiddenValues, ...audit(user_id) });
  }
};

export const logHarvest = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  planting_id: number,
  body: {
    date: string;
    amount?: number | null;
    last_harvest?: boolean;
    next_harvest_date?: string | null;
  },
) => {
  const [plan] = await getPlanRows(farm_id, { management_plan_ids: [planting_id] });
  if (!plan) {
    throw new CropPlanError(404, 'Planting not found');
  }
  if (plan.complete_date || plan.abandon_date) {
    throw new CropPlanError(409, 'This planting has ended');
  }
  const finalRow = getFinalPmp(plan);
  const harvestTaskType = await getTaskType(trx, 'HARVEST_TASK');
  /* @ts-expect-error known issue with models */
  const task = await TaskModel.query(trx)
    .context({ user_id })
    .upsertGraph(
      {
        due_date: body.date,
        complete_date: body.date,
        task_type_id: harvestTaskType.task_type_id,
        owner_user_id: user_id,
        assignee_user_id: user_id,
        harvest_task: body.amount
          ? { actual_quantity: body.amount, actual_quantity_unit: 'kg' }
          : { harvest_everything: false },
        ...(finalRow.location_id && { locations: [{ location_id: finalRow.location_id }] }),
        managementPlans: [{ planting_management_plan_id: finalRow.planting_management_plan_id }],
      },
      { relate: ['locations', 'managementPlans'] },
    );
  if (body.last_harvest) {
    await endPlantingsForTask(trx, user_id, task.task_id, body.date, false);
  }
  await makeNextPerennialHarvest(trx, user_id, task.task_id, body.next_harvest_date);
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export const defaultNextHarvest = (harvestDates: string[], on: string) => {
  const earlier = harvestDates.filter((date) => date < on).sort();
  const gap = earlier.length ? daysBetween(earlier[earlier.length - 1], on) : 0;
  return addDays(on, gap > 0 ? gap : 365);
};

export const makeNextPerennialHarvest = async (
  trx: Transaction,
  user_id: string,
  task_id: number,
  next_harvest_date?: string | null,
): Promise<string | null> => {
  const done = await trx('task')
    .join('harvest_task', 'harvest_task.task_id', 'task.task_id')
    .where('task.task_id', task_id)
    .whereNotNull('task.complete_date')
    .first();
  if (!done) {
    return null;
  }
  const plans: { management_plan_id: number; farm_id: string }[] = await trx('management_tasks')
    .join(
      'planting_management_plan as pmp',
      'pmp.planting_management_plan_id',
      'management_tasks.planting_management_plan_id',
    )
    .join('management_plan as mp', 'mp.management_plan_id', 'pmp.management_plan_id')
    .join('crop_variety as cv', 'cv.crop_variety_id', 'mp.crop_variety_id')
    .where('management_tasks.task_id', task_id)
    .where('mp.deleted', false)
    .whereNull('mp.complete_date')
    .whereNull('mp.abandon_date')
    .whereIn('mp.management_plan_id', perennialPlanIds())
    .distinct('mp.management_plan_id', 'cv.farm_id');
  if (plans.length !== 1) {
    return null;
  }
  const { management_plan_id, farm_id } = plans[0];
  const harvests: {
    task_id: number;
    complete_date: Date | null;
    abandon_date: Date | null;
  }[] = await trx('task')
    .join('harvest_task', 'harvest_task.task_id', 'task.task_id')
    .join('management_tasks', 'management_tasks.task_id', 'task.task_id')
    .join(
      'planting_management_plan as pmp',
      'pmp.planting_management_plan_id',
      'management_tasks.planting_management_plan_id',
    )
    .where('pmp.management_plan_id', management_plan_id)
    .where('task.deleted', false)
    .distinct('task.task_id', 'task.complete_date', 'task.abandon_date');
  if (harvests.some((task) => !task.complete_date && !task.abandon_date)) {
    return null;
  }
  const on = toDay(done.complete_date)!;
  const due =
    next_harvest_date ||
    defaultNextHarvest(
      harvests
        .filter((task) => task.complete_date && task.task_id !== task_id)
        .map((task) => toDay(task.complete_date)!),
      on,
    );
  const [plan] = await getPlanRows(farm_id, { management_plan_ids: [management_plan_id] });
  const finalRow = getFinalPmp(plan);
  /* @ts-expect-error known issue with models */
  await TaskModel.query(trx)
    .context({ user_id })
    .upsertGraph(
      {
        due_date: due,
        task_type_id: done.task_type_id,
        owner_user_id: user_id,
        assignee_user_id: done.assignee_user_id,
        notes: done.notes,
        harvest_task: {
          projected_quantity: done.projected_quantity,
          projected_quantity_unit: done.projected_quantity_unit,
          harvest_everything: done.harvest_everything,
        },
        ...(finalRow.location_id && { locations: [{ location_id: finalRow.location_id }] }),
        managementPlans: [{ planting_management_plan_id: finalRow.planting_management_plan_id }],
      },
      { relate: ['locations', 'managementPlans'] },
    );
  return due;
};

const correctRowTasks = async (
  trx: Transaction,
  planting_management_plan_id: string,
  from: string,
  to: string,
) => {
  const links: { task_id: number }[] = await trx('management_tasks')
    .join('location_tasks', 'location_tasks.task_id', 'management_tasks.task_id')
    .select('management_tasks.task_id')
    .where({ planting_management_plan_id, 'location_tasks.location_id': from });
  for (const { task_id } of links) {
    const present = await trx('location_tasks').where({ task_id, location_id: to }).first();
    if (!present) {
      await trx('location_tasks').insert({ task_id, location_id: to });
    }
    const stillThere = await trx('management_tasks')
      .join(
        'planting_management_plan',
        'planting_management_plan.planting_management_plan_id',
        'management_tasks.planting_management_plan_id',
      )
      .where('management_tasks.task_id', task_id)
      .whereNot('management_tasks.planting_management_plan_id', planting_management_plan_id)
      .where('planting_management_plan.location_id', from)
      .first();
    if (!stillThere) {
      await trx('location_tasks').where({ task_id, location_id: from }).delete();
    }
  }
};

export const setSeedlingLocation = async (
  trx: Transaction,
  farm_id: string,
  planting_id: number,
  location_id: string | null,
) => {
  const [planting] = await getPlantings(farm_id, { ids: [planting_id] });
  if (!planting) {
    throw new CropPlanError(404, 'Planting not found');
  }
  if (planting.starting_from !== 'SEED_TRANSPLANT' || !planting.nursery) {
    throw new CropPlanError(409, 'This planting has no seedling location');
  }
  if (isTransplanted(planting)) {
    throw new CropPlanError(409, 'The seedlings have been transplanted');
  }
  if (location_id) {
    const location = await trx('location').where({ location_id, farm_id, deleted: false }).first();
    if (!location) {
      throw new CropPlanError(404, 'Location not found');
    }
  }
  const nurseryRows: { planting_management_plan_id: string; location_id: string | null }[] =
    await trx('planting_management_plan').where({
      management_plan_id: planting_id,
      is_final_planting_management_plan: false,
    });
  await trx('planting_management_plan')
    .where({ management_plan_id: planting_id, is_final_planting_management_plan: false })
    .update({ location_id });
  if (location_id) {
    for (const row of nurseryRows) {
      if (row.location_id && row.location_id !== location_id) {
        await correctRowTasks(trx, row.planting_management_plan_id, row.location_id, location_id);
      }
    }
  }
};

const ORGANIC_TABLES = ['field', 'garden', 'greenhouse'] as const;

export interface LocationDetails {
  organic_status: string | null;
  transition_date: string | null;
  has_organic_status: boolean;
  notes: string | null;
  irrigation_type_id: number | null;
  irrigation_types: { id: number; name: string; custom: boolean }[];
}

export const getLocationDetails = async (
  farm_id: string,
  location_id: string,
): Promise<LocationDetails> => {
  const location = await knex('location').where({ location_id, farm_id, deleted: false }).first();
  if (!location) {
    throw new CropPlanError(404, 'Location not found');
  }
  let organic: { organic_status: string | null; transition_date: Date | null } | undefined;
  for (const table of ORGANIC_TABLES) {
    organic = organic ?? (await knex(table).where({ location_id }).first());
  }
  const defaults = await knex('location_defaults').where({ location_id, deleted: false }).first();
  const types = await knex('irrigation_type')
    .where((builder: Knex.QueryBuilder) => builder.whereNull('farm_id').orWhere({ farm_id }))
    .where({ deleted: false })
    .orderBy('irrigation_type_name');
  return {
    organic_status: organic?.organic_status ?? null,
    transition_date: organic?.transition_date
      ? organic.transition_date.toISOString().split('T')[0]
      : null,
    has_organic_status: Boolean(organic),
    notes: location.notes ?? null,
    irrigation_type_id: defaults?.irrigation_type_id ?? null,
    irrigation_types: types.map(
      (type: {
        irrigation_type_id: number;
        irrigation_type_name: string;
        farm_id: string | null;
      }) => ({
        id: type.irrigation_type_id,
        name: type.irrigation_type_name,
        custom: type.farm_id !== null,
      }),
    ),
  };
};

export const setLocationDetails = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  location_id: string,
  body: {
    organic_status?: string;
    transition_date?: string;
    notes?: string | null;
    irrigation_type_id?: number | null;
  },
) => {
  const location = await trx('location').where({ location_id, farm_id, deleted: false }).first();
  if (!location) {
    throw new CropPlanError(404, 'Location not found');
  }
  if (body.organic_status !== undefined || body.transition_date !== undefined) {
    if (
      body.organic_status !== undefined &&
      !['Organic', 'Non-Organic', 'Transitional'].includes(body.organic_status)
    ) {
      throw new CropPlanError(400, 'Unknown organic status');
    }
    let table: (typeof ORGANIC_TABLES)[number] | undefined;
    let current: { organic_status: string | null; transition_date: Date | null } | undefined;
    for (const name of ORGANIC_TABLES) {
      const row = await trx(name).where({ location_id }).first();
      if (row && !table) {
        table = name;
        current = row;
      }
    }
    if (!table || !current) {
      throw new CropPlanError(409, 'This location has no organic status');
    }
    const status = body.organic_status ?? current.organic_status;
    const transition_date =
      body.transition_date ?? (status === 'Transitional' ? current.transition_date : undefined);
    if (status === 'Transitional' && !transition_date) {
      throw new CropPlanError(400, 'Transitioning needs a transition date');
    }
    await trx(table)
      .where({ location_id })
      .update({
        organic_status: status,
        ...(transition_date !== undefined && { transition_date }),
      });
    if (status !== current.organic_status) {
      const effective_date = new Date().toISOString().split('T')[0];
      const existing = await trx('organic_history')
        .where({ location_id, effective_date, deleted: false })
        .first();
      if (existing) {
        await trx('organic_history')
          .where({ organic_history_id: existing.organic_history_id })
          .update({ organic_status: status, ...audit(user_id) });
      } else {
        await trx('organic_history').insert({
          location_id,
          organic_status: status,
          effective_date,
          created_by_user_id: user_id,
          created_at: new Date().toISOString(),
          ...audit(user_id),
        });
      }
    }
  }
  if (body.notes !== undefined) {
    await trx('location')
      .where({ location_id })
      .update({ notes: body.notes, ...audit(user_id) });
  }
  if (body.irrigation_type_id !== undefined) {
    const existing = await trx('location_defaults').where({ location_id }).first();
    if (existing) {
      await trx('location_defaults')
        .where({ location_id })
        .update({ irrigation_type_id: body.irrigation_type_id, deleted: false, ...audit(user_id) });
    } else {
      await trx('location_defaults').insert({
        location_id,
        irrigation_type_id: body.irrigation_type_id,
        created_by_user_id: user_id,
        ...audit(user_id),
      });
    }
  }
};

export const PLAN_AHEAD_TYPES = [
  'FIELD_WORK_TASK',
  'SOIL_AMENDMENT_TASK',
  'IRRIGATION_TASK',
  'HARVEST_TASK',
] as const;
export type PlanAheadType = (typeof PLAN_AHEAD_TYPES)[number];

export interface PlanAheadOptions {
  field_work_types: { id: number; name: string }[];
  irrigation_types: { id: number; name: string; measuring_type: string; custom: boolean }[];
  soil_amendment_methods: { id: number; key: string }[];
  soil_amendment_purposes: { id: number; key: string }[];
  soil_amendment_products: { id: number; name: string }[];
}

export const getPlanAheadOptions = async (farm_id: string): Promise<PlanAheadOptions> => {
  const ownOrShared = (builder: Knex.QueryBuilder) =>
    builder.where((inner) => inner.whereNull('farm_id').orWhere('farm_id', farm_id));
  const fieldWorkTypes = await knex('field_work_type')
    .modify(ownOrShared)
    .where('deleted', false)
    .whereNot('field_work_type_translation_key', 'TERMINATION')
    .orderBy('field_work_type_id');
  const irrigationTypes = await knex('irrigation_type')
    .modify(ownOrShared)
    .where('deleted', false)
    .orderBy('irrigation_type_id');
  const products = await knex('product')
    .join('product_farm', 'product_farm.product_id', 'product.product_id')
    .where({ 'product_farm.farm_id': farm_id, 'product.type': 'soil_amendment_task' })
    .where('product.deleted', false)
    .select('product.product_id', 'product.name')
    .orderBy('product.name');
  return {
    field_work_types: fieldWorkTypes.map(
      (row: { field_work_type_id: number; field_work_name: string }) => ({
        id: row.field_work_type_id,
        name: row.field_work_name,
      }),
    ),
    irrigation_types: irrigationTypes.map(
      (row: {
        irrigation_type_id: number;
        irrigation_type_name: string;
        default_measuring_type: string;
        farm_id: string | null;
      }) => ({
        id: row.irrigation_type_id,
        name: row.irrigation_type_name,
        measuring_type: row.default_measuring_type,
        custom: row.farm_id !== null,
      }),
    ),
    soil_amendment_methods: await knex('soil_amendment_method').select('id', 'key').orderBy('id'),
    soil_amendment_purposes: await knex('soil_amendment_purpose').select('id', 'key').orderBy('id'),
    soil_amendment_products: products.map((row: { product_id: number; name: string }) => ({
      id: row.product_id,
      name: row.name,
    })),
  };
};

export interface PlanAheadBody {
  type: PlanAheadType;
  due_date: string;
  field_work_type_id?: number;
  irrigation_type_id?: number;
  measuring_type?: 'VOLUME' | 'DEPTH';
  method_id?: number;
  product_id?: number;
  purpose_ids?: number[];
  quantity?: number;
  quantity_unit?: string;
}

const RATE_UNITS: Record<string, string> = { kg: 'kg/ha', lb: 'lb/ac', l: 'l/ha', gal: 'gal/ac' };
const WEIGHT_UNITS = ['kg', 'lb'];

export const getPlanAheadTaskRequest = async (
  farm_id: string,
  planting_id: number,
  body: PlanAheadBody,
): Promise<{ path: string; body: Record<string, unknown> }> => {
  if (!PLAN_AHEAD_TYPES.includes(body.type)) {
    throw new CropPlanError(400, `type must be one of ${PLAN_AHEAD_TYPES.join(', ')}`);
  }
  const [plan] = await getPlanRows(farm_id, { management_plan_ids: [planting_id] });
  if (!plan) {
    throw new CropPlanError(404, 'Planting not found');
  }
  if (plan.complete_date || plan.abandon_date) {
    throw new CropPlanError(409, 'This planting has ended');
  }
  const finalRow = getFinalPmp(plan);
  if (!finalRow?.location_id) {
    throw new CropPlanError(409, 'This planting has no location');
  }
  const taskType = await knex('task_type')
    .where({ farm_id: null, task_translation_key: body.type })
    .first();
  const task: Record<string, unknown> = {
    due_date: body.due_date,
    task_type_id: taskType.task_type_id,
    assignee_user_id: null,
    locations: [{ location_id: finalRow.location_id }],
    managementPlans: [{ planting_management_plan_id: finalRow.planting_management_plan_id }],
  };
  if (body.type === 'HARVEST_TASK') {
    const perennial = await knex
      .from(perennialPlanIds().as('perennial'))
      .where('management_plan_id', planting_id)
      .first();
    const status = getPlantingStatus(
      plan as unknown as Parameters<typeof getPlantingStatus>[0],
      await getFarmToday(farm_id),
    );
    if (!perennial || status !== 'ACTIVE') {
      throw new CropPlanError(409, 'Harvest tasks are added here on an Active perennial only');
    }
    if (!body.due_date) {
      throw new CropPlanError(400, 'Pick the date of the harvest');
    }
    const openHarvest = await knex('task')
      .join('harvest_task', 'harvest_task.task_id', 'task.task_id')
      .join('management_tasks', 'management_tasks.task_id', 'task.task_id')
      .join(
        'planting_management_plan as pmp',
        'pmp.planting_management_plan_id',
        'management_tasks.planting_management_plan_id',
      )
      .where('pmp.management_plan_id', planting_id)
      .where('task.deleted', false)
      .whereNull('task.complete_date')
      .whereNull('task.abandon_date')
      .orderBy('task.due_date')
      .select('task.assignee_user_id', 'task.notes')
      .first();
    task.assignee_user_id = openHarvest?.assignee_user_id ?? null;
    task.notes = openHarvest?.notes ?? null;
    task.harvest_task = { harvest_everything: false };
    return { path: 'harvest_task', body: task };
  }
  if (body.type === 'FIELD_WORK_TASK') {
    task.field_work_task = { field_work_type_id: body.field_work_type_id };
    return { path: 'field_work_task', body: task };
  }
  if (body.type === 'IRRIGATION_TASK') {
    const irrigationType = await knex('irrigation_type')
      .where({ irrigation_type_id: body.irrigation_type_id ?? null, deleted: false })
      .first();
    if (!irrigationType) {
      throw new CropPlanError(400, 'Pick a type of irrigation');
    }
    task.irrigation_task = {
      irrigation_type_id: irrigationType.irrigation_type_id,
      irrigation_type_name: irrigationType.irrigation_type_name,
      measuring_type: body.measuring_type ?? irrigationType.default_measuring_type,
      location_id: finalRow.location_id,
    };
    return { path: 'irrigation_task', body: task };
  }
  const area = await knex('figure')
    .join('area', 'area.figure_id', 'figure.figure_id')
    .where('figure.location_id', finalRow.location_id)
    .select('area.total_area')
    .first();
  if (!body.quantity_unit || !RATE_UNITS[body.quantity_unit]) {
    throw new CropPlanError(
      400,
      `quantity_unit must be one of ${Object.keys(RATE_UNITS).join(', ')}`,
    );
  }
  const isWeight = WEIGHT_UNITS.includes(body.quantity_unit);
  task.soil_amendment_task = { method_id: body.method_id ?? null };
  task.soil_amendment_task_products = [
    {
      product_id: body.product_id,
      ...(isWeight
        ? {
            weight: body.quantity,
            weight_unit: body.quantity_unit,
            application_rate_weight_unit: RATE_UNITS[body.quantity_unit],
          }
        : {
            volume: body.quantity,
            volume_unit: body.quantity_unit,
            application_rate_volume_unit: RATE_UNITS[body.quantity_unit],
          }),
      percent_of_location_amended: 100,
      total_area_amended: area ? Number(area.total_area) : null,
      purpose_relationships: (body.purpose_ids ?? []).map((purpose_id) => ({ purpose_id })),
    },
  ];
  return { path: 'soil_amendment_task', body: task };
};

type PlanPmpRow = {
  planting_management_plan_id: string;
  location_id: string | null;
  is_final_planting_management_plan: boolean | null;
  transplant_task?: { task: { complete_date: Date | null } | null } | null;
};

const getFinalPmp = (plan: ManagementPlanRow): PlanPmpRow => {
  const rows = plan.crop_management_plan.planting_management_plans as unknown as PlanPmpRow[];
  const moved = rows
    .filter((row) => row.transplant_task?.task?.complete_date)
    .sort(
      (a, b) =>
        b.transplant_task!.task!.complete_date!.getTime() -
        a.transplant_task!.task!.complete_date!.getTime(),
    );
  return moved[0] ?? rows.find((row) => row.is_final_planting_management_plan === true)!;
};

export interface PlantingEdit {
  name?: string | null;
  variety_id?: string | null;
  sowing_date?: string;
  planting_date?: string;
  transplant_date?: string | null;
  harvest_date?: string | null;
  termination_date?: string | null;
  final?: { location_id: string; share_percent: number };
  location_change?: 'CORRECTION' | 'MOVE';
  nursery_location_id?: string | null;
}

const PLANTING_NAME_MAX = 40;

const ownOpenUnassignedTasks = async (trx: Transaction, pmpIds: string[], task_ids: number[]) =>
  trx('task')
    .whereIn('task_id', task_ids)
    .whereNull('complete_date')
    .whereNull('abandon_date')
    .whereNull('assignee_user_id')
    .where('deleted', false)
    .whereNotIn(
      'task_id',
      trx('management_tasks').select('task_id').whereNotIn('planting_management_plan_id', pmpIds),
    );

export const editPlanting = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  planting_id: number,
  body: PlantingEdit,
) => {
  const [plan] = await getPlanRows(farm_id, { management_plan_ids: [planting_id] });
  const [planting] = await getPlantings(farm_id, { ids: [planting_id] });
  if (!plan || !planting) {
    throw new CropPlanError(404, 'Planting not found');
  }
  if (planting.status === 'HARVESTED' || planting.status === 'ABANDONED') {
    throw new CropPlanError(409, 'This planting has ended');
  }
  const rows = plan.crop_management_plan.planting_management_plans as unknown as PlanPmpRow[];
  const pmpIds = rows.map((row) => row.planting_management_plan_id);
  const finalPmp = getFinalPmp(plan);
  const taskOf = (type: string) =>
    type === 'HARVEST_TASK'
      ? planting.tasks.find((task) => task.type === type && !task.completed && !task.abandoned)
      : planting.tasks.find((task) => task.type === type);
  const today = await getFarmToday(farm_id);
  const perennial = Boolean(
    await knex
      .from(perennialPlanIds().as('perennial'))
      .where('management_plan_id', planting_id)
      .first(),
  );

  if (body.name !== undefined) {
    const name = body.name?.trim() || null;
    if (name && name.length > PLANTING_NAME_MAX) {
      throw new CropPlanError(400, `A planting name has at most ${PLANTING_NAME_MAX} characters`);
    }
    await trx('management_plan')
      .where({ management_plan_id: planting_id })
      .update({ name, ...audit(user_id) });
  }

  if (body.variety_id !== undefined) {
    const farmCrop = (await getFarmCropRows(farm_id)).find(
      (row) => row.id === planting.farm_crop_id,
    )!;
    const variety = await trx('crop_variety')
      .where({ farm_id, crop_id: farmCrop.crop_id, deleted: false })
      .where(
        body.variety_id === null
          ? { represents_crop: true }
          : { crop_variety_id: body.variety_id, represents_crop: false },
      )
      .first();
    if (!variety) {
      throw new CropPlanError(400, `Unknown variety ${body.variety_id}`);
    }
    await trx('management_plan')
      .where({ management_plan_id: planting_id })
      .update({ crop_variety_id: variety.crop_variety_id, ...audit(user_id) });
  }

  const sowing =
    (planting.starting_from === 'SEEDLING' ? body.planting_date : body.sowing_date) ??
    startOf(planting)?.slice(0, 10) ??
    null;
  const transplant =
    body.transplant_date !== undefined ? body.transplant_date : planting.transplant_date;
  const end = planting.cover_crop
    ? body.termination_date !== undefined
      ? body.termination_date
      : planting.termination_date?.slice(0, 10)
    : body.harvest_date !== undefined
      ? body.harvest_date
      : planting.harvest_date?.slice(0, 10);
  if (!sowing) {
    throw new CropPlanError(400, 'A planting needs a sowing date');
  }
  if (planting.starting_from === 'SEED_TRANSPLANT' && (!transplant || transplant < sowing)) {
    throw new CropPlanError(400, 'The transplant date must be on or after the sowing date');
  }
  if (end && end < (planting.starting_from === 'SEED_TRANSPLANT' ? transplant! : sowing)) {
    throw new CropPlanError(
      400,
      planting.cover_crop
        ? 'The termination date must be after the planting goes in'
        : 'The harvest date must be after the planting goes in',
    );
  }
  const isSeed = planting.starting_from !== 'SEEDLING';
  await trx('crop_management_plan')
    .where({ management_plan_id: planting_id })
    .update({
      ...(isSeed ? { seed_date: sowing } : { plant_date: sowing }),
      ...(planting.starting_from === 'SEED_TRANSPLANT' && { transplant_date: transplant }),
      ...(planting.cover_crop ? { termination_date: end } : { harvest_date: end }),
    });
  const dueDates: [string, string | null | undefined][] = [
    ['PLANT_TASK', sowing],
    ['TRANSPLANT_TASK', transplant],
    [
      planting.cover_crop ? 'TERMINATION_TASK' : 'HARVEST_TASK',
      perennial && body.harvest_date === undefined ? undefined : end,
    ],
  ];
  const ownTasks = (
    await ownOpenUnassignedTasks(
      trx,
      pmpIds,
      planting.tasks.map((task) => task.task_id),
    )
  ).map((task: { task_id: number }) => task.task_id);
  for (const [type, date] of dueDates) {
    const task = taskOf(type);
    const movesAssigned = perennial && type === 'HARVEST_TASK' && body.harvest_date !== undefined;
    if (date && task && (ownTasks.includes(task.task_id) || (movesAssigned && !task.completed))) {
      await trx('task')
        .where({ task_id: task.task_id })
        .update({ due_date: date, ...audit(user_id) });
    }
  }
  const oldSowing = startOf(planting)?.slice(0, 10);
  if (oldSowing && oldSowing !== sowing) {
    const shift = Math.round((Date.parse(sowing) - Date.parse(oldSowing)) / 86400000);
    const planned = dueDates.map(([type]) => taskOf(type)?.task_id);
    for (const task of planting.tasks) {
      if (ownTasks.includes(task.task_id) && !planned.includes(task.task_id) && task.due_date) {
        await trx('task')
          .where({ task_id: task.task_id })
          .update({ due_date: addDays(task.due_date, shift), ...audit(user_id) });
      }
    }
  }

  if (body.nursery_location_id !== undefined) {
    if (planting.status !== 'PLANNED') {
      throw new CropPlanError(409, 'The seedling location is changed here only while Planned');
    }
    await setSeedlingLocation(trx, farm_id, planting_id, body.nursery_location_id);
  }

  if (body.final) {
    const share = Number(body.final.share_percent);
    if (!Number.isFinite(share) || share <= 0 || share > 100) {
      throw new CropPlanError(
        400,
        'A planting needs more than 0% and at most 100% of its location',
      );
    }
    const location = await trx('location')
      .where({ location_id: body.final.location_id, farm_id, deleted: false })
      .first();
    if (!location) {
      throw new CropPlanError(404, 'Location not found');
    }
    if (body.final.location_id === finalPmp.location_id) {
      await trx('planting_management_plan')
        .where({ planting_management_plan_id: finalPmp.planting_management_plan_id })
        .update({ share_percent: share });
    } else if (body.location_change === 'MOVE') {
      if (planting.status !== 'ACTIVE') {
        throw new CropPlanError(409, 'Only a planting in the ground can be moved');
      }
      await movePlanting(trx, user_id, plan, finalPmp, body.final.location_id, share, today);
    } else {
      const old = finalPmp.location_id;
      await trx('planting_management_plan')
        .where({ planting_management_plan_id: finalPmp.planting_management_plan_id })
        .update({ location_id: body.final.location_id, share_percent: share });
      if (old) {
        await correctRowTasks(
          trx,
          finalPmp.planting_management_plan_id,
          old,
          body.final.location_id,
        );
      }
    }
  }
};

const movePlanting = async (
  trx: Transaction,
  user_id: string,
  plan: ManagementPlanRow,
  from: PlanPmpRow,
  location_id: string,
  share_percent: number,
  today: string,
) => {
  const [newRow] = await trx('planting_management_plan')
    .insert({
      management_plan_id: plan.management_plan_id,
      location_id,
      share_percent,
      is_final_planting_management_plan: null,
      planting_task_type: 'TRANSPLANT_TASK',
    })
    .returning('planting_management_plan_id');
  const transplantTaskType = await getTaskType(trx, 'TRANSPLANT_TASK');
  /* @ts-expect-error known issue with models */
  await TaskModel.query(trx)
    .context({ user_id })
    .upsertGraph({
      due_date: today,
      complete_date: today,
      task_type_id: transplantTaskType.task_type_id,
      owner_user_id: user_id,
      assignee_user_id: user_id,
      transplant_task: {
        planting_management_plan_id: newRow.planting_management_plan_id,
        prev_planting_management_plan_id: from.planting_management_plan_id,
      },
    });
  const links: { task_id: number; count: string }[] = await trx('management_tasks as link')
    .join('task', 'task.task_id', 'link.task_id')
    .whereNull('task.complete_date')
    .whereNull('task.abandon_date')
    .where('task.deleted', false)
    .whereIn(
      'link.task_id',
      trx('management_tasks')
        .select('task_id')
        .where({ planting_management_plan_id: from.planting_management_plan_id }),
    )
    .groupBy('link.task_id')
    .select('link.task_id')
    .count('link.planting_management_plan_id');
  for (const link of links) {
    if (Number(link.count) === 1) {
      await trx('management_tasks')
        .where({ task_id: link.task_id })
        .update({ planting_management_plan_id: newRow.planting_management_plan_id });
      await trx('location_tasks')
        .where({ task_id: link.task_id, location_id: from.location_id })
        .update({ location_id });
    } else {
      await trx('management_tasks')
        .where({
          task_id: link.task_id,
          planting_management_plan_id: from.planting_management_plan_id,
        })
        .delete();
    }
  }
};

const METHOD_COLUMNS = {
  ROW_METHOD: [
    'same_length',
    'number_of_rows',
    'row_length',
    'row_length_unit',
    'specify_rows',
    'total_rows_length',
    'total_rows_length_unit',
    'plant_spacing',
    'plant_spacing_unit',
    'planting_depth',
    'planting_depth_unit',
  ],
  BED_METHOD: [
    'number_of_beds',
    'number_of_rows_in_bed',
    'bed_length',
    'bed_length_unit',
    'plant_spacing',
    'plant_spacing_unit',
    'planting_depth',
    'planting_depth_unit',
  ],
  BROADCAST_METHOD: ['percentage_planted', 'area_used', 'area_used_unit', 'seeding_rate'],
  CONTAINER_METHOD: [
    'in_ground',
    'total_plants',
    'plant_spacing',
    'plant_spacing_unit',
    'number_of_containers',
    'plants_per_container',
    'container_type',
    'planting_soil',
    'planting_depth',
    'planting_depth_unit',
  ],
} as const;
export type PlantingMethodType = keyof typeof METHOD_COLUMNS;
const methodRequired = (type: PlantingMethodType, values: Record<string, unknown>): string[] => {
  if (type === 'ROW_METHOD') {
    return [
      'same_length',
      ...(values.same_length === false ? ['total_rows_length'] : ['number_of_rows', 'row_length']),
      'plant_spacing',
    ];
  }
  if (type === 'BED_METHOD') {
    return ['number_of_beds', 'number_of_rows_in_bed', 'bed_length', 'plant_spacing'];
  }
  if (type === 'BROADCAST_METHOD') {
    return ['percentage_planted', 'area_used', 'seeding_rate'];
  }
  if (values.in_ground === false) {
    return ['in_ground', 'number_of_containers', 'plants_per_container'];
  }
  return [
    'in_ground',
    'total_plants',
    ...(values.in_ground === true && Number(values.total_plants) === 1 ? [] : ['plant_spacing']),
  ];
};
const METHOD_TABLES: Record<PlantingMethodType, string> = {
  ROW_METHOD: 'row_method',
  BED_METHOD: 'bed_method',
  BROADCAST_METHOD: 'broadcast_method',
  CONTAINER_METHOD: 'container_method',
};

export interface PlantingDetails {
  method: { type: PlantingMethodType | null; values: Record<string, unknown> };
  planting_notes: string | null;
  estimated_seeds: number | null;
  estimated_seeds_unit: string | null;
  seed_supplier: string | null;
  organic: boolean | null;
  treated: 'YES' | 'NO' | 'NOT_SURE' | null;
  genetically_engineered: boolean | null;
  searched: boolean | null;
  estimated_yield: number | null;
  estimated_yield_unit: string | null;
  harvest_notes: string | null;
  harvest_task_due: string | null;
  termination_notes: string | null;
  location_area_m2: number | null;
  average_seed_weight: number | null;
  yield_per_plant: number | null;
  seeding_task: { task_id: number; location_id: string | null } | null;
}

const getDetailRows = async (farm_id: string, planting_id: number) => {
  const [plan] = await getPlanRows(farm_id, { management_plan_ids: [planting_id] });
  const [planting] = await getPlantings(farm_id, { ids: [planting_id] });
  if (!plan || !planting) {
    throw new CropPlanError(404, 'Planting not found');
  }
  const perennial = Boolean(
    await knex
      .from(perennialPlanIds().as('perennial'))
      .where('management_plan_id', planting_id)
      .first(),
  );
  return detailRowsFrom(plan, planting, perennial);
};

const detailRowsFrom = async (
  plan: ManagementPlanRow,
  planting: PlantingWithTasks,
  perennial: boolean,
) => {
  const finalPmp = getFinalPmp(plan);
  const endType = planting.cover_crop ? 'TERMINATION_TASK' : 'HARVEST_TASK';
  const openEndTask = planting.tasks.find(
    (task) => task.type === endType && !task.completed && !task.abandoned,
  );
  const endTask = perennial
    ? openEndTask
    : (openEndTask ?? planting.tasks.find((task) => task.type === endType));
  const seedingTask = planting.tasks.find((task) => task.type === 'PLANT_TASK');
  const seedingLink = seedingTask
    ? await knex('plant_task').where({ task_id: seedingTask.task_id }).first()
    : null;
  const seedingPmpId: number =
    seedingLink?.planting_management_plan_id ?? finalPmp.planting_management_plan_id;
  return { plan, planting, finalPmp, endTask, seedingTask, seedingPmpId };
};

export const getPlantingDetails = async (
  farm_id: string,
  planting_id: number,
): Promise<PlantingDetails> => detailsFrom(await getDetailRows(farm_id, planting_id));

const detailsFrom = async ({
  planting,
  endTask,
  seedingTask,
  seedingPmpId,
}: Awaited<ReturnType<typeof detailRowsFrom>>): Promise<PlantingDetails> => {
  const planting_id = planting.id;
  const pmp = await knex('planting_management_plan')
    .where({ planting_management_plan_id: seedingPmpId })
    .first();
  const type = (pmp.planting_method as PlantingMethodType | null) ?? null;
  const methodRow =
    type && METHOD_TABLES[type]
      ? await knex(METHOD_TABLES[type])
          .where({ planting_management_plan_id: pmp.planting_management_plan_id })
          .first()
      : null;
  const mp = await knex('management_plan')
    .join('crop_variety', 'crop_variety.crop_variety_id', 'management_plan.crop_variety_id')
    .join('crop', 'crop.crop_id', 'crop_variety.crop_id')
    .join(
      'crop_management_plan',
      'crop_management_plan.management_plan_id',
      'management_plan.management_plan_id',
    )
    .where('management_plan.management_plan_id', planting_id)
    .select(
      'management_plan.seed_supplier',
      'management_plan.organic',
      'management_plan.treated',
      'management_plan.genetically_engineered',
      'management_plan.searched',
      'crop_management_plan.estimated_yield',
      'crop_management_plan.estimated_yield_unit',
      'crop.average_seed_weight',
      'crop.yield_per_plant',
    )
    .first();
  const area = pmp.location_id
    ? await knex('figure')
        .join('area', 'area.figure_id', 'figure.figure_id')
        .where('figure.location_id', pmp.location_id)
        .select('area.total_area')
        .first()
    : null;
  const task = endTask ? await knex('task').where({ task_id: endTask.task_id }).first() : null;
  const num = (value: unknown) => (value == null ? null : Number(value));
  return {
    method: {
      type,
      values: methodRow
        ? Object.fromEntries(
            METHOD_COLUMNS[type!].map((column) => [
              column,
              typeof methodRow[column] === 'string' && /^-?\d+(\.\d+)?$/.test(methodRow[column])
                ? Number(methodRow[column])
                : methodRow[column],
            ]),
          )
        : {},
    },
    planting_notes: pmp.notes ?? null,
    estimated_seeds: num(pmp.estimated_seeds),
    estimated_seeds_unit: pmp.estimated_seeds_unit ?? null,
    seed_supplier: mp.seed_supplier,
    organic: mp.organic,
    treated: mp.treated,
    genetically_engineered: mp.genetically_engineered,
    searched: mp.searched,
    estimated_yield: num(mp.estimated_yield),
    estimated_yield_unit: mp.estimated_yield_unit ?? null,
    harvest_notes: planting.cover_crop ? null : (task?.notes ?? null),
    harvest_task_due: !planting.cover_crop && endTask ? endTask.due_date : null,
    termination_notes: planting.cover_crop ? (task?.notes ?? null) : null,
    location_area_m2: area ? Number(area.total_area) : null,
    average_seed_weight: num(mp.average_seed_weight),
    yield_per_plant: num(mp.yield_per_plant),
    seeding_task: seedingTask
      ? { task_id: seedingTask.task_id, location_id: pmp.location_id ?? null }
      : null,
  };
};

export type PlantingDetailsEdit = Partial<
  Omit<
    PlantingDetails,
    'method' | 'location_area_m2' | 'average_seed_weight' | 'yield_per_plant' | 'seeding_task'
  >
> & { method?: { type: PlantingMethodType | null; values?: Record<string, unknown> } };

export const setPlantingDetails = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  planting_id: number,
  body: PlantingDetailsEdit,
) => {
  const { planting, endTask, seedingPmpId } = await getDetailRows(farm_id, planting_id);
  const pmpId = seedingPmpId;
  if (body.method !== undefined) {
    const type = body.method.type;
    if (type !== null && !METHOD_TABLES[type]) {
      throw new CropPlanError(
        400,
        `method.type must be one of ${Object.keys(METHOD_TABLES).join(', ')}`,
      );
    }
    for (const [other, table] of Object.entries(METHOD_TABLES)) {
      if (other !== type) {
        await trx(table).where({ planting_management_plan_id: pmpId }).delete();
      }
    }
    let saved: PlantingMethodType | null = null;
    if (type) {
      const allowed: readonly string[] = METHOD_COLUMNS[type];
      const values = Object.fromEntries(
        Object.entries(body.method.values ?? {}).filter(([column]) => allowed.includes(column)),
      );
      const table = METHOD_TABLES[type];
      const existing = await trx(table).where({ planting_management_plan_id: pmpId }).first();
      const merged = { ...(existing ?? {}), ...values };
      const missing = methodRequired(type, merged).filter((column) => merged[column] == null);
      if (missing.length) {
        throw new CropPlanError(400, `The planting method needs ${missing.join(', ')}`);
      }
      if (existing) {
        if (Object.keys(values).length) {
          await trx(table).where({ planting_management_plan_id: pmpId }).update(values);
        }
      } else {
        await trx(table).insert({ planting_management_plan_id: pmpId, ...values });
      }
      saved = type;
    }
    await trx('planting_management_plan')
      .where({ planting_management_plan_id: pmpId })
      .update({ planting_method: saved, is_planting_method_known: saved !== null });
  }
  const pmpValues: Record<string, unknown> = {};
  if (body.planting_notes !== undefined) {
    pmpValues.notes = body.planting_notes;
  }
  if (body.estimated_seeds !== undefined) {
    pmpValues.estimated_seeds = body.estimated_seeds;
  }
  if (body.estimated_seeds_unit !== undefined) {
    pmpValues.estimated_seeds_unit = body.estimated_seeds_unit;
  }
  if (Object.keys(pmpValues).length) {
    await trx('planting_management_plan')
      .where({ planting_management_plan_id: pmpId })
      .update(pmpValues);
  }
  const mpValues = Object.fromEntries(
    (['seed_supplier', 'organic', 'treated', 'genetically_engineered', 'searched'] as const)
      .filter((column) => body[column] !== undefined)
      .map((column) => [column, body[column]]),
  );
  if (body.treated != null && !['YES', 'NO', 'NOT_SURE'].includes(body.treated)) {
    throw new CropPlanError(400, 'treated must be YES, NO or NOT_SURE');
  }
  if (Object.keys(mpValues).length) {
    await trx('management_plan')
      .where({ management_plan_id: planting_id })
      .update({ ...mpValues, ...audit(user_id) });
  }
  const cmpValues = Object.fromEntries(
    (['estimated_yield', 'estimated_yield_unit'] as const)
      .filter((column) => body[column] !== undefined)
      .map((column) => [column, body[column]]),
  );
  if (Object.keys(cmpValues).length) {
    await trx('crop_management_plan').where({ management_plan_id: planting_id }).update(cmpValues);
  }
  if (body.termination_notes !== undefined) {
    if (!planting.cover_crop || !endTask) {
      throw new CropPlanError(409, 'This planting has no Termination task');
    }
    await trx('task')
      .where({ task_id: endTask.task_id })
      .update({ notes: body.termination_notes, ...audit(user_id) });
  }
  if (body.harvest_notes !== undefined) {
    if (!endTask) {
      throw new CropPlanError(
        409,
        planting.cover_crop
          ? 'This planting has no Termination task'
          : 'This planting has no Harvest task',
      );
    }
    await trx('task')
      .where({ task_id: endTask.task_id })
      .update({ notes: body.harvest_notes, ...audit(user_id) });
  }
};

export type FarmPlanting = PlantingWithTasks & {
  details: PlantingDetails;
  ended: string | null;
};

export const getFarmPlantingList = async (farm_id: string): Promise<FarmPlanting[]> => {
  const [plans, plantings, perennialRows] = await Promise.all([
    getPlanRows(farm_id),
    getPlantings(farm_id, {}),
    perennialPlanIds(),
  ]);
  const perennial = new Set(
    perennialRows.map((row: { management_plan_id: number }) => row.management_plan_id),
  );
  const ends = plantings.length
    ? await knex('management_plan')
        .whereIn(
          'management_plan_id',
          plantings.map((planting) => planting.id),
        )
        .select('management_plan_id', 'complete_date', 'abandon_date')
    : [];
  return Promise.all(
    plantings.map(async (planting) => {
      const plan = plans.find((row) => row.management_plan_id === planting.id)!;
      const details = await detailsFrom(
        await detailRowsFrom(plan, planting, perennial.has(planting.id)),
      );
      const end = ends.find(
        (row: { management_plan_id: number }) => row.management_plan_id === planting.id,
      );
      const lastHarvest = planting.tasks
        .filter(
          (task) =>
            (task.type === 'HARVEST_TASK' || task.type === 'TERMINATION_TASK') && task.completed,
        )
        .map((task) => task.complete_date!)
        .sort()
        .pop();
      const ended =
        planting.status === 'ABANDONED'
          ? toDay(end?.abandon_date)
          : planting.status === 'HARVESTED'
            ? (lastHarvest ?? toDay(end?.complete_date))
            : null;
      return { ...planting, details, ended };
    }),
  );
};

export interface FarmLocationDetails {
  irrigation_types: LocationDetails['irrigation_types'];
  locations: Record<string, Omit<LocationDetails, 'irrigation_types'>>;
}

export const getFarmLocationDetails = async (farm_id: string): Promise<FarmLocationDetails> => {
  const locations = await knex('location').where({ farm_id, deleted: false });
  const ids = locations.map((location: { location_id: string }) => location.location_id);
  const organicRows: {
    location_id: string;
    organic_status: string | null;
    transition_date: Date | null;
  }[] = (
    await Promise.all(
      ORGANIC_TABLES.map((table) =>
        knex(table)
          .whereIn('location_id', ids)
          .select('location_id', 'organic_status', 'transition_date'),
      ),
    )
  ).flat();
  const defaults = await knex('location_defaults')
    .whereIn('location_id', ids)
    .where({ deleted: false });
  const types = await knex('irrigation_type')
    .where((builder: Knex.QueryBuilder) => builder.whereNull('farm_id').orWhere({ farm_id }))
    .where({ deleted: false })
    .orderBy('irrigation_type_name');
  return {
    irrigation_types: types.map(
      (type: {
        irrigation_type_id: number;
        irrigation_type_name: string;
        farm_id: string | null;
      }) => ({
        id: type.irrigation_type_id,
        name: type.irrigation_type_name,
        custom: type.farm_id !== null,
      }),
    ),
    locations: Object.fromEntries(
      locations.map((location: { location_id: string; notes: string | null }) => {
        const organic = organicRows.find((row) => row.location_id === location.location_id);
        const defaultsRow = defaults.find(
          (row: { location_id: string }) => row.location_id === location.location_id,
        );
        return [
          location.location_id,
          {
            organic_status: organic?.organic_status ?? null,
            transition_date: organic?.transition_date
              ? organic.transition_date.toISOString().split('T')[0]
              : null,
            has_organic_status: Boolean(organic),
            notes: location.notes ?? null,
            irrigation_type_id: defaultsRow?.irrigation_type_id ?? null,
          },
        ];
      }),
    ),
  };
};
