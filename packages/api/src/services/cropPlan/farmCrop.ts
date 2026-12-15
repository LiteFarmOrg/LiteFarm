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

import { raw } from 'objection';
import type { Model, QueryBuilder, Transaction } from 'objection';
import CropModel from '../../models/cropModel.js';
import CropVarietyModel from '../../models/cropVarietyModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import ManagementPlanModel from '../../models/managementPlanModel.js';
import TaskModel from '../../models/taskModel.js';
import { customError } from '../../util/customErrors.js';
import type { CropLifecycleType } from '../../models/types.js';
import type { EditFarmCropBody } from '../../middleware/validation/checkFarmCrop.js';
import { formatFarmCrop, formatFarmCropDetails } from './readMapping.js';
import type { CropVarietyRecord, FarmCropRecord, FarmCropWithCrop } from './readMapping.js';
import { countPlantingStatuses, getPlantingStatus, plantingNeedsUpdate } from './status.js';
import type { ManagementPlanStatusGraph } from './status.js';
import type { FarmCropDetails, FarmCropWithCounts } from './types.js';
import { getFarmToday } from './farmToday.js';

export interface FarmCropData {
  farm_id: string;
  crop_id: number;
  lifecycle?: CropLifecycleType;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  hs_code_id?: string | number | null;
}

export const createFarmCrop = async (
  trx: Transaction,
  user_id: string,
  data: FarmCropData,
): Promise<FarmCropRecord> => {
  const { farm_id, crop_id } = data;

  /* @ts-expect-error known issue with models */
  const crop = await CropModel.query(trx).findById(crop_id);

  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropRecord = await FarmCropModel.query(trx)
    .context({ user_id })
    .insert(data)
    .returning('*');

  /* @ts-expect-error known issue with models */
  await CropVarietyModel.query(trx)
    .context({ user_id })
    .insert({
      farm_id,
      crop_id,
      crop_variety_name: crop.crop_common_name,
      represents_crop: true,
      lifecycle: farmCrop.lifecycle,
      can_be_cover_crop: farmCrop.can_be_cover_crop,
      needs_transplant: crop.needs_transplant,
      transplant_days: crop.transplant_days,
      harvest_days: farmCrop.days_to_harvest,
      hs_code_id: farmCrop.hs_code_id,
      ...(crop.crop_photo_url && { crop_variety_photo_url: crop.crop_photo_url }),
    });

  return farmCrop;
};

export const updateFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_crop_id: number,
  data: EditFarmCropBody,
): Promise<void> => {
  const { can_be_cover_crop, days_to_harvest, hs_code_id, lifecycle, name, crop_photo_url } = data;

  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropRecord = await FarmCropModel.query(trx)
    .context({ user_id })
    .patchAndFetchById(farm_crop_id, { can_be_cover_crop, days_to_harvest, hs_code_id, lifecycle });

  /* @ts-expect-error known issue with models */
  await CropVarietyModel.query(trx)
    .context({ user_id })
    .where({
      farm_id: farmCrop.farm_id,
      crop_id: farmCrop.crop_id,
      represents_crop: true,
      deleted: false,
    })
    .patch({
      can_be_cover_crop,
      harvest_days: days_to_harvest,
      hs_code_id,
      lifecycle,
      crop_variety_name: name,
      crop_variety_photo_url: crop_photo_url === null ? raw('DEFAULT') : crop_photo_url,
    });
};

export const findOrCreateFarmCrop = async (
  trx: Transaction,
  user_id: string,
  data: FarmCropData,
): Promise<FarmCropRecord> => {
  const { farm_id, crop_id } = data;
  /* @ts-expect-error known issue with models */
  const existing: FarmCropRecord | undefined = await FarmCropModel.query(trx).findOne({
    farm_id,
    crop_id,
    deleted: false,
  });
  return existing ?? createFarmCrop(trx, user_id, data);
};

export const getCropVarietyIdForPlanting = async (
  trx: Transaction,
  farm_crop_id: number,
  variety_id: string | null,
): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropRecord | undefined = await FarmCropModel.query(trx).findOne({
    id: farm_crop_id,
    deleted: false,
  });
  if (!farmCrop) {
    throw customError('Farm crop not found');
  }

  const { farm_id, crop_id } = farmCrop;

  if (variety_id === null) {
    /* @ts-expect-error known issue with models */
    const hiddenVariety: { crop_variety_id: string } | undefined = await CropVarietyModel.query(
      trx,
    ).findOne({ farm_id, crop_id, represents_crop: true, deleted: false });
    if (!hiddenVariety) {
      throw customError('Farm crop has no hidden variety');
    }
    return hiddenVariety.crop_variety_id;
  }

  /* @ts-expect-error known issue with models */
  const variety: { crop_variety_id: string } | undefined = await CropVarietyModel.query(
    trx,
  ).findOne({
    farm_id,
    crop_id,
    crop_variety_id: variety_id,
    represents_crop: false,
    deleted: false,
  });
  if (!variety) {
    throw customError('Variety does not belong to this farm crop');
  }
  return variety.crop_variety_id;
};

