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

import { Fragment, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  LocationOccupancy,
  ProtoFarmCrop,
  ProtoPlanting,
  StartingFrom,
  useAddPlantingsMutation,
  useGetFarmCropsQuery,
  useGetOccupancyQuery,
  useGetPlantingQuery,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronDown,
  CtaBar,
  DateInput,
  FigmaVsUx,
  FigmaLink,
  UxLink,
  Seg,
  SelectInput,
  Sheet,
  ForDevs,
  ForUx,
  FyiForDevs,
  addDays,
  cropName,
  daysBetween,
  errorText,
  formatShort,
  lifeText,
  pct,
  styles,
  today,
  useCroplandLocations,
  varietyName,
  transplantOffsetOf,
  useCarriedLocation,
  plantingName,
  startOf,
} from './common';
import { daysOf } from './harvestEstimate';

type VarietyId = string | null;
const keyOf = (id: VarietyId) => id ?? 'none';
const floor2 = (value: number) => Math.floor(value * 100) / 100;

const STARTING_FROM: { v: StartingFrom; t: string }[] = [
  { v: 'DIRECT_SEED', t: 'Direct seed' },
  { v: 'SEED_TRANSPLANT', t: 'Seed → transplant' },
  { v: 'SEEDLING', t: 'Seedling' },
];

const dateLabelFor = (startingFrom: StartingFrom) =>
  startingFrom === 'SEED_TRANSPLANT'
    ? 'Seedling sowing date'
    : startingFrom === 'SEEDLING'
      ? 'Planting date'
      : 'Sowing date';

const whoText = (occupancy: LocationOccupancy, farmCrops: ProtoFarmCrop[]) =>
  occupancy.plantings
    .map((planting) => {
      const farmCrop = farmCrops.find((crop) => crop.id === planting.farm_crop_id);
      const variety = planting.variety_id ? ` ${varietyName(farmCrop, planting.variety_id)}` : '';
      return `${cropName(farmCrop)}${variety} ${pct(planting.share_percent)}`;
    })
    .join(', ');

const cropsIn = (occupancy: LocationOccupancy, farmCrops: ProtoFarmCrop[]) =>
  [
    ...new Set(
      occupancy.plantings.map((planting) =>
        cropName(farmCrops.find((crop) => crop.id === planting.farm_crop_id)),
      ),
    ),
  ].join(', ');

type SourceMode = 'duplicate' | 'copy';
const nextYear = (date: string | null | undefined) => {
  if (!date) {
    return '';
  }
  const day = date.slice(0, 10);
  return `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`;
};

export default function PlanEssentials() {
  const [params] = useSearchParams();
  const fromId = Number(params.get('from'));
  const mode = params.get('mode') === 'copy' ? 'copy' : 'duplicate';
  const { data: source } = useGetPlantingQuery(fromId, { skip: !fromId });
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  if (fromId && (!source || !farmCrops.length)) {
    return <div className={styles.page}>Loading…</div>;
  }
  return <PlanForm source={fromId ? source : undefined} sourceMode={mode} />;
}

