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
import clsx from 'clsx';
import {
  PlantingEdit,
  ProtoFarmCrop,
  ProtoPlanting,
  useEditPlantingMutation,
  useGetFarmCropsQuery,
} from '../../store/api/cropPlanProtoApi';
import { useOccupancy } from './farmReads';
import { daysOf, estimateHarvest } from './harvestEstimate';
import {
  DateInput,
  ForUx,
  SelectInput,
  Sheet,
  addDays,
  cropName,
  daysBetween,
  errorText,
  pct,
  styles,
  useCroplandLocations,
  varietyName,
  startOf,
} from './common';

const NO_VARIETY = 'none';
const taskWord = (key: string) => {
  const words = key
    .replace(/_TASK$/, '')
    .replace(/_/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const day = (date: string | null | undefined) => (date ? date.slice(0, 10) : '');

export default function EditDetailsSheet({
  planting,
  farmCrop,
  onClose,
}: {
  planting: ProtoPlanting;
  farmCrop: ProtoFarmCrop | undefined;
  onClose: () => void;
}) {
  const { cropland, nameOf } = useCroplandLocations();
  const [editPlanting, { isLoading: saving }] = useEditPlantingMutation();
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const transplanted = planting.starting_from === 'SEED_TRANSPLANT';
  const transplantDone = planting.tasks.some(
    (task) => task.type === 'TRANSPLANT_TASK' && task.completed,
  );
  const inFinalLocation = planting.status === 'ACTIVE' && (!transplanted || transplantDone);
  const perennial = farmCrop?.lifecycle === 'PERENNIAL';
  const nextHarvestTask = planting.tasks.find(
    (task) => task.type === 'HARVEST_TASK' && !task.completed && !task.abandoned,
  );
  const shownEnd = day(
    planting.cover_crop
      ? planting.termination_date
      : perennial
        ? (nextHarvestTask?.due_date ?? planting.harvest_date)
        : planting.harvest_date,
  );

  const [name, setName] = useState(planting.name ?? '');
  const [variety, setVariety] = useState(planting.variety_id ?? NO_VARIETY);
  const [sowing, setSowing] = useState(day(startOf(planting)));
  const [transplant, setTransplant] = useState(day(planting.transplant_date));
  const [end, setEnd] = useState(shownEnd);
  const [nursery, setNursery] = useState(planting.nursery?.location_id ?? '');
  const [location, setLocation] = useState(planting.final.location_id ?? '');
  const [share, setShare] = useState(String(planting.final.share_percent ?? 100));
  const [change, setChange] = useState<'CORRECTION' | 'MOVE' | null>(null);
  const [error, setError] = useState('');

  const varietyId = variety === NO_VARIETY ? null : variety;
  const days = daysOf(farmCrop, varietyId);
  const moved = location !== planting.final.location_id;
  const askChange = moved && inFinalLocation;
  const oldPlace = nameOf(planting.final.location_id);
  const sharedTask = planting.tasks.find(
    (task) =>
      task.location_id === planting.final.location_id &&
      (task.shared_with ?? []).some((other) => other.location_id === planting.final.location_id),
  );
  const sharedWith = (sharedTask?.shared_with ?? []).find(
    (other) => other.location_id === planting.final.location_id,
  );

  const { data: occupancy = [] } = useOccupancy(
    { from: transplanted ? transplant || sowing : sowing, to: end || null },
    { skip: !sowing || !location },
  );
  const occ = occupancy.find((other) => other.location_id === location);
  const others = occ?.plantings.filter((other) => other.id !== planting.id) ?? [];
  const mine = occ?.plantings.find((other) => other.id === planting.id);
  const free = occ ? Math.max(0, 100 - (occ.used - (mine?.share_percent ?? 0))) : 100;

  const reestimate = (variety_id: string | null, sowingDate: string, transplantDate: string) => {
    const estimate = estimateHarvest(
      farmCrop,
      variety_id,
      planting.starting_from,
      sowingDate,
      transplantDate,
    );
    if (!planting.cover_crop && !perennial && estimate) {
      setEnd(estimate);
    }
  };

  const onSowing = (value: string) => {
    if (sowing && value) {
      const shift = daysBetween(sowing, value);
      if (transplant) {
        setTransplant(addDays(transplant, shift));
      }
      if (end && !perennial) {
        setEnd(addDays(end, shift));
      }
    }
    setSowing(value);
  };

  const save = async () => {
    setError('');
    if (askChange && !change) {
      setError(`Say whether the planting was always in ${nameOf(location)} or was moved.`);
      return;
    }
    const body: PlantingEdit = {};
    if ((name.trim() || null) !== planting.name) {
      body.name = name.trim() || null;
    }
    if (varietyId !== planting.variety_id) {
      body.variety_id = varietyId;
    }
    if (sowing !== day(startOf(planting))) {
      if (planting.starting_from === 'SEEDLING') {
        body.planting_date = sowing;
      } else {
        body.sowing_date = sowing;
      }
    }
    if (transplanted && transplant !== day(planting.transplant_date)) {
      body.transplant_date = transplant;
    }
    if (planting.cover_crop && end !== day(planting.termination_date)) {
      body.termination_date = end;
    }
    if (!planting.cover_crop && end !== shownEnd) {
      body.harvest_date = end || null;
    }
    if (
      transplanted &&
      planting.status === 'PLANNED' &&
      nursery !== (planting.nursery?.location_id ?? '')
    ) {
      body.nursery_location_id = nursery || null;
    }
    if (moved || Number(share) !== planting.final.share_percent) {
      body.final = { location_id: location, share_percent: Number(share) };
      if (moved) {
        body.location_change = askChange ? change! : 'CORRECTION';
      }
    }
    const result = await editPlanting({ id: planting.id, ...body });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    onClose();
  };

  const varietyOptions = [
    ...(farmCrop?.varieties ?? []).map((other) => ({
      v: other.id,
      t: `${other.name}${other.days_to_harvest != null ? ` · ${other.days_to_harvest} days` : ''}`,
    })),
    {
      v: NO_VARIETY,
      t: `No variety${farmCrop?.days_to_harvest != null ? ` · ${farmCrop.days_to_harvest} days` : ''}`,
    },
  ];

  return (
    <Sheet onClose={onClose}>
      <h2>Edit details</h2>
      <div className={styles.field}>
        <label className={styles.lab}>
          Name <span className={styles.opt}>Optional</span>
        </label>
        <div className={styles.inp}>
          <input
            value={name}
            maxLength={40}
            placeholder="e.g. second sowing"
            onChange={(event) => setName(event.target.value)}
            data-testid="edit-name"
          />
        </div>
        <p className={styles.help}>Shows after the crop name, in lists and tasks.</p>
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>Variety</label>
        <SelectInput
          value={variety}
          onChange={(value) => {
            setVariety(value);
            reestimate(value === NO_VARIETY ? null : value, sowing, transplant);
          }}
          options={varietyOptions}
          placeholder="Variety"
          testId="edit-variety"
        />
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          {transplanted
            ? 'Seedling sowing date'
            : planting.starting_from === 'SEEDLING'
              ? 'Planting date'
              : 'Sowing date'}
        </label>
        <DateInput value={sowing} onChange={onSowing} testId="edit-sowing" />
      </div>
      {transplanted && (
        <div className={styles.field}>
          <label className={styles.lab}>Transplant date</label>
          <DateInput
            value={transplant}
            onChange={(value) => {
              setTransplant(value);
              reestimate(varietyId, sowing, value);
            }}
            testId="edit-transplant"
          />
        </div>
      )}
      {transplanted && planting.status === 'PLANNED' && (
        <div className={styles.field}>
          <label className={styles.lab}>
            Seedling location <span className={styles.opt}>Optional</span>
          </label>
          <SelectInput
            value={nursery}
            onChange={setNursery}
            options={cropland
              .filter((other) => other.location_id !== location)
              .map((other) => ({ v: other.location_id, t: other.name }))}
            placeholder="Greenhouse, nursery, or add it later"
            testId="edit-nursery"
          />
        </div>
      )}
      <div className={styles.field}>
        <label className={styles.lab}>Location</label>
        <SelectInput
          value={location}
          onChange={(value) => {
            setLocation(value);
            setChange(null);
          }}
          options={cropland.map((other) => ({ v: other.location_id, t: other.name }))}
          placeholder="Pick a location"
          testId="edit-location"
        />
      </div>
      {askChange && (
        <div className={styles.field} data-testid="edit-location-change">
          <span className={styles.lab}>
            What happened? {cropName(farmCrop)} is in the ground in{' '}
            {nameOf(planting.final.location_id)}.
          </span>
          <div className={styles.rows}>
            {(
              [
                [
                  'CORRECTION',
                  'It was always there',
                  `A correction: the planting and its tasks move to ${nameOf(location)}.`,
                ],
                [
                  'MOVE',
                  'I moved it',
                  `Recorded as a transplant today, from ${nameOf(planting.final.location_id)} to ${nameOf(location)}. Its open tasks follow it.`,
                ],
              ] as const
            ).map(([value, label, detail]) => (
              <button
                key={value}
                className={clsx(styles.row, change === value && styles.rowPicked)}
                aria-pressed={change === value}
                onClick={() => {
                  setChange(value);
                  setError('');
                }}
                data-testid={`edit-change-${value}`}
              >
                <span className={styles.main}>
                  <span className={styles.t}>{label}</span>
                  <span className={styles.m}>{detail}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {askChange && change === 'CORRECTION' && transplanted && (
        <ForUx>
          {cropName(farmCrop)} was started in{' '}
          {planting.nursery?.location_id
            ? nameOf(planting.nursery.location_id)
            : 'its seedling location'}{' '}
          and transplanted here. The transplant and the work done here move to {nameOf(location)};
          the seeding and the work done in{' '}
          {planting.nursery?.location_id
            ? nameOf(planting.nursery.location_id)
            : 'the seedling location'}{' '}
          stay there. Is that right?
        </ForUx>
      )}
      {askChange && change === 'CORRECTION' && sharedTask && sharedWith && (
        <ForUx>
          {taskWord(sharedTask.task_type.task_translation_key)} is shared with {sharedWith.name},
          still in {oldPlace}. We add {nameOf(location)} to the task, so it shows both places. Is
          that right?
        </ForUx>
      )}
      <div className={styles.field}>
        <label className={styles.lab}>Share of {nameOf(location)}</label>
        <span className={styles.inp} style={{ width: 110 }}>
          <input
            type="number"
            inputMode="decimal"
            min="1"
            max="100"
            value={share}
            onChange={(event) => setShare(event.target.value)}
            data-testid="edit-share"
          />
          <span className={styles.unit}>%</span>
        </span>
        {others.length > 0 && (
          <p className={styles.help} data-testid="edit-share-note">
            {others
              .map((other) => {
                const crop = farmCrops.find((one) => one.id === other.farm_crop_id);
                return `${cropName(crop)}${
                  other.variety_id ? ` ${varietyName(crop, other.variety_id)}` : ''
                } ${pct(other.share_percent)}`;
              })
              .join(', ')}{' '}
            {others.length > 1 ? 'are' : 'is'} in {nameOf(location)} on these dates.{' '}
            {free > 0 ? `${pct(free)} is free.` : 'Nothing is free.'}
          </p>
        )}
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          {planting.cover_crop
            ? 'Termination date'
            : perennial
              ? 'Next harvest'
              : 'Estimated harvest'}
        </label>
        <DateInput value={end} onChange={setEnd} testId="edit-end" />
        {!planting.cover_crop && !perennial && (
          <p className={styles.help}>
            {days != null
              ? `Estimated from ${
                  varietyId ? varietyName(farmCrop, varietyId) : cropName(farmCrop)
                }'s ${days} days to harvest.`
              : 'Neither the crop nor the variety has days to harvest.'}
          </p>
        )}
        {!planting.cover_crop && perennial && (
          <ForUx>
            In the UX prototype, Edit details has no harvest date: a new planting date moves the
            first Harvest task, if no one is assigned, until the first harvest. Here, Edit details
            shows Next harvest for you to change, and a new planting date leaves it. Which should it
            be?
          </ForUx>
        )}
      </div>
      <p className={styles.help}>
        Unassigned tasks move with the dates. Assigned tasks keep theirs.
      </p>
      {error && <p className={styles.errmsg}>{error}</p>}
      <div className={styles.acts}>
        <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={onClose}>
          Discard
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.md)}
          onClick={save}
          disabled={saving || !sowing || !location}
          data-testid="edit-save"
        >
          Save changes
        </button>
      </div>
    </Sheet>
  );
}
