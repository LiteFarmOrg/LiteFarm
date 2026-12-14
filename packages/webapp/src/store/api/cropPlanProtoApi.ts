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

import { api } from './apiSlice';

export type PlantingStatus = 'PLANNED' | 'ACTIVE' | 'HARVESTED' | 'ABANDONED';
export type StartingFrom = 'DIRECT_SEED' | 'SEED_TRANSPLANT' | 'SEEDLING';
export type LogStartingFrom = StartingFrom | 'NOT_SURE';

export interface ProtoVariety {
  id: string;
  name: string | null;
  days_to_harvest: number | null;
  photo_url: string | null;
}

export interface ProtoFarmCrop {
  id: number;
  crop_id: number;
  crop_translation_key: string;
  lifecycle: 'ANNUAL' | 'PERENNIAL' | null;
  can_be_cover_crop: boolean;
  days_to_harvest: number | null;
  needs_transplant: boolean | null;
  transplant_days: number | null;
  archived: boolean;
  archived_at: string | null;
  crop_photo_url: string;
  custom: boolean;
  crop_genus: string | null;
  crop_specie: string | null;
  crop_group: string | null;
  varieties: ProtoVariety[];
  counts: { active: number; planned: number; past: number; needs_update: number };
  hs_code_id: string | null;
}

export interface ProtoPlantingLocation {
  location_id: string | null;
  share_percent: number | null;
}

