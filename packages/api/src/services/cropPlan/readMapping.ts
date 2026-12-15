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

import { getNurseryAndFinal, PlantingManagementPlanGraph } from './locations.js';
import { getPlantingStatus } from './status.js';
import type { CropLifecycleType, IsTreated } from '../../models/types.js';
import { StartingFrom } from './types.js';
import type {
  DateValue,
  FarmCrop,
  FarmCropDetails,
  Planting,
  SowingDatePrecision,
  Variety,
} from './types.js';
import { toDateString } from '../../util/date.js';

export interface CropVarietyRecord {
  crop_variety_id: string;
  farm_id: string;
  crop_id: number;
  crop_variety_name: string;
  harvest_days: number | null;
  crop_variety_photo_url: string;
  represents_crop: boolean;
}

export interface FarmCropRecord {
  id: number;
  farm_id: string;
  crop_id: number;
  lifecycle: CropLifecycleType;
  can_be_cover_crop: boolean;
  days_to_harvest: number | null;
  hs_code_id: string | null;
  archived_at: Date | null;
}

export interface CropRecord {
  crop_id: number;
  hs_code_id: string | null;
  crop_translation_key: string;
  crop_photo_url: string;
  needs_transplant: boolean | null;
  transplant_days: number | null;
  farm_id: string | null;
  crop_genus: string | null;
  crop_specie: string | null;
  crop_group: string | null;
}

export interface FarmCropWithCrop extends FarmCropRecord {
  crop: CropRecord;
}

export interface ManagementPlanGraph {
  management_plan_id: number;
  name: string | null;
  start_date: DateValue;
  complete_date: DateValue;
  abandon_date: DateValue;
  sowing_date_precision: SowingDatePrecision;
  approximate_age: string | null;
  seed_supplier: string | null;
  organic: boolean | null;
  treated: IsTreated | null;
  genetically_engineered: boolean | null;
  searched: boolean | null;
  crop_variety: CropVarietyRecord;
  crop_management_plan: {
    already_in_ground: boolean;
    is_seed: boolean | null;
    needs_transplant: boolean;
    for_cover: boolean | null;
    seed_date: DateValue;
    plant_date: DateValue;
    harvest_date: DateValue;
    termination_date: DateValue;
    planting_management_plans: PlantingManagementPlanGraph[];
  };
}

const getStartingFrom = ({
  is_seed,
  needs_transplant,
}: ManagementPlanGraph['crop_management_plan']): StartingFrom => {
  if (is_seed === false) {
    return StartingFrom.SEEDLING;
  }
  if (is_seed === null) {
    return StartingFrom.NOT_SURE;
  }
  return needs_transplant ? StartingFrom.SEED_TRANSPLANT : StartingFrom.DIRECT_SEED;
};

export const mapCropVarietyToVariety = (cropVariety: CropVarietyRecord): Variety | null => {
  if (cropVariety.represents_crop) {
    return null;
  }
  return {
    id: cropVariety.crop_variety_id,
    name: cropVariety.crop_variety_name,
    days_to_harvest: cropVariety.harvest_days,
    photo_url: cropVariety.crop_variety_photo_url,
  };
};

export const formatFarmCrop = (
  farmCrop: FarmCropWithCrop,
  cropVarieties: CropVarietyRecord[] = [],
): FarmCrop => ({
  id: farmCrop.id,
  crop_id: farmCrop.crop_id,
  crop_translation_key: farmCrop.crop.crop_translation_key,
  crop_photo_url: farmCrop.crop.crop_photo_url,
  lifecycle: farmCrop.lifecycle,
  can_be_cover_crop: farmCrop.can_be_cover_crop,
  days_to_harvest: farmCrop.days_to_harvest,
  hs_code_id: farmCrop.hs_code_id,
  needs_transplant: farmCrop.crop.needs_transplant,
  transplant_days: farmCrop.crop.transplant_days,
  archived_at: farmCrop.archived_at?.toISOString() ?? null,
  varieties: cropVarieties
    .map(mapCropVarietyToVariety)
    .filter((variety): variety is Variety => variety !== null),
});

export const formatFarmCropDetails = (
  farmCrop: FarmCropWithCrop,
  cropVarieties: CropVarietyRecord[] = [],
): FarmCropDetails => ({
  ...formatFarmCrop(farmCrop, cropVarieties),
  custom: farmCrop.crop.farm_id === farmCrop.farm_id,
  genus: farmCrop.crop.crop_genus,
  species: farmCrop.crop.crop_specie,
  crop_group: farmCrop.crop.crop_group,
});

const mapManagementPlanToPlanting = (
  managementPlan: ManagementPlanGraph,
  farmCrop: FarmCropWithCrop,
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
  farmCrops: FarmCropWithCrop[],
  { farm_id, crop_id }: CropVarietyRecord,
): FarmCropWithCrop =>
  farmCrops.find((farmCrop) => farmCrop.farm_id === farm_id && farmCrop.crop_id === crop_id)!;

export const mapManagementPlansToPlantings = (
  managementPlans: ManagementPlanGraph[],
  farmCrops: FarmCropWithCrop[],
  today: string,
): Planting[] =>
  managementPlans.map((managementPlan) =>
    mapManagementPlanToPlanting(
      managementPlan,
      findFarmCrop(farmCrops, managementPlan.crop_variety),
      today,
    ),
  );
