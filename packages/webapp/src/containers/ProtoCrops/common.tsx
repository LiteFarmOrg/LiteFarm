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

import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { getCrops } from '../saga';
import { uploadImage } from '../ImagePickerWrapper/saga';
import { cropsSelector } from '../cropSlice';
import styles from './proto.module.scss';
import i18n from '../../locales/i18n';
import { useGetLocationsQuery } from '../../store/api/locationApi';
import { useIsOffline } from '../hooks/useOfflineDetector/useIsOffline';
import type {
  ProtoFarmCrop,
  ProtoPlantingTask,
  PlantingStatus,
} from '../../store/api/cropPlanProtoApi';

export const BASE = '/proto/crops';

export { styles };

export const ForUx = ({ children }: { children: ReactNode }) => (
  <span data-for-ux className={styles.undecided}>
    <b>For UX:</b> {children}
  </span>
);

export const ForDevs = ({ children }: { children: ReactNode }) => (
  <span data-for-devs className={clsx(styles.undecided, styles.forDevs)}>
    <b>For devs:</b> {children}
  </span>
);

export const FigmaVsUx = ({ children }: { children: ReactNode }) => (
  <div data-figma-vs-ux className={styles.figmaVsUx}>
    <b>Figma vs UX prototype:</b> {children}
  </div>
);

const FIGMA_FILE = 'https://www.figma.com/design/eMffC0h3JPlWtzNttxJpil/Litefarm-Updated';
const UX_PROTOTYPE = 'https://claude.ai/artifact/Hkcmkx9ppqjejtRss73Jkq';

export const FigmaLink = ({ node, children = 'Figma' }: { node: string; children?: ReactNode }) => (
  <a href={`${FIGMA_FILE}?node-id=${node.replace(':', '-')}`} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export const UxLink = () => (
  <a href={UX_PROTOTYPE} target="_blank" rel="noreferrer">
    UX prototype
  </a>
);

export const ChevronLeft = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

export const ChevronRight = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <path d="M9 18l6-6-6-6" />
  </svg>
);

export const ChevronDown = () => (
  <svg
    className={styles.chev}
    viewBox="0 0 12 8"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
  >
    <path d="M1 1.5l5 5 5-5" />
  </svg>
);

export const CalendarIcon = ({ className }: { className?: string }) => (
  <svg
    className={className ?? styles.icon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
  >
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
  </svg>
);

export const PlusCircle = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);

export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className={styles.back}>
    <ChevronLeft />
    {children}
  </Link>
);

export type ChipStatus = PlantingStatus | 'COMPLETED' | 'NEEDS' | 'NEEDS_UPDATE';

const CHIP_TEXT: Record<ChipStatus, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  HARVESTED: 'Harvested',
  ABANDONED: 'Abandoned',
  COMPLETED: 'Completed',
  NEEDS: 'No plan',
  NEEDS_UPDATE: 'Needs update',
};

export const tagOf = (planting: {
  status: PlantingStatus;
  needs_update: string | null;
}): ChipStatus => (planting.needs_update ? 'NEEDS_UPDATE' : planting.status);

export const StatusTag = ({ status }: { status: ChipStatus }) => (
  <span className={clsx(styles.chip, styles[status])}>{CHIP_TEXT[status]}</span>
);

export const CropThumb = ({
  src,
  name,
  className,
}: {
  src?: string | null;
  name: string;
  className?: string;
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return <span className={className ?? styles.thumb}>{name.trim().charAt(0).toUpperCase()}</span>;
  }
  return (
    <img src={src} alt="" className={className ?? styles.thumb} onError={() => setFailedSrc(src)} />
  );
};

export const Sheet = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <>
    <div className={styles.scrim} onClick={onClose} />
    <div className={styles.sheet} role="dialog" aria-modal="true">
      {children}
    </div>
  </>
);

export const CtaBar = ({ info, children }: { info?: ReactNode; children: ReactNode }) => (
  <div className={styles.ctabar}>
    {info && <p className={styles.info}>{info}</p>}
    <div className={styles.ctaRow}>{children}</div>
  </div>
);

export const Seg = <T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T | null;
  options: { v: T; t: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) => (
  <div className={styles.seg} role="group">
    {options.map((option) => (
      <button
        key={option.v}
        type="button"
        aria-pressed={option.v === value}
        disabled={disabled}
        onClick={() => onChange(option.v)}
      >
        {option.t}
      </button>
    ))}
  </div>
);

export const DateInput = ({
  value,
  onChange,
  testId,
  error,
  max,
}: {
  value: string;
  onChange: (value: string) => void;
  testId?: string;
  error?: boolean;
  max?: string;
}) => (
  <div className={clsx(styles.inp, error && styles.inpErr)}>
    <CalendarIcon />
    <input
      type="date"
      value={value}
      max={max}
      onChange={(event) => onChange(event.target.value)}
      data-testid={testId}
    />
  </div>
);

