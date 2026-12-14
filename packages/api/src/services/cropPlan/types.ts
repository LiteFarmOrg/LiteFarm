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

import type { CropLifecycleType, IsTreated } from '../../models/types.js';

export type DateValue = Date | null | undefined;

export enum PlantingStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  HARVESTED = 'HARVESTED',
  ABANDONED = 'ABANDONED',
}

export enum StartingFrom {
  DIRECT_SEED = 'DIRECT_SEED',
  SEED_TRANSPLANT = 'SEED_TRANSPLANT',
  SEEDLING = 'SEEDLING',
  NOT_SURE = 'NOT_SURE',
}

export enum SowingDatePrecision {
  DAY = 'DAY',
  MONTH = 'MONTH',
}

export interface Pin {
  lat: number;
  lng: number;
}

export interface PlantingLocation {
  location_id: string | null;
  share_percent: number;
  pin: Pin | null;
}

export interface Variety {
  id: string;
  name: string | null;
  days_to_harvest: number | null;
}

export interface FarmCrop {
  id: number;
  crop_id: number;
  crop_translation_key: string;
  crop_photo_url: string;
  lifecycle: CropLifecycleType;
  can_be_cover_crop: boolean;
  days_to_harvest: number | null;
  hs_code_id: string | null;
  needs_transplant: boolean | null;
  transplant_days: number | null;
  archived: boolean;
  archived_at: string | null;
  varieties: Variety[];
}

export interface PlantingCounts {
  active: number;
  planned: number;
  past: number;
  needs_update: number;
}

export type FarmCropWithCounts = FarmCrop & { counts: PlantingCounts };

export interface FarmCropDetails extends FarmCrop {
  custom: boolean;
  genus: string | null;
  species: string | null;
  crop_group: string | null;
}

export interface Planting {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  cover_crop: boolean;
  starting_from: StartingFrom;
  sowing_date: string | null;
  planting_date: string | null;
  sowing_date_precision: SowingDatePrecision;
  approximate_age: string | null;
  harvest_date: string | null;
  termination_date: string | null;
  seed_supplier: string | null;
  organic: boolean | null;
  treated: IsTreated | null;
  genetically_engineered: boolean | null;
  searched: boolean | null;
  nursery: PlantingLocation | null;
  final: PlantingLocation;
}
