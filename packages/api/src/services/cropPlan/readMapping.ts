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

import { getNurseryAndFinal, PlantingManagementPlanRow } from './locations.js';
import { getPlantingStatus } from './status.js';
import type {
  FarmCrop,
  Lifecycle,
  Planting,
  SowingDatePrecision,
  StartingFrom,
  Treated,
  Variety,
} from './types.js';

type DateValue = Date | null | undefined;

export interface CropVarietyRow {
  crop_variety_id: string;
  farm_id: string;
  crop_id: number;
  crop_variety_name: string | null;
  harvest_days: number | null;
  represents_crop: boolean;
}

export interface FarmCropRow {
  id: number;
  farm_id: string;
  crop_id: number;
  lifecycle: Lifecycle | null;
  can_be_cover_crop: boolean;
  days_to_harvest: number | null;
  archived_at: Date | null;
  crop: {
    crop_translation_key: string;
    crop_photo_url: string;
    needs_transplant: boolean | null;
    transplant_days: number | null;
  };
}

export interface ManagementPlanRow {
  management_plan_id: number;
  name: string | null;
  start_date: DateValue;
  complete_date: DateValue;
  abandon_date: DateValue;
  sowing_date_precision: SowingDatePrecision;
  approximate_age: string | null;
  seed_supplier: string | null;
  organic: boolean | null;
  treated: Treated | null;
  genetically_engineered: boolean | null;
  searched: boolean | null;
  crop_variety: CropVarietyRow;
  crop_management_plan: {
    already_in_ground: boolean;
    is_seed: boolean | null;
    needs_transplant: boolean;
    for_cover: boolean | null;
    seed_date: DateValue;
    plant_date: DateValue;
    harvest_date: DateValue;
    termination_date: DateValue;
    planting_management_plans: PlantingManagementPlanRow[];
  };
}

const toDateString = (date: DateValue): string | null =>
  date ? date.toISOString().split('T')[0] : null;

export const getTransplantOffset = (farmCrop: {
  needs_transplant: boolean | null;
  transplant_days: number | null;
}): number =>
  farmCrop.needs_transplant && farmCrop.transplant_days != null ? farmCrop.transplant_days : 0;

export const mapStoredDaysToShownDays = (stored: number | null, offset: number): number | null =>
  stored == null ? null : Math.max(stored - offset, 0);

export const mapShownDaysToStoredDays = (
  shown: number | null | undefined,
  offset: number,
): number | null => (shown == null ? null : shown + offset);

const getStartingFrom = ({
  is_seed,
  needs_transplant,
}: ManagementPlanRow['crop_management_plan']): StartingFrom => {
  if (is_seed === false) {
    return 'SEEDLING';
  }
  if (is_seed === null) {
    return 'NOT_SURE';
  }
  return needs_transplant ? 'SEED_TRANSPLANT' : 'DIRECT_SEED';
};

export const mapCropVarietyToVariety = (
  cropVariety: CropVarietyRow,
  offset = 0,
): Variety | null => {
  if (cropVariety.represents_crop) {
    return null;
  }
  return {
    id: cropVariety.crop_variety_id,
    name: cropVariety.crop_variety_name,
    days_to_harvest: mapStoredDaysToShownDays(cropVariety.harvest_days, offset),
  };
};

export const formatFarmCrop = (
  farmCrop: FarmCropRow,
  cropVarieties: CropVarietyRow[],
): FarmCrop => ({
  id: farmCrop.id,
  crop_id: farmCrop.crop_id,
  crop_translation_key: farmCrop.crop.crop_translation_key,
  crop_photo_url: farmCrop.crop.crop_photo_url,
  lifecycle: farmCrop.lifecycle,
  can_be_cover_crop: farmCrop.can_be_cover_crop,
  days_to_harvest: mapStoredDaysToShownDays(
    farmCrop.days_to_harvest,
    getTransplantOffset(farmCrop.crop),
  ),
  needs_transplant: farmCrop.crop.needs_transplant,
  transplant_days: farmCrop.crop.transplant_days,
  archived: farmCrop.archived_at !== null,
  archived_at: farmCrop.archived_at?.toISOString() ?? null,
  varieties: cropVarieties
    .map((cropVariety) => mapCropVarietyToVariety(cropVariety, getTransplantOffset(farmCrop.crop)))
    .filter((variety): variety is Variety => variety !== null),
});

const mapManagementPlanToPlanting = (
  managementPlan: ManagementPlanRow,
  farmCrop: FarmCropRow,
  today: string,
): Planting => {
  const { crop_management_plan: cropManagementPlan } = managementPlan;
  const { nursery, final } = getNurseryAndFinal(cropManagementPlan.planting_management_plans);
  return {
    id: managementPlan.management_plan_id,
    farm_crop_id: farmCrop.id,
    variety_id: mapCropVarietyToVariety(managementPlan.crop_variety)?.id ?? null,
    name: managementPlan.name,
    status: getPlantingStatus(managementPlan, today),
    cover_crop: cropManagementPlan.for_cover ?? false,
    starting_from: getStartingFrom(cropManagementPlan),
    sowing_date: toDateString(cropManagementPlan.seed_date),
    planting_date: toDateString(cropManagementPlan.plant_date),
    sowing_date_precision: managementPlan.sowing_date_precision,
    approximate_age: managementPlan.approximate_age,
    harvest_date: toDateString(cropManagementPlan.harvest_date),
    termination_date: toDateString(cropManagementPlan.termination_date),
    seed_supplier: managementPlan.seed_supplier,
    organic: managementPlan.organic,
    treated: managementPlan.treated,
    genetically_engineered: managementPlan.genetically_engineered,
    searched: managementPlan.searched,
    nursery,
    final,
  };
};

const findFarmCrop = (
  farmCrops: FarmCropRow[],
  { farm_id, crop_id }: CropVarietyRow,
): FarmCropRow =>
  farmCrops.find((farmCrop) => farmCrop.farm_id === farm_id && farmCrop.crop_id === crop_id)!;

export const mapManagementPlansToPlantings = (
  managementPlans: ManagementPlanRow[],
  farmCrops: FarmCropRow[],
  today: string,
): Planting[] =>
  managementPlans.map((managementPlan) =>
    mapManagementPlanToPlanting(
      managementPlan,
      findFarmCrop(farmCrops, managementPlan.crop_variety),
      today,
    ),
  );