export const SelectInput = ({
  value,
  onChange,
  options,
  placeholder,
  testId,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { v: string; t: string }[];
  placeholder: string;
  testId?: string;
  error?: boolean;
}) => (
  <div className={clsx(styles.inp, error && styles.inpErr)}>
    <select
      value={value}
      className={value ? undefined : styles.selectEmpty}
      onChange={(event) => onChange(event.target.value)}
      data-testid={testId}
    >
      <option value="" hidden>
        {placeholder}
      </option>
      {options.map((option) => (
        <option key={option.v} value={option.v}>
          {option.t}
        </option>
      ))}
    </select>
    <ChevronDown />
  </div>
);

type Notice = { text: string; undecided?: string; plain?: boolean } | null;
const NoticeContext = createContext<(text: string, undecided?: string, plain?: boolean) => void>(
  () => undefined,
);

export const NoticeProvider = ({
  children,
  isCompactSideMenu,
}: {
  children: ReactNode;
  isCompactSideMenu?: boolean;
}) => {
  const [notice, setNotice] = useState<Notice>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback((text: string, undecided?: string, plain?: boolean) => {
    setNotice({ text, undecided, plain });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);
  return (
    <NoticeContext.Provider value={show}>
      <div className={clsx(styles.root, isCompactSideMenu && styles.compactSideMenu)}>
        {children}
        {notice?.plain && (
          <div className={styles.toast} role="status" data-testid="toast">
            {notice.text}
          </div>
        )}
        {notice && !notice.plain && (
          <div className={styles.toast} role="status" data-testid="not-in-prototype">
            Not in prototype: {notice.text}
            {notice.undecided && (
              <span className={styles.toastUndecided}>Undecided: {notice.undecided}</span>
            )}
          </div>
        )}
      </div>
    </NoticeContext.Provider>
  );
};

export const useNotInPrototype = () => useContext(NoticeContext);

export const useToast = () => {
  const show = useContext(NoticeContext);
  return (text: string) => show(text, undefined, true);
};

export const defaultNextHarvest = (harvestDates: string[], on: string) => {
  const earlier = harvestDates.filter((date) => date < on).sort();
  const last = earlier[earlier.length - 1];
  const gap = last
    ? Math.round((Date.parse(`${on}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86400000)
    : 0;
  return addDays(on, gap > 0 ? gap : 365);
};

export interface CatalogueCrop {
  crop_id: number;
  crop_translation_key: string;
  crop_group: string | null;
  crop_photo_url: string | null;
  lifecycle: 'ANNUAL' | 'PERENNIAL' | null;
  harvest_days: number | null;
  needs_transplant: boolean | null;
  transplant_days: number | null;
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
  farmCrop.crop_photo_url ??
  catalogue.find((crop) => crop.crop_id === farmCrop.crop_id)?.crop_photo_url;

export const lifecycleText = (lifecycle: string | null) =>
  lifecycle ? lifecycle.charAt(0) + lifecycle.slice(1).toLowerCase() : 'No lifecycle';

export const daysLabel = (lifecycle: string | null | undefined) =>
  lifecycle === 'PERENNIAL' ? 'Days to first harvest' : 'Days to harvest';

export const lifeText = (farmCrop?: Pick<ProtoFarmCrop, 'lifecycle' | 'can_be_cover_crop'>) =>
  `${lifecycleText(farmCrop?.lifecycle ?? null)}${farmCrop?.can_be_cover_crop ? ' · can be a cover crop' : ''}`;

export const cropName = (farmCrop?: Pick<ProtoFarmCrop, 'crop_translation_key'>) =>
  farmCrop ? i18n.t(`crop:${farmCrop.crop_translation_key}`) : '';

export const varietyName = (farmCrop: ProtoFarmCrop | undefined, variety_id: string | null) =>
  variety_id === null
    ? 'No variety'
    : (farmCrop?.varieties.find((variety) => variety.id === variety_id)?.name ?? 'Unknown variety');

export const plantingName = (
  farmCrop: ProtoFarmCrop | undefined,
  variety_id: string | null,
  name?: string | null,
) =>
  [cropName(farmCrop), variety_id === null ? null : varietyName(farmCrop, variety_id), name]
    .filter(Boolean)
    .join(' · ');

const KG_PER: Record<string, number> = { kg: 1, lb: 0.45359237, mt: 1000, t: 1000 };
export const kgOf = (task: ProtoPlantingTask) =>
  task.harvested ? task.harvested.quantity * (KG_PER[task.harvested.unit] ?? 1) : 0;
export const kgText = (kg: number) => `${Math.round(kg).toLocaleString('en')} kg`;

export const today = () => new Date().toLocaleDateString('en-CA');

export const addDays = (date: string, days: number) => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().split('T')[0];
};

export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) /
      86400000,
  );

export const startOf = (planting: {
  starting_from: string;
  sowing_date: string | null;
  planting_date: string | null;
}) =>
  planting.starting_from === 'SEEDLING'
    ? planting.planting_date
    : planting.starting_from === 'NOT_SURE'
      ? (planting.sowing_date ?? planting.planting_date)
      : planting.sowing_date;

export const formatDate = (date: string | null | undefined) => {
  if (!date) {
    return '—';
  }
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

export const formatShort = (date: string | null | undefined) => {
  if (!date) {
    return '—';
  }
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  const sameYear = value.getUTCFullYear() === new Date().getFullYear();
  return value.toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
};

export const pct = (value: number | null | undefined) =>
  value == null ? '—' : `${Math.round(value * 10) / 10}%`;

const CROPLAND_TYPES = ['field', 'garden', 'greenhouse', 'buffer_zone', 'bed'];

const TYPE_TEXT: Record<string, string> = {
  field: 'Field',
  garden: 'Garden',
  greenhouse: 'Greenhouse',
  buffer_zone: 'Buffer zone',
  bed: 'Bed',
};

export interface ProtoLocation {
  location_id: string;
  name: string;
  type: string;
  ha: number | null;
}

const haOf = (location: Record<string, unknown>) => {
  const figure = location.figure as
    | { area?: { total_area?: number }; line?: { total_area?: number } }
    | undefined;
  const m2 = figure?.area?.total_area ?? figure?.line?.total_area;
  return m2 == null ? null : Number(m2) / 10000;
};

export const formatHa = (ha: number | null) =>
  ha == null ? '— ha' : `${Math.round(ha * 100) / 100} ha`;

export const useCroplandLocations = () => {
  const { data } = useGetLocationsQuery();
  return useMemo(() => {
    const all = (data ?? []) as unknown as Record<string, unknown>[];
    const allCropland = all.filter((location) => CROPLAND_TYPES.some((type) => location[type]));
    const cropland: ProtoLocation[] = allCropland
      .filter((location) => !location.deleted)
      .map((location) => ({
        location_id: location.location_id as string,
        name: location.name as string,
        type: TYPE_TEXT[CROPLAND_TYPES.find((type) => location[type])!],
        ha: haOf(location),
      }));
    const names = new Map(
      allCropland.map((location) => [location.location_id as string, location.name as string]),
    );
    return {
      cropland,
      nameOf: (id: string | null | undefined) => (id ? (names.get(id) ?? id) : 'no location'),
    };
  }, [data]);
};

export const useCarriedLocation = () => {
  const [params] = useSearchParams();
  const location_id = params.get('location');
  return {
    location_id,
    withLocation: (path: string) =>
      location_id ? `${path}${path.includes('?') ? '&' : '?'}location=${location_id}` : path,
  };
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

export const usePhotoUpload = () => {
  const dispatch = useDispatch();
  const [uploading, setUploading] = useState(false);
  const upload = (file: File | undefined, onUploaded: (url: string) => void) => {
    if (!file) {
      return;
    }
    setUploading(true);
    dispatch(
      // @ts-expect-error
      uploadImage({
        file,
        targetRoute: 'crop',
        onUploadSuccess: (url: string) => {
          setUploading(false);
          onUploaded(url);
        },
        onUploadFail: () => setUploading(false),
      }),
    );
  };
  return { upload, uploading };
};

export const OnlineOnly = ({ children }: { children: ReactNode }) =>
  useIsOffline() ? null : <>{children}</>;

export const isDefaultPhoto = (src?: string | null) =>
  !src || /\/default_crop\/v\d+\/default\.webp$/.test(src);

export const PagePhoto = ({
  src,
  name,
  onChange,
  onRemove,
  removable,
  tapToChange,
  testId,
}: {
  src?: string | null;
  name: string;
  onChange?: (url: string) => void;
  onRemove?: () => void;
  removable?: boolean;
  tapToChange?: boolean;
  testId: string;
}) => {
  const { upload, uploading } = usePhotoUpload();
  const offline = useIsOffline();
  const isDefault = isDefaultPhoto(src);
  if (tapToChange && onChange && !offline) {
    return (
      <div className={styles.pagePhoto} data-testid={testId}>
        <label className={styles.pagePhotoTap} data-testid={`${testId}-tap`}>
          <CropThumb src={src} name={name} className={styles.pagePhotoImg} />
          {(isDefault || uploading) && (
            <span className={styles.pagePhotoAdd}>{uploading ? 'Uploading…' : '+ Add photo'}</span>
          )}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => upload(event.target.files?.[0], onChange)}
            data-testid={`${testId}-input`}
          />
        </label>
        {onRemove && !isDefault && !uploading && (
          <div className={styles.pagePhotoActions}>
            <button
              type="button"
              className={styles.pagePhotoChange}
              onClick={onRemove}
              data-testid={`${testId}-remove`}
            >
              Remove photo
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={styles.pagePhoto} data-testid={testId}>
      <CropThumb src={src} name={name} className={styles.pagePhotoImg} />
      {onChange && !offline && (
        <div className={styles.pagePhotoActions}>
          {onRemove && (removable ?? !isDefault) && !uploading && (
            <button
              type="button"
              className={styles.pagePhotoChange}
              onClick={onRemove}
              data-testid={`${testId}-remove`}
            >
              Remove photo
            </button>
          )}
          <label className={styles.pagePhotoChange}>
            {uploading ? 'Uploading…' : 'Change photo'}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => upload(event.target.files?.[0], onChange)}
              data-testid={`${testId}-input`}
            />
          </label>
        </div>
      )}
    </div>
  );
};
