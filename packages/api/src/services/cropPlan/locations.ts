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

import type { Pin, PlantingLocation } from './types.js';

type DateValue = Date | null | undefined;

export interface TransplantTaskRow {
  task: {
    complete_date: DateValue;
  } | null;
}

export interface PlantingManagementPlanRow {
  is_final_planting_management_plan: boolean | null;
  location_id: string | null;
  pin_coordinate: Pin | null;
  share_percent: number | null;
  share_set_by_user: boolean;
  transplant_task?: TransplantTaskRow | null;
}

export interface NurseryAndFinal {
  nursery: PlantingLocation | null;
  final: PlantingLocation;
}

enum LocationRole {
  NURSERY = 'NURSERY',
  FINAL = 'FINAL',
}

const EMPTY_SHARE_PERCENT: Record<LocationRole, number> = {
  [LocationRole.NURSERY]: 0,
  [LocationRole.FINAL]: 100,
};

const mapPlantingManagementPlanToLocation = (
  row: PlantingManagementPlanRow,
  role: LocationRole,
): PlantingLocation => ({
  location_id: row.location_id,
  share_percent: row.share_percent ?? EMPTY_SHARE_PERCENT[role],
  share_set_by_user: row.share_percent === null ? false : row.share_set_by_user,
  pin: row.pin_coordinate,
});

const getCompletedTransplantDate = (row: PlantingManagementPlanRow): Date | null =>
  row.transplant_task?.task?.complete_date ?? null;

const getFinalRow = (rows: PlantingManagementPlanRow[]): PlantingManagementPlanRow => {
  const completedTransplants = rows
    .map((row) => ({ row, date: getCompletedTransplantDate(row) }))
    .filter((transplant): transplant is { row: PlantingManagementPlanRow; date: Date } =>
      Boolean(transplant.date),
    )
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  return (
    completedTransplants[0]?.row ??
    rows.find((row) => row.is_final_planting_management_plan === true)!
  );
};

export const getNurseryAndFinal = (rows: PlantingManagementPlanRow[]): NurseryAndFinal => {
  const nurseryRow = rows.find((row) => row.is_final_planting_management_plan === false);
  return {
    nursery: nurseryRow
      ? mapPlantingManagementPlanToLocation(nurseryRow, LocationRole.NURSERY)
      : null,
    final: mapPlantingManagementPlanToLocation(getFinalRow(rows), LocationRole.FINAL),
  };
};
