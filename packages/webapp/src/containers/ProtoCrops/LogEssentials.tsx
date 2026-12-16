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
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  LogStartingFrom,
  useGetFarmCropsQuery,
  useLogPlantingsMutation,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronDown,
  CtaBar,
  DateInput,
  addDays,
  formatDate,
  FigmaLink,
  ForUx,
  Seg,
  SelectInput,
  cropName,
  errorText,
  lifeText,
  styles,
  today,
  useCarriedLocation,
  useCroplandLocations,
  varietyName,
} from './common';
import { daysOf } from './harvestEstimate';

type VarietyId = string | null;
type DateMode = 'day' | 'month' | 'unknown';
const keyOf = (id: VarietyId) => id ?? 'none';

const STARTING_FROM: { v: LogStartingFrom; t: string }[] = [
  { v: 'DIRECT_SEED', t: 'Direct seed' },
  { v: 'SEED_TRANSPLANT', t: 'Seed → transplant' },
  { v: 'SEEDLING', t: 'Seedling' },
  { v: 'NOT_SURE', t: 'Not sure' },
];

export default function LogEssentials() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { cropland } = useCroplandLocations();
  const { location_id: carriedLocationId } = useCarriedLocation();
  const [logPlantings, { isLoading }] = useLogPlantingsMutation();

  const [params] = useSearchParams();
  const [selected, setSelected] = useState<VarietyId[]>(
    params.get('variety') ? [params.get('variety')] : [],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newVarietyOpen, setNewVarietyOpen] = useState(false);
  const [locationId, setLocationId] = useState(carriedLocationId ?? '');
  const [dateMode, setDateMode] = useState<DateMode>('day');
  const [date, setDate] = useState('');
  const [month, setMonth] = useState('');
  const [age, setAge] = useState('');
  const [harvestedOn, setHarvestedOn] = useState('');
  const [amount, setAmount] = useState('');
  const [nextHarvest, setNextHarvest] = useState('');
  const [otherLocations, setOtherLocations] = useState<string[]>([]);
  const [startingFrom, setStartingFrom] = useState<LogStartingFrom>('DIRECT_SEED');
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);
  const perennial = farmCrop.lifecycle === 'PERENNIAL';
  const plantingIds: VarietyId[] = selected.length ? selected : [null];
  const sowingDate =
    dateMode === 'day' ? date || null : dateMode === 'month' && month ? `${month}-01` : null;
  const dateLabel =
    perennial || startingFrom === 'SEEDLING' || startingFrom === 'NOT_SURE'
      ? 'Planting date'
      : 'Sowing date';

  const toggle = (id: VarietyId) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  const pickerName = (id: VarietyId) => (id === null ? 'No variety' : varietyName(farmCrop, id));

  const daysSource = (id: VarietyId) =>
    id && farmCrop.varieties.find((variety) => variety.id === id)?.days_to_harvest != null
      ? varietyName(farmCrop, id)
      : crop;

  const askNextHarvest =
    perennial &&
    plantingIds.some((id) => {
      const days = daysOf(farmCrop, id);
      return !sowingDate || days == null || addDays(sowingDate, days) < today();
    });

  const validate = () => {
    const found: Partial<Record<'date' | 'loc' | 'others' | 'harvested' | 'next', string>> = {};
    if (!locationId) {
      found.loc = "Pick a location. A planting can't exist without one.";
    }
    if (otherLocations.some((id) => !id)) {
      found.others = 'Pick a location, or remove the row.';
    } else if (new Set([locationId, ...otherLocations]).size !== otherLocations.length + 1) {
      found.others = 'Each location once.';
    }
    if (dateMode !== 'unknown') {
      if (!sowingDate) {
        found.date = dateMode === 'month' ? 'Pick a month.' : 'Pick a date.';
      } else if (sowingDate > today()) {
        found.date = 'That date is in the future. To plan ahead, go back and pick Plan ahead.';
      }
    }
    if (askNextHarvest && !nextHarvest) {
      found.next = 'Pick the date of the next harvest.';
    } else if (askNextHarvest && nextHarvest < today()) {
      found.next = 'The next harvest can’t be in the past.';
    }
    if (harvestedOn > today()) {
      found.harvested = "Harvested on can't be in the future.";
    } else if (harvestedOn && sowingDate && harvestedOn < sowingDate) {
      found.harvested = 'Harvest comes after sowing.';
    }
    return found;
  };
  const errors = tried ? validate() : {};

  const withHarvestTask = sowingDate
    ? plantingIds.filter((id) => daysOf(farmCrop, id) != null).length
    : 0;
  const single = plantingIds.length === 1;
  const plantingCount = plantingIds.length * (perennial ? otherLocations.length + 1 : 1);
  const tasksLine = perennial
    ? `Saves as Active. Creates ${plantingCount === 1 ? 'a Harvest task' : `${plantingCount} Harvest tasks`}.`
    : harvestedOn
      ? 'Harvested on is filled, so this saves as Past · Harvested, with a completed Harvest task.'
      : withHarvestTask
        ? `Creates ${withHarvestTask > 1 ? `${withHarvestTask} Harvest tasks` : 'a Harvest task'} from the days to harvest. No tasks for what already happened.`
        : 'No tasks for what already happened.';

  const save = async () => {
    setError('');
    setTried(true);
    if (Object.keys(validate()).length) {
      return;
    }
    const result = await logPlantings({
      farm_crop_id,
      variety_ids: plantingIds,
      starting_from: perennial ? 'NOT_SURE' : startingFrom,
      ...(startingFrom === 'SEEDLING'
        ? { planting_date: sowingDate }
        : { sowing_date: sowingDate }),
      sowing_date_precision: dateMode === 'month' ? 'MONTH' : 'DAY',
      approximate_age: perennial ? age.trim() || null : null,
      location_id: locationId,
      harvested_on: perennial ? null : harvestedOn || null,
      amount: !perennial && harvestedOn && single && amount ? Number(amount) : null,
      ...(perennial && otherLocations.length && { other_location_ids: otherLocations }),
      next_harvest_date: askNextHarvest ? nextHarvest : null,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(
      result.data.length === 1
        ? `${BASE}/planting/${result.data[0].id}`
        : `${BASE}/${farm_crop_id}`,
    );
  };

  const dateLinks = (
    <span style={{ marginLeft: 'auto', display: 'flex', gap: 12 }}>
      {dateMode !== 'month' && (
        <button
          className={styles.link}
          style={{ fontSize: 12 }}
          onClick={() => setDateMode('month')}
          data-testid="date-month"
        >
          I only know the month
        </button>
      )}
      {dateMode !== 'day' && (
        <button
          className={styles.link}
          style={{ fontSize: 12 }}
          onClick={() => setDateMode('day')}
          data-testid="date-day"
        >
          I know the day
        </button>
      )}
      {perennial && dateMode !== 'unknown' && (
        <button
          className={styles.link}
          style={{ fontSize: 12 }}
          onClick={() => setDateMode('unknown')}
          data-testid="date-unknown"
        >
          I don&apos;t know
        </button>
      )}
    </span>
  );

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/${farm_crop_id}/start`}>Plan or log</Back>
      <div className={styles.head}>
        <h1>Log essentials</h1>
        <p className={styles.sub}>Already in the ground, or already harvested.</p>
      </div>

      <div className={styles.field}>
        <span className={styles.lab}>Crop</span>
        <div className={clsx(styles.inp, styles.inpRo)}>
          <span className={styles.rotext}>{crop}</span>
        </div>
        <p className={styles.tealHelp}>{lifeText(farmCrop)} · set on the crop</p>
      </div>
      {farmCrop.can_be_cover_crop && (
        <ForUx>
          Should the Log form ask &quot;Is this being grown as a cover crop?&quot;, as the Plan form
          does? <FigmaLink node="85809:89565">Figma F3.4</FigmaLink> doesn&apos;t ask it, so a
          logged {crop} planting always ends with a harvest
        </ForUx>
      )}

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

      <div className={styles.field}>
        <label className={styles.lab}>Location</label>
        <SelectInput
          value={locationId}
          onChange={setLocationId}
          options={cropland.map((location) => ({ v: location.location_id, t: location.name }))}
          placeholder="Pick a field or garden"
          testId="log-location"
          error={Boolean(errors.loc)}
        />
        {errors.loc && <p className={styles.errmsg}>{errors.loc}</p>}
        {perennial &&
          otherLocations.map((other, index) => (
            <div key={index} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <SelectInput
                  value={other}
                  onChange={(value) =>
                    setOtherLocations(otherLocations.map((id, at) => (at === index ? value : id)))
                  }
                  options={cropland.map((location) => ({
                    v: location.location_id,
                    t: location.name,
                  }))}
                  placeholder="Pick a field or garden"
                  testId={`log-location-${index + 1}`}
                  error={Boolean(errors.others) && !other}
                />
              </div>
              <button
                className={styles.link}
                onClick={() => setOtherLocations(otherLocations.filter((_, at) => at !== index))}
                aria-label="Remove this location"
                data-testid={`log-location-remove-${index + 1}`}
              >
                Remove
              </button>
            </div>
          ))}
        {perennial && (
          <button
            className={styles.link}
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setOtherLocations([...otherLocations, ''])}
            data-testid="log-location-add"
          >
            + Also growing in another location
          </button>
        )}
        {errors.others && <p className={styles.errmsg}>{errors.others}</p>}
        {perennial && otherLocations.length > 0 && (
          <p className={styles.help}>
            Each location becomes its own planting, with the same variety and date.
          </p>
        )}
      </div>
      <ForUx>
        We decided that a logged planting takes all of its location (split evenly when several
        varieties are logged together): no Figma screen gives the Log form a share (
        <FigmaLink node="85809:89565">Figma F3.4</FigmaLink>). Is that right, or should it ask a
        share when the location already has plantings, as the Plan form does?
      </ForUx>

      <div className={styles.field}>
        <span className={styles.lab}>
          {dateLabel}
          {dateLinks}
        </span>
        {dateMode === 'day' && (
          <DateInput
            value={date}
            onChange={setDate}
            testId="log-date"
            error={Boolean(errors.date)}
          />
        )}
        {dateMode === 'month' && (
          <div className={clsx(styles.inp, errors.date && styles.inpErr)}>
            <input
              type="month"
              value={month}
              max={today().slice(0, 7)}
              onChange={(event) => setMonth(event.target.value)}
              data-testid="log-month"
            />
          </div>
        )}
        {dateMode === 'unknown' && (
          <div className={clsx(styles.inp, styles.inpRo)}>
            <span className={styles.placeholder}>Not known</span>
          </div>
        )}
        {errors.date && <p className={styles.errmsg}>{errors.date}</p>}
        {!errors.date && dateMode === 'month' && (
          <p className={styles.help}>Saved as approximate, to the month.</p>
        )}
      </div>
      <ForUx>
        We added &quot;I only know the month&quot; for the approximate start date decided on Nov 26.
        No Figma screen shows how the farmer gives only a month (
        <FigmaLink node="85809:86925">Figma S2.6</FigmaLink> draws only &quot;I don&apos;t
        know&quot;, for a perennial). Is this the right way to ask it?
      </ForUx>

      {perennial && (
        <div className={styles.field}>
          <label className={styles.lab}>
            Approximate age <span className={styles.opt}>Optional</span>
          </label>
          <div className={styles.inp}>
            <input
              value={age}
              onChange={(event) => setAge(event.target.value)}
              placeholder="e.g. roughly 15 years"
              data-testid="log-age"
            />
          </div>
        </div>
      )}

      {perennial && !askNextHarvest && sowingDate && (
        <div className={styles.field}>
          <span className={styles.lab}>First harvest</span>
          {plantingIds.map((id) => (
            <div
              key={id ?? 'none'}
              className={clsx(styles.inp, styles.inpRo)}
              data-testid="log-first-harvest"
            >
              {plantingIds.length > 1 && `${pickerName(id)}: `}
              {formatDate(addDays(sowingDate, daysOf(farmCrop, id)!))}
            </div>
          ))}
          <p className={styles.help}>
            {plantingIds.length > 1
              ? "From the planting date and each variety's days to first harvest."
              : `From the planting date and ${daysSource(plantingIds[0])}'s ${daysOf(farmCrop, plantingIds[0])} days to first harvest.`}{' '}
            It stays Active for as long as it grows.
          </p>
        </div>
      )}

      {askNextHarvest && (
        <>
          <div className={styles.field}>
            <label className={styles.lab}>Next harvest</label>
            <DateInput
              value={nextHarvest}
              onChange={setNextHarvest}
              testId="log-next-harvest"
              error={Boolean(errors.next)}
            />
            {errors.next ? (
              <p className={styles.errmsg}>{errors.next}</p>
            ) : (
              <p className={styles.help}>
                It stays Active for as long as it grows. A Harvest task is set for this date, and a
                new one after each harvest.
              </p>
            )}
          </div>
        </>
      )}

      {!perennial && (
        <div className={styles.field}>
          <span className={styles.lab}>Starting from</span>
          <Seg value={startingFrom} options={STARTING_FROM} onChange={setStartingFrom} />
        </div>
      )}
      {!perennial && startingFrom === 'SEED_TRANSPLANT' && (
        <ForUx>
          Is a logged Seed → transplant planting already transplanted? We save it in this location
          with no seedling location and no Transplant task, because{' '}
          <FigmaLink node="85809:89565">Figma F3.4</FigmaLink> asks neither. Should the Log form ask
          whether the seedlings are still in the nursery?
        </ForUx>
      )}

      {!perennial && (
        <div className={styles.field}>
          <label className={styles.lab}>
            Harvested on <span className={styles.opt}>Optional</span>
          </label>
          <DateInput
            value={harvestedOn}
            onChange={setHarvestedOn}
            testId="log-harvested-on"
            error={Boolean(errors.harvested)}
          />
          {errors.harvested ? (
            <p className={styles.errmsg}>{errors.harvested}</p>
          ) : (
            <p className={styles.help}>Leave empty if it is still growing.</p>
          )}
        </div>
      )}
      {!perennial && harvestedOn && single && (
        <div className={styles.field}>
          <label className={styles.lab}>
            Amount harvested <span className={styles.opt}>Optional</span>
          </label>
          <span className={styles.inp}>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              data-testid="log-amount"
            />
            <span className={styles.unit}>kg</span>
          </span>
        </div>
      )}
      {!perennial && harvestedOn && !single && (
        <ForUx>
          With several varieties, does the Log form ask an amount harvested for each? We ask none:{' '}
          <FigmaLink node="85809:86849">Figma S2.4</FigmaLink> draws one variety
        </ForUx>
      )}

      {error && <p className={styles.errmsg}>{error}</p>}

      <CtaBar info={tasksLine}>
        <button className={clsx(styles.btn, styles.ghost, styles.sm)} onClick={() => navigate(-1)}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.sm)}
          disabled={isLoading}
          onClick={save}
          data-testid="save-log"
        >
          {!perennial && harvestedOn
            ? 'Save as Harvested'
            : plantingCount > 1
              ? `Save ${plantingCount} plantings`
              : 'Save planting'}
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
    </div>
  );
}
