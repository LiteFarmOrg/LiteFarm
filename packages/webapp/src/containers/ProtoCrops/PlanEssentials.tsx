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
import { useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  LocationOccupancy,
  ProtoFarmCrop,
  StartingFrom,
  useAddPlantingsMutation,
  useGetFarmCropsQuery,
  useGetOccupancyQuery,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronDown,
  CtaBar,
  DateInput,
  FigmaVsUx,
  Seg,
  SelectInput,
  Sheet,
  Undecided,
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
} from './common';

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

export default function PlanEssentials() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { cropland, nameOf } = useCroplandLocations();
  const [addPlantings, { isLoading }] = useAddPlantingsMutation();

  const [selected, setSelected] = useState<VarietyId[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newVarietyOpen, setNewVarietyOpen] = useState(false);
  const [startingFrom, setStartingFrom] = useState<StartingFrom>('DIRECT_SEED');
  const [cover, setCover] = useState(false);
  const [sowingDate, setSowingDate] = useState(today());
  const [transplantDate, setTransplantDate] = useState('');
  const [nurseryId, setNurseryId] = useState('');
  const [finalId, setFinalId] = useState('');
  const [harvestDate, setHarvestDate] = useState('');
  const [terminationDate, setTerminationDate] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<string | null>(null);
  const [sheetPick, setSheetPick] = useState('');
  const [shareMode, setShareMode] = useState<'free' | 'custom' | null>(null);
  const [customShare, setCustomShare] = useState('');
  const [shares, setShares] = useState<Record<string, string>>({});
  const [splitEdit, setSplitEdit] = useState(false);
  const [error, setError] = useState('');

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
    return days != null && sowingDate ? addDays(sowingDate, days) : null;
  };
  const spanStart = transplant && transplantDate ? transplantDate : sowingDate;
  const ends = plantingIds.map(endOf);
  const windowEnd = ends.every(Boolean) ? (ends as string[]).reduce((max, end) => (end > max ? end : max)) : null;

  const { data: occupancy = [] } = useGetOccupancyQuery(
    { from: spanStart, to: windowEnd },
    { skip: !spanStart },
  );
  const occOf = (locationId: string) => occupancy.find((item) => item.location_id === locationId);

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

  const groupTotal = mainIds.reduce((sum, id) => sum + (mainShare(id) ?? 0), 0);
  const daysOfAll = plantingIds.map((id) => daysFor(id).days);
  const missingDays = !cover && daysOfAll.some((days) => days == null);

  const create = async () => {
    setError('');
    if (!finalId) {
      setError("Pick a location. A planting can't exist without one.");
      return;
    }
    if (mainOcc && mainIds.some((id) => !(Number(mainShare(id)) > 0))) {
      setError(`Set how much of ${nameOf(finalId)} ${crop} takes.`);
      return;
    }
    const explicitMain = Boolean(mainOcc) || splitEdit;
    const final_overrides = plantingIds
      .filter((id) => overrides[keyOf(id)] || (explicitMain && locationOf(id) === finalId) || typed(id) !== null)
      .map((id) => {
        const moved = locationOf(id) !== finalId;
        const share = moved
          ? typed(id) ?? (occOf(locationOf(id)) ? movedDefault(id) : null)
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
      sowing_date: sowingDate,
      transplant_date: transplant ? transplantDate || null : null,
      harvest_date: !cover && harvestDate ? harvestDate : null,
      termination_date: cover ? terminationDate || null : null,
      nursery: transplant && nurseryId ? { location_id: nurseryId } : null,
      final: { location_id: finalId },
      final_overrides,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(`${BASE}/${farm_crop_id}`);
  };

  const nameIn = (id: VarietyId) => (id === null ? (plantingIds.length > 1 ? 'No variety' : crop) : varietyName(farmCrop, id));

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
          {occ ? shareInput(id, movedDefault(id), `Share of ${nameOf(locationOf(id))}`) : <b>{pct(movedShare(id))}</b>}
        </div>
        {occ && (
          <p className={styles.help} style={{ margin: '-2px 0 8px' }}>
            {whoText(occ, farmCrops)} {occ.plantings.length > 1 ? 'are' : 'is'} in {nameOf(locationOf(id))} on these
            dates. {occ.free > 0 ? `${pct(occ.free)} is free.` : `Nothing is free. Set how much ${nameIn(id)} takes.`}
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
            {whoText(mainOcc, farmCrops)} {mainOcc.plantings.length > 1 ? 'are' : 'is'} in {nameOf(finalId)} on these
            dates. {mainOcc.free > 0 ? `${pct(mainOcc.free)} is free.` : 'Nothing is free.'}
          </p>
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
          <Undecided>
            &quot;on these dates&quot; = Planned or Active plantings whose final location is {nameOf(finalId)} and whose
            sowing (or transplant) to harvest overlaps this form&apos;s; the peak sum of their shares
          </Undecided>
        </div>
        <FigmaVsUx>
          Figma: one share field, &quot;Carrot 50% and Potato 35% are in Field 3&quot; under it; UX prototype: that line on top,
          the free amount in the button, a row per variety and an &quot;at most&quot; total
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
              <button className={styles.link} style={{ fontSize: 'inherit' }} onClick={() => setSplitEdit(true)}>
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
            <Undecided>even split: {evenEach}% each (floor to 2 decimals); Figma shows 34/33/33</Undecided>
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
          const name = id === null ? (plantingIds.length > 1 ? 'No variety' : crop) : varietyName(farmCrop, id);
          if (!end) {
            return (
              <div key={keyOf(id)} className={styles.r}>
                <span className={styles.n}>{name}</span>
                <span className={styles.help}>No {cover ? 'termination date' : 'harvest estimate'}</span>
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
      <Back to={`${BASE}/${farm_crop_id}/start`}>Plan or log</Back>
      <div className={styles.head}>
        <h1>Plan essentials</h1>
      </div>

      <div className={styles.field}>
        <span className={styles.lab}>Crop</span>
        <div className={clsx(styles.inp, styles.inpRo)}>
          <span className={styles.rotext}>{crop}</span>
        </div>
        <p className={styles.tealHelp}>{lifeText(farmCrop)} · set on the crop</p>
      </div>
      <FigmaVsUx>Figma: &quot;change&quot; link beside the crop, and the fields in the order Location, Sowing date, Starting from; UX prototype: no change link, Starting from first and Location last</FigmaVsUx>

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
          <div className={styles.panel} role="listbox" aria-multiselectable="true" data-testid="variety-panel">
            <span className={styles.plab}>
              {farmCrop.varieties.length ? `${crop} varieties on your farm` : `No ${crop} varieties on your farm yet`}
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
      {!selected.length && <Undecided>nothing picked = one planting with No variety</Undecided>}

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
          <Undecided>where the cover crop question sits; Figma S2.8 not read for this prototype</Undecided>
        </>
      )}

      <div className={styles.field}>
        <span className={styles.lab}>Starting from</span>
        <Seg value={startingFrom} options={STARTING_FROM} onChange={setStartingFrom} />
      </div>
      {startingFrom === 'SEEDLING' && (
        <Undecided>Seedling: Figma draws no fields; one Planting task, straight into the final location</Undecided>
      )}

      <div className={styles.field}>
        <label className={styles.lab}>{dateLabelFor(startingFrom)}</label>
        <DateInput value={sowingDate} onChange={setSowingDate} testId="sowing-date" />
        <p className={styles.help}>Past dates are fine.</p>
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
          {!nurseryId && <Undecided>no nursery: a nursery row with no location; Transplant task still made</Undecided>}
          {nurseryId && plantingIds.length > 1 && (
            <Undecided>
              nursery share split evenly too ({floor2(100 / plantingIds.length)}% each); Figma shows none
            </Undecided>
          )}
          <div className={styles.field}>
            <label className={styles.lab}>Transplant date</label>
            <DateInput value={transplantDate} onChange={setTransplantDate} testId="transplant-date" />
          </div>
          <FigmaVsUx>Figma: &quot;Transplant date / window&quot;; UX prototype: &quot;Transplant date&quot;, one date</FigmaVsUx>
        </>
      )}

      <div className={styles.field}>
        <label className={styles.lab}>{transplant ? 'Final field location' : 'Location'}</label>
        <SelectInput
          value={finalId}
          onChange={(value) => {
            setFinalId(value);
            setShareMode(null);
          }}
          options={cropland.map((location) => ({ v: location.location_id, t: location.name }))}
          placeholder="Pick a field or garden"
          testId="final-location"
        />
        {plantingIds.length > 1 && (
          <p className={styles.help}>For every variety, unless you change one in the share list.</p>
        )}
      </div>

      {cover ? (
        <div className={styles.field}>
          <label className={styles.lab}>Termination date</label>
          <DateInput value={terminationDate} onChange={setTerminationDate} testId="termination-date" />
        </div>
      ) : (
        missingDays && (
          <>
            <div className={styles.field}>
              <label className={styles.lab}>Harvest date</label>
              <DateInput value={harvestDate} onChange={setHarvestDate} testId="harvest-date" />
            </div>
            <Undecided>
              no days to harvest on a picked variety or the crop: one harvest date for every planting in the form
            </Undecided>
          </>
        )
      )}

      {shareBlock}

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
        <Undecided>days to harvest counted from sowing; F2.3 and the UX prototype count from transplant</Undecided>
      )}
      <FigmaVsUx>Figma S2.3: one bar in phases (Seed, Germinate, Harvest); Figma F2.5 and the UX prototype: one bar per variety</FigmaVsUx>
      {plantingIds.length > 1 && (
        <Undecided>
          the {plantingIds.length} plantings are &quot;planned together&quot; (one management_plan_group); no name asked, each
          is named after its variety
        </Undecided>
      )}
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
          disabled={isLoading || !sowingDate}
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
            In the ground {formatShort(spanStart)} to {endOf(changingId) ? formatShort(endOf(changingId)) : 'no end date'}.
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
                const occ = occOf(location.location_id);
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
          <p className={styles.help}>Only {nameIn(changingId)} moves. Dates and the nursery stay shared.</p>
          <Undecided>what&apos;s free in each location uses the whole form&apos;s dates, not this variety&apos;s alone</Undecided>
          <div className={styles.acts}>
            <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={() => setChanging(null)}>
              Cancel
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              disabled={sheetPick === locationOf(changingId)}
              data-testid="move-confirm"
              onClick={() => {
                setOverrides({ ...overrides, [changing]: sheetPick === finalId ? '' : sheetPick });
                setShares(Object.fromEntries(Object.entries(shares).filter(([key]) => key !== changing)));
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
