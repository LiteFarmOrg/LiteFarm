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

import type { DateValue, Pin, PlantingLocation } from './types.js';

export interface TransplantTaskGraph {
  task: {
    complete_date: DateValue;
  } | null;
}

export interface PlantingManagementPlanGraph {
  is_final_planting_management_plan: boolean | null;
  location_id: string | null;
  pin_coordinate: Pin | null;
  share_percent: number | null;
  transplant_task?: TransplantTaskGraph | null;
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
  row: PlantingManagementPlanGraph,
  role: LocationRole,
): PlantingLocation => ({
  location_id: row.location_id,
  share_percent: row.share_percent ?? EMPTY_SHARE_PERCENT[role],
  pin: row.pin_coordinate,
});

const getCompletedTransplantDate = (row: PlantingManagementPlanGraph): Date | null =>
  row.transplant_task?.task?.complete_date ?? null;

const isMove = (row: PlantingManagementPlanGraph): boolean =>
  row.is_final_planting_management_plan === null;

const getFinalRow = (rows: PlantingManagementPlanGraph[]): PlantingManagementPlanGraph => {
  const completedTransplants = rows
    .map((row) => ({ row, date: getCompletedTransplantDate(row) }))
    .filter((transplant): transplant is { row: PlantingManagementPlanGraph; date: Date } =>
      Boolean(transplant.date),
    )
    .sort(
      (a, b) =>
        b.date.getTime() - a.date.getTime() || Number(isMove(b.row)) - Number(isMove(a.row)),
    );
  return (
    completedTransplants[0]?.row ??
    rows.find((row) => row.is_final_planting_management_plan === true)!
  );
};

export const getNurseryAndFinal = (rows: PlantingManagementPlanGraph[]): NurseryAndFinal => {
  const nurseryRow = rows.find((row) => row.is_final_planting_management_plan === false);
  return {
    nursery: nurseryRow
      ? mapPlantingManagementPlanToLocation(nurseryRow, LocationRole.NURSERY)
      : null,
    final: mapPlantingManagementPlanToLocation(getFinalRow(rows), LocationRole.FINAL),
  };
};