export interface ProtoPlantingTask {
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

export interface ProtoPlanting {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  cover_crop: boolean;
  sowing_date: string | null;
  planting_date: string | null;
  sowing_date_precision: 'DAY' | 'MONTH';
  approximate_age: string | null;
  harvest_date: string | null;
  termination_date: string | null;
  transplant_date: string | null;
  starting_from: LogStartingFrom;
  nursery: ProtoPlantingLocation | null;
  final: ProtoPlantingLocation;
  planted_together_with: number[];
  tasks: ProtoPlantingTask[];
  needs_update: NeedsUpdateStage | null;
}

export type NeedsUpdateStage = 'PLANT_TASK' | 'TRANSPLANT_TASK' | 'HARVEST_TASK';

export interface FarmCropBody {
  crop_id?: number;
  new_crop?: {
    crop_common_name: string;
    crop_group?: string | null;
    crop_photo_url?: string | null;
  };
  lifecycle?: 'ANNUAL' | 'PERENNIAL' | null;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
}

export interface FarmCropEdit {
  archived?: boolean;
  lifecycle?: 'ANNUAL' | 'PERENNIAL' | null;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  hs_code_id?: string | null;
  crop?: {
    crop_common_name?: string;
    crop_photo_url?: string | null;
    crop_genus?: string | null;
    crop_specie?: string | null;
    crop_group?: string | null;
  };
}

export interface PlantingBody {
  farm_crop_id: number;
  variety_ids: (string | null)[];
  starting_from: StartingFrom;
  cover_crop?: boolean;
  sowing_date?: string;
  planting_date?: string;
  transplant_date?: string | null;
  harvest_date?: string | null;
  termination_date?: string | null;
  nursery?: { location_id: string } | null;
  final: { location_id: string; share_percent?: number | null };
  final_overrides?: {
    variety_id: string | null;
    location_id: string;
    share_percent?: number | null;
  }[];
}

export interface LogBody {
  farm_crop_id: number;
  variety_ids: (string | null)[];
  starting_from: LogStartingFrom;
  sowing_date?: string | null;
  planting_date?: string | null;
  sowing_date_precision: 'DAY' | 'MONTH';
  approximate_age: string | null;
  location_id: string;
  harvested_on: string | null;
  amount: number | null;
  next_harvest_date?: string | null;
  other_location_ids?: string[];
}

export interface OccupancyPlanting {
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
  plantings: OccupancyPlanting[];
}

export type LocationRole = 'NURSERY' | 'FINAL';

export interface LocationRecordPlanting {
  id: number;
  farm_crop_id: number;
  variety_id: string | null;
  name: string | null;
  status: PlantingStatus;
  role: LocationRole;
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
  role: LocationRole;
  sowing_date: string | null;
}

export interface LocationRecord {
  location_id: string;
  plantings: LocationRecordPlanting[];
  needs_update: LocationRecordNeedsUpdate[];
  past: LocationRecordPast[];
}

export interface LocationDetails {
  organic_status: 'Organic' | 'Non-Organic' | 'Transitional' | null;
  transition_date: string | null;
  has_organic_status: boolean;
  notes: string | null;
  irrigation_type_id: number | null;
  irrigation_types: { id: number; name: string; custom: boolean }[];
}

export interface MarkPlantingBody {
  plant_task?: { complete_date: string };
  transplant_task?: { complete_date: string; location_id?: string };
  harvest?: {
    task_id: number | null;
    date: string;
    amount: number | null;
    last_harvest: boolean;
    next_harvest_date: string | null;
  };
}

export interface PlantingEdit {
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

export type PlantingMethodType =
  | 'ROW_METHOD'
  | 'BED_METHOD'
  | 'BROADCAST_METHOD'
  | 'CONTAINER_METHOD';

export interface PlantingDetails {
  method: {
    type: PlantingMethodType | null;
    values: Record<string, number | string | boolean | null>;
  };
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

export type PlantingDetailsEdit = Partial<
  Omit<
    PlantingDetails,
    'method' | 'location_area_m2' | 'average_seed_weight' | 'yield_per_plant' | 'harvest_task_due'
  >
> & {
  method?: {
    type: PlantingMethodType | null;
    values?: Record<string, number | string | boolean | null>;
  };
};

export type PlanAheadType =
  | 'FIELD_WORK_TASK'
  | 'SOIL_AMENDMENT_TASK'
  | 'IRRIGATION_TASK'
  | 'HARVEST_TASK';

export interface PlanAheadOptions {
  field_work_types: { id: number; name: string }[];
  irrigation_types: { id: number; name: string; measuring_type: string; custom: boolean }[];
  soil_amendment_methods: { id: number; key: string }[];
  soil_amendment_purposes: { id: number; key: string }[];
  soil_amendment_products: { id: number; name: string }[];
}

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

export type CompleteTaskPath =
  | 'plant_task'
  | 'transplant_task'
  | 'harvest_task'
  | 'field_work_task';

export const cropPlanProtoApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFarmCrops: build.query<ProtoFarmCrop[], void>({
      query: () => '/farm_crop',
      providesTags: ['FarmCrops'],
    }),
    addFarmCrop: build.mutation<ProtoFarmCrop, FarmCropBody>({
      query: (body) => ({ url: '/farm_crop', method: 'POST', body }),
      invalidatesTags: ['FarmCrops'],
    }),
    addVariety: build.mutation<
      ProtoVariety,
      {
        farm_crop_id: number;
        name: string;
        days_to_harvest?: number | null;
        photo_url?: string | null;
      }
    >({
      query: ({ farm_crop_id, ...body }) => ({
        url: `/farm_crop/${farm_crop_id}/variety`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['FarmCrops'],
    }),
    getPlantings: build.query<ProtoPlanting[], number>({
      query: (farm_crop_id) => `/planting?farm_crop_id=${farm_crop_id}`,
      providesTags: ['Plantings'],
    }),
    getPlanting: build.query<ProtoPlanting, number>({
      query: (id) => `/planting/${id}`,
      providesTags: ['Plantings'],
    }),
    getOccupancy: build.query<LocationOccupancy[], { from: string; to: string | null }>({
      query: ({ from, to }) => `/planting/occupancy?from=${from}${to ? `&to=${to}` : ''}`,
      providesTags: ['Plantings'],
    }),
    getLocationRecord: build.query<LocationRecord, string>({
      query: (location_id) => `/planting/location/${location_id}`,
      providesTags: ['Plantings'],
    }),
    getLocationDetails: build.query<LocationDetails, string>({
      query: (location_id) => `/planting/location/${location_id}/details`,
      providesTags: ['Plantings'],
    }),
    setLocationDetails: build.mutation<
      LocationDetails,
      {
        location_id: string;
        organic_status?: string;
        transition_date?: string;
        notes?: string | null;
        irrigation_type_id?: number | null;
      }
    >({
      query: ({ location_id, ...body }) => ({
        url: `/planting/location/${location_id}/details`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Plantings'],
    }),
    setLocationShares: build.mutation<
      LocationRecord,
      {
        location_id: string;
        shares: { id: number; role: LocationRole; share_percent: number }[];
      }
    >({
      query: ({ location_id, shares }) => ({
        url: `/planting/location/${location_id}/shares`,
        method: 'PATCH',
        body: { shares },
      }),
      invalidatesTags: ['Plantings'],
    }),
    addPlantings: build.mutation<ProtoPlanting[], PlantingBody>({
      query: (body) => ({ url: '/planting', method: 'POST', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    logPlantings: build.mutation<ProtoPlanting[], LogBody>({
      query: (body) => ({ url: '/planting/log', method: 'POST', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    setSeedlingLocation: build.mutation<ProtoPlanting, { id: number; location_id: string | null }>({
      query: ({ id, location_id }) => ({
        url: `/planting/${id}/seedling_location`,
        method: 'PATCH',
        body: { location_id },
      }),
      invalidatesTags: ['Plantings'],
    }),
    abandonPlanting: build.mutation<
      ProtoPlanting,
      { id: number; abandon_date: string; abandon_reason: string | null }
    >({
      query: ({ id, ...body }) => ({ url: `/planting/${id}/abandon`, method: 'PATCH', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    editFarmCrop: build.mutation<ProtoFarmCrop, { id: number } & FarmCropEdit>({
      query: ({ id, ...body }) => ({
        url: `/farm_crop/${id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['FarmCrops'],
    }),
    deleteFarmCrop: build.mutation<void, number>({
      query: (id) => ({ url: `/farm_crop/${id}`, method: 'DELETE' }),
      invalidatesTags: ['FarmCrops', 'Plantings'],
    }),
    editVariety: build.mutation<
      ProtoVariety,
      { farm_crop_id: number; variety_id: string; name?: string; photo_url?: string | null }
    >({
      query: ({ farm_crop_id, variety_id, ...body }) => ({
        url: `/farm_crop/${farm_crop_id}/variety/${variety_id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['FarmCrops', 'Plantings'],
    }),
    deleteVariety: build.mutation<
      { plantings: number; sale_lines: number; expense_allocations: number },
      { farm_crop_id: number; variety_id: string }
    >({
      query: ({ farm_crop_id, variety_id }) => ({
        url: `/farm_crop/${farm_crop_id}/variety/${variety_id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['FarmCrops', 'Plantings'],
    }),
    logHarvest: build.mutation<
      ProtoPlanting,
      {
        id: number;
        date: string;
        amount: number | null;
        last_harvest: boolean;
        next_harvest_date?: string | null;
      }
    >({
      query: ({ id, ...body }) => ({ url: `/planting/${id}/harvest`, method: 'POST', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    markPlanting: build.mutation<ProtoPlanting, { id: number } & MarkPlantingBody>({
      query: ({ id, ...body }) => ({ url: `/planting/${id}/mark`, method: 'POST', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    editPlanting: build.mutation<ProtoPlanting, { id: number } & PlantingEdit>({
      query: ({ id, ...body }) => ({ url: `/planting/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    deletePlanting: build.mutation<{ id: number; farm_crop_id: number }, number>({
      query: (id) => ({ url: `/planting/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
    getPlantingDetails: build.query<PlantingDetails, number>({
      query: (id) => `/planting/${id}/details`,
      providesTags: ['Plantings'],
    }),
    setPlantingDetails: build.mutation<PlantingDetails, { id: number } & PlantingDetailsEdit>({
      query: ({ id, ...body }) => ({ url: `/planting/${id}/details`, method: 'PATCH', body }),
      invalidatesTags: ['Plantings'],
    }),
    getPlanAheadOptions: build.query<PlanAheadOptions, void>({
      query: () => '/planting/task_options',
    }),
    addPlanAheadTask: build.mutation<unknown, { id: number } & PlanAheadBody>({
      query: ({ id, ...body }) => ({ url: `/planting/${id}/task`, method: 'POST', body }),
      invalidatesTags: ['Plantings'],
    }),
    completeTask: build.mutation<
      unknown,
      { path: CompleteTaskPath; task_id: number; body: object }
    >({
      query: ({ path, task_id, body }) => ({
        url: `/task/complete/${path}/${task_id}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Plantings', 'FarmCrops'],
    }),
  }),
});

export const {
  useGetFarmCropsQuery,
  useAddFarmCropMutation,
  useAddVarietyMutation,
  useGetPlantingsQuery,
  useGetPlantingQuery,
  useGetOccupancyQuery,
  useGetLocationRecordQuery,
  useSetLocationSharesMutation,
  useGetLocationDetailsQuery,
  useSetLocationDetailsMutation,
  useAddPlantingsMutation,
  useLogPlantingsMutation,
  useAbandonPlantingMutation,
  useSetSeedlingLocationMutation,
  useCompleteTaskMutation,
  useEditFarmCropMutation,
  useEditVarietyMutation,
  useDeleteFarmCropMutation,
  useDeleteVarietyMutation,
  useLogHarvestMutation,
  useMarkPlantingMutation,
  useGetPlanAheadOptionsQuery,
  useAddPlanAheadTaskMutation,
  useEditPlantingMutation,
  useDeletePlantingMutation,
  useGetPlantingDetailsQuery,
  useSetPlantingDetailsMutation,
} = cropPlanProtoApi;
