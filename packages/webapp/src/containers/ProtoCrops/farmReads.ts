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

import { useMemo } from 'react';
import {
  FarmPlanting,
  LocationDetails,
  LocationOccupancy,
  LocationRecord,
  LocationRole,
  useGetFarmLocationDetailsQuery,
  useGetFarmPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import { today } from './common';

const NEG = '0000-01-01';
const POS = '9999-12-31';

const startOf = (planting: FarmPlanting) =>
  planting.starting_from === 'SEEDLING'
    ? planting.planting_date
    : planting.starting_from === 'NOT_SURE'
      ? (planting.sowing_date ?? planting.planting_date)
      : planting.sowing_date;

const spanOf = (planting: FarmPlanting, now: string): [string, string] => {
  const start =
    planting.starting_from === 'SEED_TRANSPLANT' ? planting.transplant_date : startOf(planting);
  let end = planting.cover_crop ? planting.termination_date : planting.harvest_date;
  if (planting.status === 'ACTIVE' && end && end < now) {
    end = null;
  }
  return [start?.slice(0, 10) ?? NEG, end?.slice(0, 10) ?? POS];
};

const nurserySpanOf = (planting: FarmPlanting, now: string): [string, string] => {
  let end = planting.transplant_date;
  if (planting.status === 'ACTIVE' && end && end < now) {
    end = null;
  }
  return [planting.sowing_date?.slice(0, 10) ?? NEG, end?.slice(0, 10) ?? POS];
};

const isTransplanted = (planting: FarmPlanting) =>
  planting.tasks.some((task) => task.type === 'TRANSPLANT_TASK' && task.completed);

interface LiveRow {
  planting: FarmPlanting;
  role: LocationRole;
  location_id: string;
  share: number;
  s: string;
  e: string;
}

const getLiveRows = (plantings: FarmPlanting[], now: string): LiveRow[] =>
  plantings
    .filter((planting) => planting.status === 'PLANNED' || planting.status === 'ACTIVE')
    .filter((planting) => !planting.needs_update)
    .flatMap((planting) => {
      const rows: LiveRow[] = [];
      if (planting.final.location_id) {
        const [s, e] = spanOf(planting, now);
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
        const [s, e] = nurserySpanOf(planting, now);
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

const getOccupancy = (
  plantings: FarmPlanting[],
  from: string,
  to: string | null,
): LocationOccupancy[] => {
  const windowEnd = to ?? POS;
  const byLocation = new Map<string, LiveRow[]>();
  for (const row of getLiveRows(plantings, today())) {
    if (row.role === 'NURSERY' && row.share === 0) {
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

const getLocationRecord = (plantings: FarmPlanting[], location_id: string): LocationRecord => {
  const growing = getLiveRows(plantings, today())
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
  const needs_update = plantings
    .filter((planting) => planting.needs_update)
    .flatMap((planting) => {
      const role: LocationRole | null =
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
  const past = plantings
    .filter(
      (planting) =>
        (planting.status === 'HARVESTED' || planting.status === 'ABANDONED') &&
        planting.final.location_id === location_id,
    )
    .map((planting) => ({
      id: planting.id,
      farm_crop_id: planting.farm_crop_id,
      variety_id: planting.variety_id,
      name: planting.name,
      status: planting.status,
      ended: planting.ended,
      sowing_date: startOf(planting),
    }))
    .sort((a, b) => (b.ended ?? b.sowing_date ?? '').localeCompare(a.ended ?? a.sowing_date ?? ''));
  return { location_id, plantings: growing, needs_update, past };
};

export const usePlantings = (farm_crop_id: number) => {
  const { data, isLoading, isFetching } = useGetFarmPlantingsQuery();
  const plantings = useMemo(
    () => data?.filter((planting) => planting.farm_crop_id === farm_crop_id),
    [data, farm_crop_id],
  );
  return { data: plantings, isLoading, isFetching };
};

export const usePlanting = (id: number | null | undefined) => {
  const { data, isLoading, isFetching, refetch } = useGetFarmPlantingsQuery();
  return {
    data: id ? data?.find((planting) => planting.id === id) : undefined,
    isLoading,
    isFetching,
    refetch,
  };
};

export const useOccupancy = (
  { from, to }: { from: string; to: string | null },
  { skip = false }: { skip?: boolean } = {},
) => {
  const { data } = useGetFarmPlantingsQuery();
  const occupancy = useMemo(
    () => (skip || !data ? undefined : getOccupancy(data, from, to)),
    [data, from, to, skip],
  );
  return { data: occupancy };
};

export const useLocationRecord = (location_id: string) => {
  const { data, isLoading } = useGetFarmPlantingsQuery();
  const record = useMemo(
    () => (data ? getLocationRecord(data, location_id) : undefined),
    [data, location_id],
  );
  return { data: record, isLoading };
};

export const useLocationDetails = (location_id: string) => {
  const { data } = useGetFarmLocationDetailsQuery();
  const location = data?.locations[location_id];
  const details: LocationDetails | undefined = location
    ? { ...location, irrigation_types: data.irrigation_types }
    : undefined;
  return { data: details };
};
