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

import { CSSProperties, ReactNode, useMemo } from 'react';
import { Link } from 'react-router-dom';
import i18n from '../../locales/i18n';
import { useGetLocationsQuery } from '../../store/api/locationApi';
import type { ProtoFarmCrop, PlantingStatus } from '../../store/api/cropPlanProtoApi';

export const BASE = '/proto/crops';

export const page: CSSProperties = {
  maxWidth: 480,
  margin: '0 auto',
  padding: 24,
  fontFamily: 'sans-serif',
  fontSize: 14,
  color: '#222',
};

export const card: CSSProperties = {
  background: '#f0f1f3',
  borderRadius: 8,
  padding: 12,
  marginBottom: 8,
};

export const primaryButton: CSSProperties = {
  width: '100%',
  padding: 12,
  background: '#ffd05b',
  border: 'none',
  borderRadius: 8,
  fontWeight: 600,
  fontSize: 15,
  cursor: 'pointer',
  margin: '8px 0',
};

export const secondaryButton: CSSProperties = {
  padding: '8px 12px',
  background: '#f0f1f3',
  border: '1px solid #ccc',
  borderRadius: 8,
  cursor: 'pointer',
};

export const label: CSSProperties = { display: 'block', marginTop: 14, marginBottom: 4, color: '#555' };

export const input: CSSProperties = {
  width: '100%',
  padding: 8,
  borderRadius: 6,
  border: '1px solid #ccc',
  boxSizing: 'border-box',
};

export const Undecided = ({ children }: { children: ReactNode }) => (
  <span
    data-undecided
    style={{
      display: 'inline-block',
      background: '#fff3a0',
      border: '1px solid #e0c200',
      color: '#5a4a00',
      borderRadius: 4,
      padding: '1px 6px',
      fontSize: 11,
      margin: '2px 0',
    }}
  >
    Undecided: {children}
  </span>
);

export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} style={{ color: '#667', textDecoration: 'none' }}>
    ‹ {children}
  </Link>
);

const STATUS_COLOURS: Record<PlantingStatus, string> = {
  PLANNED: '#a35f00',
  ACTIVE: '#2f7a4f',
  HARVESTED: '#7a7f8a',
  ABANDONED: '#b3261e',
};

export const StatusTag = ({ status }: { status: PlantingStatus }) => (
  <span
    style={{
      background: STATUS_COLOURS[status],
      color: 'white',
      fontSize: 11,
      fontWeight: 700,
      padding: '2px 6px',
      borderRadius: 3,
    }}
  >
    {status.charAt(0) + status.slice(1).toLowerCase()}
  </span>
);

export const cropName = (farmCrop?: Pick<ProtoFarmCrop, 'name_override' | 'crop_translation_key'>) =>
  farmCrop
    ? (farmCrop.name_override ?? i18n.t(`crop:${farmCrop.crop_translation_key}`))
    : '';

export const varietyName = (farmCrop: ProtoFarmCrop | undefined, variety_id: string | null) =>
  variety_id === null
    ? 'No variety'
    : (farmCrop?.varieties.find((variety) => variety.id === variety_id)?.name ?? 'Unknown variety');

export const today = () => new Date().toLocaleDateString('en-CA');

export const addDays = (date: string, days: number) => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().split('T')[0];
};

export const formatDate = (date: string | null | undefined) => {
  if (!date) {
    return '—';
  }
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

const CROPLAND_TYPES = ['field', 'garden', 'greenhouse', 'buffer_zone', 'bed'];

export interface ProtoLocation {
  location_id: string;
  name: string;
}

export const useCroplandLocations = () => {
  const { data } = useGetLocationsQuery();
  return useMemo(() => {
    const all = (data ?? []) as unknown as Record<string, unknown>[];
    const cropland = all
      .filter((location) => CROPLAND_TYPES.some((type) => location[type]))
      .map((location) => ({
        location_id: location.location_id as string,
        name: location.name as string,
      }));
    const names = new Map(cropland.map((location) => [location.location_id, location.name]));
    return { cropland, nameOf: (id: string | null | undefined) => (id ? (names.get(id) ?? id) : 'no location') };
  }, [data]);
};

export const errorText = (error: unknown) => {
  const data = (error as { data?: unknown })?.data;
  if (typeof data === 'string') {
    return data;
  }
  if (data && typeof data === 'object' && 'error' in data) {
    return String((data as { error: unknown }).error);
  }
  return JSON.stringify(error);
};
