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

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import LocationDetailsCards from './LocationDetailsCards';
import {
  LocationRecordPast,
  LocationRecordPlanting,
  ProtoFarmCrop,
  useGetFarmCropsQuery,
  useSetLocationSharesMutation,
} from '../../store/api/cropPlanProtoApi';
import { useLocationRecord, useOccupancy } from './farmReads';
import {
  BASE,
  Back,
  CropThumb,
  FigmaLink,
  FigmaVsUx,
  PlusCircle,
  StatusTag,
  UxLink,
  errorText,
  formatHa,
  formatShort,
  pct,
  plantingName,
  styles,
  today,
  useCroplandLocations,
  OnlineOnly,
} from './common';

const NEG = '0000-01-01';
const POS = '9999-12-31';

const SWATCHES = [
  'var(--p-green400)',
  'var(--p-y600)',
  'var(--p-teal500)',
  'var(--p-blue)',
  'var(--p-purple)',
  'var(--p-brown)',
];

interface Item {
  key: string;
  share: number;
  s: string;
  e: string;
}

const peakOf = (items: Item[]) => {
  const points = new Set([NEG, ...items.map((item) => item.s)]);
  let best = { sum: 0, from: NEG, to: POS, keys: [] as string[] };
  points.forEach((point) => {
    const on = items.filter((item) => item.s <= point && item.e >= point);
    const sum = on.reduce((total, item) => total + item.share, 0);
    if (sum > best.sum || (sum === best.sum && sum > 0 && on.length > best.keys.length)) {
      best = {
        sum,
        from: point,
        to: on.reduce((end, item) => (item.e < end ? item.e : end), POS),
        keys: on.map((item) => item.key),
      };
    }
  });
  return best;
};

const rangeText = (from: string | null, to: string | null) =>
  `${!from || from === NEG ? 'Now' : formatShort(from)} to ${!to || to === POS ? 'no end date' : formatShort(to)}`;

const keyOf = (planting: LocationRecordPlanting) => `${planting.id}-${planting.role}`;

const titleOf = (
  planting: { name: string | null; variety_id: string | null },
  farmCrop?: ProtoFarmCrop,
) => plantingName(farmCrop, planting.variety_id, planting.name);

const monthYear = (date: string) =>
  new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

const endedText = (past: LocationRecordPast) => {
  if (past.ended) {
    return `${past.status === 'ABANDONED' ? 'Abandoned' : 'Harvested'} ${monthYear(past.ended)}`;
  }
  return past.sowing_date ? `${past.sowing_date.slice(0, 4)} season` : 'No dates';
};