function PlanForm({ source, sourceMode }: { source?: ProtoPlanting; sourceMode: SourceMode }) {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { cropland, nameOf } = useCroplandLocations();
  const [addPlantings, { isLoading }] = useAddPlantingsMutation();

  const [params] = useSearchParams();
  const duplicate = Boolean(source) && sourceMode === 'duplicate';
  const shift = (date: string | null | undefined) =>
    duplicate ? nextYear(date) : (date ?? '').slice(0, 10);
  const carriedShare =
    duplicate && source?.final.share_percent != null ? source.final.share_percent : null;
  const [selected, setSelected] = useState<VarietyId[]>(
    source?.variety_id ? [source.variety_id] : params.get('variety') ? [params.get('variety')] : [],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newVarietyOpen, setNewVarietyOpen] = useState(false);
  const [startingFrom, setStartingFrom] = useState<StartingFrom>(
    source && source.starting_from !== 'NOT_SURE' ? source.starting_from : 'DIRECT_SEED',
  );
  const [cover, setCover] = useState(source?.cover_crop ?? false);
  const [sowingDate, setSowingDate] = useState(source ? shift(startOf(source)) : today());
  const [transplantDate, setTransplantDate] = useState(
    source?.starting_from === 'SEED_TRANSPLANT' ? shift(source.transplant_date) : '',
  );
  const [nurseryId, setNurseryId] = useState(source?.nursery?.location_id ?? '');
  const { location_id: carriedLocationId } = useCarriedLocation();
  const [finalId, setFinalId] = useState(
    source ? (duplicate ? (source.final.location_id ?? '') : '') : (carriedLocationId ?? ''),
  );
  const [harvestDate, setHarvestDate] = useState(
    source && !source.cover_crop && daysOf(farmCrop, source.variety_id) == null
      ? shift(source.harvest_date)
      : '',
  );
  const [terminationDate, setTerminationDate] = useState(
    source?.cover_crop ? shift(source.termination_date) : '',
  );
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<string | null>(null);
  const [sheetPick, setSheetPick] = useState('');
  const [shareMode, setShareMode] = useState<'free' | 'custom' | null>(
    carriedShare != null ? 'custom' : null,
  );
  const [customShare, setCustomShare] = useState(carriedShare != null ? String(carriedShare) : '');
  const [shares, setShares] = useState<Record<string, string>>({});
  const [splitEdit, setSplitEdit] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);

  const plantingIds: VarietyId[] = selected.length ? selected : [null];
  const transplant = startingFrom === 'SEED_TRANSPLANT';
  const locationOf = (id: VarietyId) => overrides[keyOf(id)] || finalId;

  const daysFor = (id: VarietyId) => {
    if (!farmCrop) {
      return { days: null, from: '' };
    }
    if (id === null) {
      return { days: farmCrop.days_to_harvest, from: cropName(farmCrop) };
    }
    const variety = farmCrop.varieties.find((other) => other.id === id);
    return variety?.days_to_harvest != null
      ? { days: variety.days_to_harvest, from: variety.name ?? '' }
      : { days: farmCrop.days_to_harvest, from: cropName(farmCrop) };
  };
  const endOf = (id: VarietyId) => {
    if (cover) {
      return terminationDate || null;
    }
    if (harvestDate) {
      return harvestDate;
    }
    const { days } = daysFor(id);
    if (days == null) {
      return null;
    }
    if (transplant) {
      return transplantDate ? addDays(transplantDate, days) : null;
    }
    return sowingDate
      ? addDays(sowingDate, days + (farmCrop ? transplantOffsetOf(farmCrop) : 0))
      : null;
  };
  const spanStart = transplant && transplantDate ? transplantDate : sowingDate;
  const ends = plantingIds.map(endOf);
  const windowEnd = ends.every(Boolean)
    ? (ends as string[]).reduce((max, end) => (end > max ? end : max))
    : null;

  const { data: occupancy = [] } = useGetOccupancyQuery(
    { from: spanStart, to: windowEnd },
    { skip: !spanStart },
  );
  const occOf = (locationId: string) => occupancy.find((item) => item.location_id === locationId);
  const changingEnd =
    changing === null
      ? null
      : (ends[plantingIds.findIndex((id) => keyOf(id) === changing)] ?? null);
  const { data: changingOccupancy = [] } = useGetOccupancyQuery(
    { from: spanStart, to: changingEnd },
    { skip: !spanStart || changing === null },
  );

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);

  const toggle = (id: VarietyId) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );

  const mainIds = plantingIds.filter((id) => locationOf(id) === finalId);
  const movedIds = plantingIds.filter((id) => locationOf(id) !== finalId);
  const mainOcc = finalId ? occOf(finalId) : undefined;
  const mode = mainOcc ? (shareMode ?? (mainOcc.free > 0 ? 'free' : 'custom')) : null;
  const n = mainIds.length;
  const evenEach = n ? floor2(100 / n) : 100;
  const freeEach = mainOcc && mainOcc.free > 0 && n ? floor2(mainOcc.free / n) : null;

  const typed = (id: VarietyId) => {
    const value = shares[keyOf(id)];
    return value !== undefined && value !== '' ? Number(value) : null;
  };
  const mainShare = (id: VarietyId): number | null => {
    if (mainOcc) {
      if (mode === 'free') {
        return freeEach;
      }
      if (n === 1) {
        return customShare !== '' ? Number(customShare) : null;
      }
      return typed(id) ?? freeEach;
    }
    if (splitEdit) {
      return typed(id) ?? evenEach;
    }
    return evenEach;
  };
  const movedDefault = (id: VarietyId) => {
    const occ = occOf(locationOf(id));
    return occ ? (occ.free > 0 ? occ.free : null) : 100;
  };
  const movedShare = (id: VarietyId) => typed(id) ?? movedDefault(id);

  const keepsShare =
    carriedShare != null &&
    carriedShare !== 100 &&
    !mainOcc &&
    plantingIds.length === 1 &&
    finalId === source?.final.location_id;
  const groupTotal = mainIds.reduce((sum, id) => sum + (mainShare(id) ?? 0), 0);
  const daysOfAll = plantingIds.map((id) => daysFor(id).days);
  const missingDays = !cover && daysOfAll.some((days) => days == null);

  const validate = () => {
    const found: Partial<
      Record<'date' | 'tdate' | 'loc' | 'share' | 'harvest' | 'termination', string>
    > = {};
    if (!sowingDate) {
      found.date = 'Pick a date.';
    }
    if (transplant) {
      if (!transplantDate) {
        found.tdate = 'Pick a transplant date.';
      } else if (sowingDate && transplantDate < sowingDate) {
        found.tdate = 'Transplanting comes after sowing.';
      }
    }
    if (!finalId) {
      found.loc = "Pick a location. A planting can't exist without one.";
    } else if (mainOcc && mainIds.some((id) => !(Number(mainShare(id)) > 0))) {
      found.share = `Set how much of ${nameOf(finalId)} ${crop} takes.`;
    }
    if (cover && !terminationDate) {
      found.termination = 'Pick a termination date.';
    }
    if (!cover && missingDays && !harvestDate) {
      found.harvest = 'Pick a harvest date. Neither the crop nor the variety has days to harvest.';
    }
    return found;
  };
  const errors = tried ? validate() : {};

  const create = async () => {
    setError('');
    setTried(true);
    if (Object.keys(validate()).length) {
      setTimeout(
        () => document.querySelector(`.${styles.errmsg}`)?.scrollIntoView({ block: 'center' }),
        0,
      );
      return;
    }
    const explicitMain = Boolean(mainOcc) || splitEdit;
    const final_overrides = plantingIds
      .filter(
        (id) =>
          overrides[keyOf(id)] ||
          (explicitMain && locationOf(id) === finalId) ||
          typed(id) !== null,
      )
      .map((id) => {
        const moved = locationOf(id) !== finalId;
        const share = moved
          ? (typed(id) ?? (occOf(locationOf(id)) ? movedDefault(id) : null))
          : explicitMain
            ? mainShare(id)
            : typed(id);
        return {
          variety_id: id,
          location_id: locationOf(id),
          share_percent: share === null ? null : floor2(Number(share)),
        };
      });
    const result = await addPlantings({
      farm_crop_id,
      variety_ids: plantingIds,
      starting_from: startingFrom,
      cover_crop: cover,
      ...(startingFrom === 'SEEDLING'
        ? { planting_date: sowingDate }
        : { sowing_date: sowingDate }),
      transplant_date: transplant ? transplantDate || null : null,
      harvest_date: !cover && harvestDate ? harvestDate : null,
      termination_date: cover ? terminationDate || null : null,
      nursery: transplant && nurseryId ? { location_id: nurseryId } : null,
      final: {
        location_id: finalId,
        ...(keepsShare && { share_percent: carriedShare }),
      },
      final_overrides,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(`${BASE}/${farm_crop_id}`);
  };

  const nameIn = (id: VarietyId) =>
    id === null ? (plantingIds.length > 1 ? 'No variety' : crop) : varietyName(farmCrop, id);

  const changeLink = (id: VarietyId) => (
    <span className={styles.vloc}>
      {nameOf(locationOf(id))} ·{' '}
      <button
        className={styles.link}
        data-testid={`change-${keyOf(id)}`}
        onClick={() => {
          setSheetPick(locationOf(id));
          setChanging(keyOf(id));
        }}
      >
        change
      </button>
    </span>
  );

  const shareInput = (id: VarietyId, value: number | null, label: string) => (
    <span className={clsx(styles.inp, styles.shareInp)}>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        max="100"
        value={shares[keyOf(id)] ?? (value === null ? '' : String(value))}
        onChange={(event) => setShares({ ...shares, [keyOf(id)]: event.target.value })}
        aria-label={label}
        data-testid={`share-${keyOf(id)}`}
      />
      <span className={styles.unit}>%</span>
    </span>
  );

  const movedRows = movedIds.map((id) => {
    const occ = occOf(locationOf(id));
    return (
      <Fragment key={keyOf(id)}>
        <div className={styles.wl}>
          <span>
            {nameIn(id)}
            {changeLink(id)}
          </span>
          {occ ? (
            shareInput(id, movedDefault(id), `Share of ${nameOf(locationOf(id))}`)
          ) : (
            <b>{pct(movedShare(id))}</b>
          )}
        </div>
        {occ && (
          <p className={styles.help} style={{ margin: '-2px 0 8px' }}>
            {whoText(occ, farmCrops)} {occ.plantings.length > 1 ? 'are' : 'is'} in{' '}
            {nameOf(locationOf(id))} on these dates.{' '}
            {occ.free > 0
              ? `${pct(occ.free)} is free.`
              : `Nothing is free. Set how much ${nameIn(id)} takes.`}
          </p>
        )}
      </Fragment>
    );
  });

  const shareLabel = movedIds.length ? 'Location and share' : `Share of ${nameOf(finalId)}`;
  let shareBlock = null;
  if (finalId && spanStart && mainOcc) {
    const total = Math.round((mainOcc.used + groupTotal) * 10) / 10;
    shareBlock = (
      <div className={styles.field} data-testid="share-block">
        <span className={styles.lab}>{shareLabel}</span>
        <div className={styles.sharebox}>
          <p className={clsx(styles.help, styles.note)} data-testid="share-note">
            {whoText(mainOcc, farmCrops)} {mainOcc.plantings.length > 1 ? 'are' : 'is'} in{' '}
            {nameOf(finalId)} on these dates.{' '}
            {mainOcc.free > 0 ? `${pct(mainOcc.free)} is free.` : 'Nothing is free.'}
          </p>
          <ForUx>
            What does this line say when many plantings are in the location?{' '}
            <FigmaLink node="85809:87651">Figma</FigmaLink> only ever shows two or three plantings
          </ForUx>
          <FigmaVsUx>
            <FigmaLink node="85809:87651" /> names crops only (&quot;Carrot 50%&quot;); the{' '}
            <UxLink /> names crops and varieties (&quot;Carrot Nantes 50%&quot;)
          </FigmaVsUx>
          {mainOcc.free > 0 ? (
            <Seg
              value={mode}
              options={[
                { v: 'free', t: `What's free (${pct(mainOcc.free)})` },
                { v: 'custom', t: 'Set amount' },
              ]}
              onChange={setShareMode}
            />
          ) : (
            <p className={clsx(styles.help, styles.note)}>
              Set how much {crop} takes. Over 100% is fine if the crops share the space.
            </p>
          )}
          {mode === 'custom' && n === 1 && (
            <div className={styles.share}>
              <span className={styles.inp}>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={customShare}
                  onChange={(event) => setCustomShare(event.target.value)}
                  aria-label={`Share for ${crop}`}
                  data-testid="share-single"
                />
                <span className={styles.unit}>%</span>
              </span>
            </div>
          )}
          {(mode === 'free' || (mode === 'custom' && (n > 1 || customShare !== ''))) && (
            <>
              <div className={styles.who}>
                {mainIds.map((id) =>
                  mode === 'custom' && n > 1 ? (
                    <div key={keyOf(id)} className={styles.wl}>
                      <span>
                        {nameIn(id)}
                        {changeLink(id)}
                      </span>
                      {shareInput(id, freeEach, `Share for ${nameIn(id)}`)}
                    </div>
                  ) : (
                    <div key={keyOf(id)} className={styles.wl}>
                      <span>
                        {nameIn(id)}
                        {plantingIds.length > 1 && changeLink(id)}
                      </span>
                      <b data-testid={`share-value-${keyOf(id)}`}>{pct(mainShare(id))}</b>
                    </div>
                  ),
                )}
                {movedRows}
              </div>
              <p className={clsx(styles.tot, total > 100 && styles.over)}>
                {total > 100
                  ? `Adds up to ${pct(total)}. Fine if these crops share the space.`
                  : `At most ${pct(total)} of ${nameOf(finalId)} at any one time.`}
              </p>
            </>
          )}
          {!(mainOcc.free > 0) && (
            <ForUx>
              When the location is already full, should the share start with a suggested number
              instead of being empty? For example 100%, or an even split with what&apos;s already
              there.
            </ForUx>
          )}
        </div>
        <FigmaVsUx>
          <FigmaLink node="85809:87651" /> has an &quot;edit&quot; link; the <UxLink /> has two
          buttons
        </FigmaVsUx>
      </div>
    );
  } else if (finalId && spanStart && plantingIds.length > 1) {
    const sum = Math.round(groupTotal * 10) / 10;
    shareBlock = (
      <div className={styles.field} data-testid="share-block">
        <span className={styles.lab}>
          {shareLabel}{' '}
          {splitEdit ? (
            <button
              className={styles.link}
              style={{ fontSize: 12, marginLeft: 'auto' }}
              onClick={() => {
                setSplitEdit(false);
                setShares({});
              }}
            >
              Back to even split
            </button>
          ) : (
            <span className={styles.optReq}>
              Even split ·{' '}
              <button
                className={styles.link}
                style={{ fontSize: 'inherit' }}
                onClick={() => setSplitEdit(true)}
              >
                edit
              </button>
            </span>
          )}
        </span>
        <div className={styles.sharebox}>
          <div className={styles.who}>
            {mainIds.map((id) => (
              <div key={keyOf(id)} className={styles.wl}>
                <span>
                  {nameIn(id)}
                  {changeLink(id)}
                </span>
                {splitEdit ? (
                  shareInput(id, evenEach, `Share for ${nameIn(id)}`)
                ) : (
                  <b data-testid={`share-value-${keyOf(id)}`}>{pct(evenEach)}</b>
                )}
              </div>
            ))}
            {movedRows}
          </div>
          {splitEdit && mainIds.length > 0 && (
            <p className={clsx(styles.tot, sum > 100 && styles.over)}>
              {sum > 100
                ? `Adds up to ${pct(sum)} of ${nameOf(finalId)}. Fine if they share the space.`
                : `${pct(sum)} of ${nameOf(finalId)}.`}
            </p>
          )}
          <p className={styles.tot}>Nothing else is in {nameOf(finalId)} on these dates.</p>
          {!splitEdit && n > 1 && (
            <ForUx>
              <FigmaLink node="85809:88640">Figma</FigmaLink> splits three varieties 34 / 33 / 33.
              Which variety gets the extra 1%?
            </ForUx>
          )}
        </div>
      </div>
    );
  } else if (finalId && movedIds.length) {
    shareBlock = (
      <div className={styles.field}>
        <span className={styles.lab}>Location and share</span>
        <div className={styles.sharebox}>
          <div className={styles.who}>{movedRows}</div>
        </div>
      </div>
    );
  }

  const timelineRows = sowingDate
    ? (() => {
        const last = ends.reduce<string>((max, end) => (end && end > max ? end : max), sowingDate);
        const total = Math.max(1, daysBetween(sowingDate, last));
        return plantingIds.map((id, index) => {
          const end = ends[index];
          const name =
            id === null
              ? plantingIds.length > 1
                ? 'No variety'
                : crop
              : varietyName(farmCrop, id);
          if (!end) {
            return (
              <div key={keyOf(id)} className={styles.r}>
                <span className={styles.n}>{name}</span>
                <span className={styles.help}>
                  No {cover ? 'termination date' : 'harvest estimate'}
                </span>
              </div>
            );
          }
          const parts: [number, string][] =
            transplant && transplantDate
              ? [
                  [daysBetween(sowingDate, transplantDate), styles.segSeed],
                  [daysBetween(transplantDate, end), styles.segGrow],
                ]
              : [[daysBetween(sowingDate, end), styles.segGrow]];
          return (
            <div key={keyOf(id)} className={styles.r}>
              <span className={styles.n}>{name}</span>
              <span className={styles.bar}>
                {parts.map(([days, className], partIndex) => (
                  <span
                    key={partIndex}
                    className={className}
                    style={{ width: `${Math.max(2, (days / total) * 100)}%` }}
                  />
                ))}
              </span>
            </div>
          );
        });
      })()
    : null;
  const known = ends.filter(Boolean).sort() as string[];
  const endWord = cover ? 'Termination' : 'Harvest';
  const timelineFoot = known.length
    ? known.length > 1 && known[0] !== known[known.length - 1]
      ? `${endWord} ${formatShort(known[0])} to ${formatShort(known[known.length - 1])}`
      : `${endWord} around ${formatShort(known[0])}`
    : '';

  const taskWords = [
    startingFrom === 'SEEDLING' ? 'Planting' : 'Seeding',
    ...(transplant ? ['Transplant'] : []),
    cover ? 'Termination' : 'Harvest',
  ];
  const changingId = plantingIds.find((id) => keyOf(id) === changing);
  const pickerName = (id: VarietyId) => (id === null ? 'No variety' : varietyName(farmCrop, id));
  const varietyDays = (days: number | null) =>
    days != null
      ? `${days} days to harvest`
      : farmCrop.days_to_harvest
        ? `${farmCrop.days_to_harvest} days · from ${crop}`
        : 'no days set';

  return (
    <div className={styles.page}>
      {source ? (
        <Back to={`${BASE}/planting/${source.id}`}>
          {plantingName(farmCrop, source.variety_id)}
        </Back>
      ) : (
        <Back to={`${BASE}/${farm_crop_id}/start`}>Plan or log</Back>
      )}
      <div className={styles.head}>
        <h1>
          {source
            ? duplicate
              ? 'Duplicate for next season'
              : 'Copy to another location'
            : 'Plan essentials'}
        </h1>
        {source && (
          <p className={styles.sub}>
            {duplicate
              ? `From the ${(startOf(source) ?? source.harvest_date ?? '').slice(0, 4)} planting in ${nameOf(source.final.location_id)}.`
              : 'Same crop, variety and dates. You pick where.'}
          </p>
        )}
      </div>
      {duplicate && (
        <>
          <ForUx>
            Does Duplicate for next season repeat this planting&apos;s own tasks from last season?{' '}
            <FigmaLink node="85809:87439">Figma S3.10</FigmaLink> lets the farmer tick which ones
            repeat; this form copies none
          </ForUx>
          <ForUx>
            Does Duplicate carry over the planting method, spacing and seed amount, as{' '}
            <FigmaLink node="85809:87439">Figma S3.10</FigmaLink>&apos;s &quot;Carried over&quot;
            says? This form copies only what it asks
          </ForUx>
        </>
      )}

      <div className={styles.field}>
        <span className={styles.lab}>Crop</span>
        <div className={clsx(styles.inp, styles.inpRo)}>
          <span className={styles.rotext}>{crop}</span>
        </div>
        <p className={styles.tealHelp}>{lifeText(farmCrop)} · set on the crop</p>
      </div>
      <FigmaVsUx>
        Can the farmer change the crop on this form, with a &quot;change&quot; link beside it (
        <FigmaLink node="85809:86772" />
        ), or not (<UxLink />
        )?
      </FigmaVsUx>
      <FigmaVsUx>
        Which field order: Location, sowing date, then Starting from (
        <FigmaLink node="85809:86772" />
        ), or Starting from first and Location last (<UxLink />
        )?
      </FigmaVsUx>

      <div className={styles.field}>
        <span className={styles.lab}>
          Variety <span className={styles.opt}>Optional</span>
        </span>
        <div
          className={clsx(styles.vfield, pickerOpen && styles.vfieldOpen)}
          role="button"
          tabIndex={0}
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(!pickerOpen)}
          data-testid="variety-field"
        >
          {selected.length ? (
            selected.map((id) => (
              <span key={keyOf(id)} className={styles.vchip}>
                {pickerName(id)}
                <button
                  aria-label={`Remove ${pickerName(id)}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle(id);
                  }}
                >
                  ×
                </button>
              </span>
            ))
          ) : (
            <span className={styles.placeholder}>Choose varieties</span>
          )}
          <ChevronDown />
        </div>
        {pickerOpen && (
          <div
            className={styles.panel}
            role="listbox"
            aria-multiselectable="true"
            data-testid="variety-panel"
          >
            <span className={styles.plab}>
              {farmCrop.varieties.length
                ? `${crop} varieties on your farm`
                : `No ${crop} varieties on your farm yet`}
            </span>
            {farmCrop.varieties.map((variety) => (
              <button
                key={variety.id}
                className={styles.prow}
                role="option"
                aria-checked={selected.includes(variety.id)}
                onClick={() => toggle(variety.id)}
              >
                <span className={styles.box} />
                <span className={styles.nm}>{variety.name}</span>
                <span className={styles.dd}>{varietyDays(variety.days_to_harvest)}</span>
              </button>
            ))}
            <button
              className={styles.prow}
              role="option"
              aria-checked={selected.includes(null)}
              onClick={() => toggle(null)}
            >
              <span className={styles.box} />
              <span className={styles.nmDim}>No variety</span>
              <span className={styles.dd}>
                {farmCrop.days_to_harvest ? `${farmCrop.days_to_harvest} days · from ${crop}` : ''}
              </span>
            </button>
            <hr />
            <button className={styles.prowAdd} onClick={() => setNewVarietyOpen(true)}>
              + New variety
            </button>
            <button className={styles.prowDone} onClick={() => setPickerOpen(false)}>
              Done
            </button>
          </div>
        )}
        <p className={styles.help}>Each variety becomes its own planting.</p>
      </div>

      {farmCrop.can_be_cover_crop && (
        <>
          <div className={styles.field}>
            <span className={styles.lab}>Is this being grown as a cover crop?</span>
            <Seg
              value={cover ? 'yes' : 'no'}
              options={[
                { v: 'yes', t: 'Yes' },
                { v: 'no', t: 'No' },
              ]}
              onChange={(value) => setCover(value === 'yes')}
            />
            <p className={styles.help}>A cover crop ends with termination, not a harvest.</p>
          </div>
        </>
      )}

      <div className={styles.field}>
        <span className={styles.lab}>Starting from</span>
        <Seg value={startingFrom} options={STARTING_FROM} onChange={setStartingFrom} />
      </div>

      <div className={styles.field}>
        <label className={styles.lab}>{dateLabelFor(startingFrom)}</label>
        <DateInput
          value={sowingDate}
          onChange={setSowingDate}
          testId="sowing-date"
          error={Boolean(errors.date)}
        />
        {errors.date ? (
          <p className={styles.errmsg}>{errors.date}</p>
        ) : (
          <p className={styles.help}>
            {duplicate ? 'One year after last time. Change it if needed.' : 'Past dates are fine.'}
          </p>
        )}
      </div>

      {transplant && (
        <>
          <div className={styles.field}>
            <label className={styles.lab}>
              Seedling production location <span className={styles.opt}>Optional</span>
            </label>
            <SelectInput
              value={nurseryId}
              onChange={setNurseryId}
              options={cropland.map((location) => ({ v: location.location_id, t: location.name }))}
              placeholder="Greenhouse, nursery, or add it later"
              testId="nursery"
            />
          </div>
          <div className={styles.field}>
            <label className={styles.lab}>Transplant date</label>
            <DateInput
              value={transplantDate}
              onChange={setTransplantDate}
              testId="transplant-date"
              error={Boolean(errors.tdate)}
            />
            {errors.tdate && <p className={styles.errmsg}>{errors.tdate}</p>}
          </div>
          <FigmaVsUx>
            <FigmaLink node="85809:88640" /> labels this field &quot;Transplant date / window&quot;,
            but fills it with one date; the <UxLink /> labels it &quot;Transplant date&quot;
          </FigmaVsUx>
          <ForUx>Can the transplant be a single date, as the database stores today?</ForUx>
        </>
      )}

      <div className={styles.field}>
        <label className={styles.lab}>
          {source && !duplicate
            ? 'Where does the copy go?'
            : transplant
              ? 'Final field location'
              : 'Location'}
        </label>
        <SelectInput
          value={finalId}
          onChange={(value) => {
            setFinalId(value);
            setShareMode(null);
          }}
          options={cropland.map((location) => ({ v: location.location_id, t: location.name }))}
          placeholder="Pick a field or garden"
          testId="final-location"
          error={Boolean(errors.loc)}
        />
        {errors.loc && <p className={styles.errmsg}>{errors.loc}</p>}
        {keepsShare && (
          <p className={styles.help}>
            Takes {pct(carriedShare)} of {nameOf(finalId)}, as last season.
          </p>
        )}
        {!errors.loc && plantingIds.length > 1 && (
          <p className={styles.help}>For every variety, unless you change one in the share list.</p>
        )}
      </div>

      {cover ? (
        <div className={styles.field}>
          <label className={styles.lab}>Termination date</label>
          <DateInput
            value={terminationDate}
            onChange={setTerminationDate}
            testId="termination-date"
            error={Boolean(errors.termination)}
          />
          {errors.termination && <p className={styles.errmsg}>{errors.termination}</p>}
        </div>
      ) : (
        missingDays && (
          <>
            <div className={styles.field}>
              <label className={styles.lab}>Harvest date</label>
              <DateInput
                value={harvestDate}
                onChange={setHarvestDate}
                testId="harvest-date"
                error={Boolean(errors.harvest)}
              />
              {errors.harvest && <p className={styles.errmsg}>{errors.harvest}</p>}
            </div>
            <ForUx>
              When neither the crop nor a picked variety has days to harvest, does the form ask one
              harvest date for all the plantings, or one per variety?{' '}
              <FigmaLink node="85809:88640">Figma</FigmaLink> doesn&apos;t draw this case: every
              Plan form frame has days to harvest from the crop or the variety
            </ForUx>
          </>
        )
      )}

      {shareBlock}
      {errors.share && <p className={styles.errmsg}>{errors.share}</p>}

      <div className={styles.section}>
        <span className={styles.lab}>Timeline preview</span>
        {sowingDate ? (
          <div className={styles.vtl} data-testid="timeline">
            {timelineRows}
            {timelineFoot && <p className={styles.foot}>{timelineFoot}</p>}
          </div>
        ) : (
          <p className={styles.help}>Fills in once the date is set.</p>
        )}
      </div>
      {!cover && !harvestDate && (
        <>
          <ForUx>
            <FigmaLink node="85809:88576">Figma</FigmaLink> counts days to harvest from the
            transplant date (its note says &quot;counted from transplant like seed
            catalogues&quot;). Today&apos;s app counts them from the seeding date (&quot;Days from
            seed to: Harvest&quot;). Is that change intended? For a transplanted planting, the
            estimated harvest moves later than today&apos;s app by the seedlings&apos; time in the
            nursery, for most crops
          </ForUx>
          <ForDevs>
            Stored day counts (built-in crops, varieties) count from seeding. If UX keeps
            Figma&apos;s count from transplant, what is subtracted to convert them: the crop&apos;s
            default transplant days (96 built-in transplanted crops have none), or this
            planting&apos;s own time from sowing to its transplant date?
          </ForDevs>
        </>
      )}
      <FigmaVsUx>
        With one planting, does the timeline show a bar in labelled phases (Seed, Germinate,
        Harvest: <FigmaLink node="85809:87651">Figma S2.3</FigmaLink>) or a plain bar, as for
        several plantings (<FigmaLink node="85809:88640">Figma F2.5</FigmaLink>, <UxLink />
        )?
      </FigmaVsUx>
      <ForUx>
        Does the timeline keep the Germinate phase (
        <FigmaLink node="85809:87651">Figma S2.3</FigmaLink>)? No form asks for germination days
      </ForUx>
      <ForDevs>
        If it stays, where do germination days come from: the built-in crop&apos;s, a new farm_crop
        column, or the variety&apos;s?
      </ForDevs>
      <ForUx>
        Where does the farmer give a planting its optional name, and where is the name shown? No
        screen asks for it: not this form, not Edit details. Only the task list shows one
        (&quot;Carrot · second sowing&quot;, <FigmaLink node="85809:87350">Figma S4.1</FigmaLink>)
      </ForUx>
      {error && <p className={styles.errmsg}>{error}</p>}

      <CtaBar
        info={
          plantingIds.length > 1 ? (
            <>
              Creates <b>{taskWords.length * plantingIds.length} planned tasks</b>.
            </>
          ) : (
            <>
              Creates <b>{taskWords.join(', ').replace(/, ([^,]*)$/, ' and $1')}</b> tasks.
            </>
          )
        }
      >
        <button className={clsx(styles.btn, styles.ghost, styles.sm)} onClick={() => navigate(-1)}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.sm)}
          disabled={isLoading}
          onClick={create}
          data-testid="create-plantings"
        >
          {plantingIds.length > 1 ? `Create ${plantingIds.length} plantings` : 'Create planting'}
        </button>
      </CtaBar>

      {newVarietyOpen && (
        <NewVarietySheet
          farmCrop={farmCrop}
          fromPlan
          onClose={() => setNewVarietyOpen(false)}
          onAdded={(variety) => {
            setSelected((current) => [...current, variety.id]);
            setNewVarietyOpen(false);
          }}
        />
      )}

      {changing !== null && changingId !== undefined && (
        <Sheet onClose={() => setChanging(null)}>
          <h2>Where does {nameIn(changingId)} go?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            In the ground {formatShort(spanStart)} to{' '}
            {endOf(changingId) ? formatShort(endOf(changingId)) : 'no end date'}.
            {(() => {
              const others = plantingIds
                .filter((id) => keyOf(id) !== changing && locationOf(id) === finalId)
                .map(nameIn);
              return others.length
                ? ` ${others.join(' and ')} ${others.length > 1 ? 'stay' : 'stays'} in ${nameOf(finalId)}.`
                : '';
            })()}
          </p>
          <div className={styles.locrows} role="radiogroup" data-testid="move-options">
            {cropland
              .filter((location) => location.location_id !== nurseryId)
              .map((location) => {
                const current = location.location_id === locationOf(changingId);
                const others = plantingIds
                  .filter((id) => keyOf(id) !== changing && locationOf(id) === location.location_id)
                  .map(nameIn);
                const occ = changingOccupancy.find(
                  (item) => item.location_id === location.location_id,
                );
                const meta = current
                  ? `Now${others.length ? ` · with ${others.join(' and ')}` : ''}`
                  : occ
                    ? `${cropsIn(occ, farmCrops)} · ${occ.free > 0 ? `${pct(occ.free)} free` : 'nothing free'}`
                    : 'Free on these dates';
                return (
                  <button
                    key={location.location_id}
                    className={styles.locrow}
                    role="radio"
                    aria-checked={sheetPick === location.location_id}
                    onClick={() => setSheetPick(location.location_id)}
                  >
                    <span className={styles.dot} />
                    <span className={styles.main}>
                      <span className={styles.t}>{location.name}</span>
                      <span className={styles.m}>{meta}</span>
                    </span>
                  </button>
                );
              })}
          </div>
          <p className={styles.help}>
            Only {nameIn(changingId)} moves. Dates and the nursery stay shared.
          </p>
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setChanging(null)}
            >
              Cancel
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              disabled={sheetPick === locationOf(changingId)}
              data-testid="move-confirm"
              onClick={() => {
                setOverrides({ ...overrides, [changing]: sheetPick === finalId ? '' : sheetPick });
                setShares(
                  Object.fromEntries(Object.entries(shares).filter(([key]) => key !== changing)),
                );
                setChanging(null);
              }}
            >
              Move {nameIn(changingId)}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