type PlanWithCrop = ManagementPlanStatusGraph & {
  management_plan_id: number;
  crop_variety: { crop_id: number };
};

const STAGE_TASK_JOINS = {
  Seeding: {
    relation: 'plant_task.planting_management_plan',
    planAlias: 'plant_task:planting_management_plan',
  },
  Transplant: {
    relation: 'transplant_task.planting_management_plan',
    planAlias: 'transplant_task:planting_management_plan',
  },
  Harvest: {
    relation: '[harvest_task, managementPlans]',
    planAlias: 'managementPlans',
  },
};

const getOldestStageDueByPlan = async (
  management_plan_ids: number[],
): Promise<Map<number, Date>> => {
  const rows: { management_plan_id: number; due_date: Date }[] = (
    await Promise.all(
      Object.values(STAGE_TASK_JOINS).map(({ relation, planAlias }) =>
        /* @ts-expect-error known issue with models */
        TaskModel.query()
          .modify('open')
          .joinRelated(relation)
          .whereIn(`${planAlias}.management_plan_id`, management_plan_ids)
          .select(`${planAlias}.management_plan_id`)
          .min('task.due_date as due_date')
          .groupBy(`${planAlias}.management_plan_id`),
      ),
    )
  ).flat();

  const newestFirst = rows.sort((a, b) => b.due_date.getTime() - a.due_date.getTime());
  return new Map(
    newestFirst.map(({ management_plan_id, due_date }) => [management_plan_id, due_date]),
  );
};

export const getFarmCropsWithCounts = async (farm_id: string): Promise<FarmCropWithCounts[]> => {
  /* @ts-expect-error known issue with models */
  const farmCrops: FarmCropWithCrop[] = await FarmCropModel.query()
    .whereNotDeleted()
    .where({ farm_id })
    .withGraphFetched('crop')
    .orderBy('id');

  /* @ts-expect-error known issue with models */
  const cropVarieties: CropVarietyRecord[] = await CropVarietyModel.query()
    .context({ showHidden: true })
    .whereNotDeleted()
    .where({ farm_id });

  /* @ts-expect-error known issue with models */
  const farmPlans: PlanWithCrop[] = await ManagementPlanModel.query()
    .select(
      'management_plan.management_plan_id',
      'management_plan.start_date',
      'management_plan.complete_date',
      'management_plan.abandon_date',
    )
    .withGraphJoined('[crop_management_plan, crop_variety]', { joinOperation: 'innerJoin' })
    .modifyGraph('crop_management_plan', (builder: QueryBuilder<Model>) =>
      builder.select('already_in_ground'),
    )
    // Plans have no farm_id; this filter plus the inner join keeps only this farm's plans
    .modifyGraph('crop_variety', (builder: QueryBuilder<Model>) =>
      builder.select('crop_id').where({ farm_id, deleted: false }),
    )
    .whereNotDeleted();

  const oldestStageDueByPlan = await getOldestStageDueByPlan(
    farmPlans.map(({ management_plan_id }) => management_plan_id),
  );

  const today = await getFarmToday(farm_id);

  return farmCrops.map((farmCrop) => {
    const statuses = farmPlans
      .filter((plan) => plan.crop_variety.crop_id === farmCrop.crop_id)
      .map((plan) => {
        const status = getPlantingStatus(plan, today);
        return {
          status,
          needs_update: plantingNeedsUpdate(
            status,
            oldestStageDueByPlan.get(plan.management_plan_id),
            today,
          ),
        };
      });

    return {
      ...formatFarmCrop(
        farmCrop,
        cropVarieties.filter(({ crop_id }) => crop_id === farmCrop.crop_id),
      ),
      counts: countPlantingStatuses(statuses),
    };
  });
};

export const getFarmCropDetails = async (
  farm_crop_id: number,
  trx?: Transaction,
): Promise<FarmCropDetails> => {
  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropWithCrop = await FarmCropModel.query(trx)
    .findById(farm_crop_id)
    .withGraphFetched('crop');

  /* @ts-expect-error known issue with models */
  const cropVarieties: CropVarietyRecord[] = await CropVarietyModel.query(trx)
    .context({ showHidden: true })
    .whereNotDeleted()
    .where({ farm_id: farmCrop.farm_id, crop_id: farmCrop.crop_id });

  return formatFarmCropDetails(farmCrop, cropVarieties);
};