export function LocationsList() {
  const { cropland } = useCroplandLocations();
  const { data: occupancy = [] } = useOccupancy({ from: today(), to: null });
  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <div className={styles.head}>
        <h1>Your farm</h1>
        <p className={styles.sub}>Fields, gardens, greenhouses and beds.</p>
      </div>
      <div className={styles.rows}>
        {cropland.map((location) => {
          const occ = occupancy.find((item) => item.location_id === location.location_id);
          return (
            <Link
              key={location.location_id}
              to={`${BASE}/location/${location.location_id}`}
              className={styles.row}
              data-testid={`location-${location.location_id}`}
            >
              <CropThumb name={location.name} />
              <span className={styles.main}>
                <span className={styles.t}>{location.name}</span>
                <span className={styles.m}>
                  {location.type} · {formatHa(location.ha)}
                </span>
              </span>
              <span className={styles.locSide}>
                {occ?.plantings.length ? (
                  <>
                    {occ.plantings.length} growing or planned
                    <br />
                    at most {pct(occ.used)}
                  </>
                ) : (
                  'Empty'
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function LocationRecord() {
  const { locationId = '' } = useParams();
  const navigate = useNavigate();
  const { cropland } = useCroplandLocations();
  const location = cropland.find((item) => item.location_id === locationId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const { data: record, isLoading } = useLocationRecord(locationId);
  const [setShares, { isLoading: saving }] = useSetLocationSharesMutation();
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');

  const live = record?.plantings ?? [];
  const past = record?.past ?? [];
  const stale = record?.needs_update ?? [];
  const farmCropOf = (id: number) => farmCrops.find((farmCrop) => farmCrop.id === id);
  const ha = location?.ha ?? null;
  const haText = (share: number) => (ha == null ? '— ha' : `${((share / 100) * ha).toFixed(2)} ha`);

  const items = live.map((planting) => ({
    key: keyOf(planting),
    share: planting.share_percent,
    s: planting.start ?? NEG,
    e: planting.end ?? POS,
  }));
  const peak = peakOf(items);
  const over = peak.sum > 100;
  const allAtOnce = live.length > 0 && peak.keys.length === live.length;
  const scale = Math.max(100, peak.sum);
  const colourOf = (planting: LocationRecordPlanting) =>
    SWATCHES[live.indexOf(planting) % SWATCHES.length];

  const listed = editing ? live.filter((planting) => peak.keys.includes(keyOf(planting))) : [];
  const editTotal = listed.reduce(
    (total, planting) => total + (parseFloat(editing?.[keyOf(planting)] ?? '') || 0),
    0,
  );

  const openEditor = () => {
    setError('');
    setEditing(
      Object.fromEntries(
        live
          .filter((planting) => peak.keys.includes(keyOf(planting)))
          .map((planting) => [keyOf(planting), String(planting.share_percent)]),
      ),
    );
  };

  const onDone = async () => {
    const shares = listed.map((planting) => ({
      id: planting.id,
      role: planting.role,
      share_percent: parseFloat(editing?.[keyOf(planting)] ?? '') || 0,
    }));
    const result = await setShares({ location_id: locationId, shares });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    setEditing(null);
  };

  const name = location?.name ?? 'Location';

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/locations`}>Your farm</Back>
      <div className={styles.head}>
        <h1>{name}</h1>
        <p className={styles.sub}>
          {location?.type ?? '—'} · {formatHa(ha)}
        </p>
      </div>
      <OnlineOnly>
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() => navigate(`${BASE}/add?location=${locationId}`)}
          data-testid="add-planting-here"
        >
          <PlusCircle />
          Add a planting here
        </button>
      </OnlineOnly>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Growing and planned here</h2>
          {live.length > 0 && !editing && (
            <OnlineOnly>
              <button className={styles.link} onClick={openEditor} data-testid="edit-shares">
                Edit shares ›
              </button>
            </OnlineOnly>
          )}
        </div>
        {isLoading && <div className={styles.sk} />}
        {live.length > 0 && (
          <>
            <div className={styles.occ} data-testid="occupation-bar">
              {live
                .filter((planting) => peak.keys.includes(keyOf(planting)))
                .map((planting) => (
                  <span
                    key={keyOf(planting)}
                    style={{
                      width: `${(planting.share_percent / scale) * 100}%`,
                      background: colourOf(planting),
                    }}
                  />
                ))}
              {over && <span className={styles.occOver} />}
            </div>
            <div className={styles.legendrow}>
              <span>Busiest moment: {pct(peak.sum)}</span>
              <span>{formatHa(ha)}</span>
            </div>
          </>
        )}
        {editing ? (
          <div className={styles.sharePanel} data-testid="shares-panel">
            <p className={styles.sharePanelTitle}>
              Shares in {name}, {rangeText(peak.from, peak.to)}
            </p>
            {listed.map((planting) => {
              const key = keyOf(planting);
              const value = parseFloat(editing[key] ?? '') || 0;
              return (
                <div key={key} className={styles.sharePanelRow}>
                  <span className={styles.sharePanelName}>
                    {planting.role === 'NURSERY' ? 'Seedlings: ' : ''}
                    {titleOf(planting, farmCropOf(planting.farm_crop_id))}
                  </span>
                  <span className={styles.share}>
                    <span className={styles.inp}>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editing[key] ?? ''}
                        aria-label={`Share for ${titleOf(planting, farmCropOf(planting.farm_crop_id))}`}
                        data-testid={`share-input-${key}`}
                        onChange={(event) => setEditing({ ...editing, [key]: event.target.value })}
                      />
                      <span className={styles.unit}>%</span>
                    </span>
                    <span className={styles.ha}>{haText(value)}</span>
                  </span>
                </div>
              );
            })}
            <p className={clsx(styles.peakLine, editTotal > 100 && styles.peakOver)}>
              {rangeText(peak.from, peak.to)}: {pct(editTotal)}.
              {editTotal > 100 ? ' Fine if these crops share the space.' : ''}
            </p>
            {error && <p className={styles.errmsg}>{error}</p>}
            <button
              className={clsx(styles.btn, styles.primary, styles.sm)}
              style={{ alignSelf: 'flex-start', minWidth: 128 }}
              onClick={onDone}
              disabled={saving}
              data-testid="shares-done"
            >
              Done
            </button>
          </div>
        ) : live.length ? (
          <div className={styles.rows}>
            {live.map((planting) => (
              <Link
                key={keyOf(planting)}
                to={`${BASE}/planting/${planting.id}`}
                className={styles.row}
                data-testid={`location-planting-${keyOf(planting)}`}
              >
                <span className={styles.swatch} style={{ background: colourOf(planting) }} />
                <span className={styles.main}>
                  <span className={styles.t}>
                    {titleOf(planting, farmCropOf(planting.farm_crop_id))}
                  </span>
                  <span className={styles.m}>
                    {planting.role === 'NURSERY' ? 'Seedlings · ' : ''}
                    {rangeText(planting.start, planting.end)} · {pct(planting.share_percent)} ·{' '}
                    {haText(planting.share_percent)}
                  </span>
                </span>
                <StatusTag status={planting.status} />
              </Link>
            ))}
            {allAtOnce && peak.sum < 100 && (
              <div className={clsx(styles.row, styles.rowMuted)} data-testid="unassigned">
                <span className={styles.main}>
                  <span className={styles.m}>
                    Unassigned · {pct(100 - peak.sum)} · {haText(100 - peak.sum)}
                  </span>
                </span>
              </div>
            )}
          </div>
        ) : (
          !isLoading && (
            <div className={styles.empty}>
              <span>Nothing growing or planned here.</span>
            </div>
          )
        )}
        {!editing && over && (
          <p className={clsx(styles.peakLine, styles.peakOver)} data-testid="overlap-line">
            {rangeText(peak.from, peak.to)}: {pct(peak.sum)}. Fine if these crops share the space.
          </p>
        )}
        {!editing && !over && live.length > 1 && !allAtOnce && (
          <p className={styles.peakLine} data-testid="at-most-line">
            At most {pct(peak.sum)} at any one time. Plantings that follow each other never add up.
          </p>
        )}
        {allAtOnce && !editing && peak.sum < 100 && (
          <FigmaVsUx>
            <FigmaLink node="85809:89696" />: the part no planting uses shows as an Unassigned row;{' '}
            <UxLink /> has no Unassigned row and says &quot;At most {pct(peak.sum)} at any one
            time&quot; instead
          </FigmaVsUx>
        )}
        {editing && (
          <FigmaVsUx>
            <FigmaLink node="85809:89869" />: a panel lists only the plantings in the ground on the
            busiest dates, with Done; <UxLink /> edits every planting&apos;s share in its row, with
            Done and Cancel
          </FigmaVsUx>
        )}
      </div>

      {stale.length > 0 && (
        <div className={styles.section} data-testid="location-needs-update">
          <h2>Needs update</h2>
          <p className={styles.help}>
            Past their dates and not updated. They take no room here until they are.
          </p>
          <div className={styles.rows}>
            {stale.map((planting) => (
              <Link
                key={`${planting.id}-${planting.role}`}
                to={`${BASE}/planting/${planting.id}`}
                className={styles.row}
                data-testid={`location-stale-${planting.id}`}
              >
                <span className={styles.main}>
                  <span className={styles.t}>
                    {titleOf(planting, farmCropOf(planting.farm_crop_id))}
                  </span>
                  <span className={styles.m}>
                    {planting.role === 'NURSERY' ? 'Seedlings · ' : ''}
                    {planting.sowing_date
                      ? `from ${formatShort(planting.sowing_date)}`
                      : 'No start date'}
                  </span>
                </span>
                <StatusTag status="NEEDS_UPDATE" />
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className={styles.section}>
        <h2>About this location</h2>
        <div className={styles.kv}>
          <div>
            <div className={styles.k}>Area</div>
            <div className={styles.v}>{formatHa(ha)}</div>
          </div>
          <div>
            <div className={styles.k}>Type</div>
            <div className={styles.v}>{location?.type ?? '—'}</div>
          </div>
        </div>
      </div>

      <LocationDetailsCards locationId={locationId} />

      <div className={styles.section}>
        <h2>Previously here</h2>
        {past.length ? (
          <div className={styles.rows}>
            {past.map((planting) => (
              <Link
                key={planting.id}
                to={`${BASE}/planting/${planting.id}`}
                className={clsx(styles.row, styles.rowMuted)}
                data-testid={`location-past-${planting.id}`}
              >
                <span className={styles.main}>
                  <span className={styles.t}>
                    {titleOf(planting, farmCropOf(planting.farm_crop_id))}
                  </span>
                </span>
                <span className={styles.locSide}>{endedText(planting)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className={styles.help}>No past plantings recorded here.</p>
        )}
      </div>
    </div>
  );
}
