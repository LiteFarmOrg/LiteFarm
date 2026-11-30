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

import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { getCrops } from '../saga';
import { cropsSelector } from '../cropSlice';
import styles from './proto.module.scss';
import i18n from '../../locales/i18n';
import { useGetLocationsQuery } from '../../store/api/locationApi';
import type { ProtoFarmCrop, PlantingStatus } from '../../store/api/cropPlanProtoApi';

export const BASE = '/proto/crops';

export { styles };

export const Undecided = ({ children }: { children: ReactNode }) => (
  <span data-undecided className={styles.undecided}>
    Undecided: {children}
  </span>
);

export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className={styles.back}>
    ‹ {children}
  </Link>
);

export const StatusTag = ({ status }: { status: PlantingStatus | 'COMPLETED' }) => (
  <span className={clsx(styles.status, styles[status])}>
    {status.charAt(0) + status.slice(1).toLowerCase()}
  </span>
);

export const DEFAULT_CROP_PHOTO = '/crop-images/default.jpg';

export const CropPhoto = ({ src, className }: { src?: string | null; className?: string }) => (
  <img
    src={src || DEFAULT_CROP_PHOTO}
    alt=""
    className={className}
    onError={(event) => {
      const image = event.currentTarget;
      image.onerror = null;
      image.src = DEFAULT_CROP_PHOTO;
    }}
  />
);

export const CropThumb = ({ src, name }: { src?: string | null; name: string }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={styles.thumb}>{name.trim().charAt(0).toUpperCase()}</span>;
  }
  return <img src={src} alt="" className={styles.thumb} onError={() => setFailed(true)} />;
};

export interface CatalogueCrop {
  crop_id: number;
  crop_translation_key: string;
  crop_group: string | null;
  crop_photo_url: string | null;
  lifecycle: 'ANNUAL' | 'PERENNIAL' | null;
  harvest_days: number | null;
  can_be_cover_crop: boolean | null;
  farm_id: string | null;
  deleted: boolean;
}

export const useCatalogue = () => {
  const dispatch = useDispatch();
  useEffect(() => {
    dispatch(getCrops());
  }, []);
  return useSelector(cropsSelector) as CatalogueCrop[];
};

export const photoOf = (farmCrop: ProtoFarmCrop, catalogue: CatalogueCrop[]) =>
  farmCrop.photo_url ?? catalogue.find((crop) => crop.crop_id === farmCrop.crop_id)?.crop_photo_url;

export const lifecycleText = (lifecycle: string | null) =>
  lifecycle ? lifecycle.charAt(0) + lifecycle.slice(1).toLowerCase() : 'No lifecycle';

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
