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
  ProtoFarmCrop,
  ProtoPlanting,
  useEditPlantingMutation,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import { daysOf, estimateHarvest } from './harvestEstimate';
import { Sheet, cropName, errorText, formatShort, styles, startOf } from './common';

const NO_VARIETY = 'none';
const STATUS_WORDS: Record<string, string> = { PLANNED: 'Planned', ACTIVE: 'Active' };

export default function VarietyPickSheet({
  planting,
  farmCrop,
  locationName,
  onClose,
}: {
  planting: ProtoPlanting;
  farmCrop: ProtoFarmCrop | undefined;
  locationName: string;
  onClose: () => void;
}) {
  const [editPlanting, { isLoading: saving }] = useEditPlantingMutation();
  const [picked, setPicked] = useState(planting.variety_id ?? NO_VARIETY);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const pickedId = picked === NO_VARIETY ? null : picked;
  const crop = cropName(farmCrop);
  const nameOfPick = (id: string | null) =>
    id ? (farmCrop?.varieties.find((other) => other.id === id)?.name ?? '') : 'No variety';
  const daysText = (id: string | null) => {
    const own = id ? farmCrop?.varieties.find((other) => other.id === id)?.days_to_harvest : null;
    if (own != null) {
      return `${own} days`;
    }
    return farmCrop?.days_to_harvest != null
      ? `${farmCrop.days_to_harvest} days · from ${crop}`
      : '';
  };

  const harvestTask = planting.tasks.find((task) => task.type === 'HARVEST_TASK');
  const oldHarvest = planting.harvest_date?.slice(0, 10) ?? null;
  const newHarvest = planting.cover_crop
    ? null
    : estimateHarvest(
        farmCrop,
        pickedId,
        planting.starting_from,
        startOf(planting) ?? '',
        planting.transplant_date ?? '',
      );
  const harvestMoves = Boolean(newHarvest && oldHarvest && newHarvest !== oldHarvest);
  const daysFrom = (id: string | null) => {
    if (daysOf(farmCrop, id) == null) {
      return 'set by hand';
    }
    const own = id ? farmCrop?.varieties.find((other) => other.id === id)?.days_to_harvest : null;
    return `${daysOf(farmCrop, id)} days, ${own != null ? nameOfPick(id) : crop}`;
  };

  const save = async () => {
    setError('');
    const result = await editPlanting({
      id: planting.id,
      variety_id: pickedId,
      ...(harvestMoves && { harvest_date: newHarvest }),
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    onClose();
  };

  if (adding && farmCrop) {
    return (
      <NewVarietySheet
        farmCrop={farmCrop}
        fromPlan={false}
        onClose={() => setAdding(false)}
        onAdded={(variety) => {
          setPicked(variety.id);
          setAdding(false);
        }}
      />
    );
  }

  return (
    <Sheet onClose={onClose}>
      <h2>Which variety is this?</h2>
      <p className={styles.sub} style={{ margin: 0 }}>
        {locationName} · {STATUS_WORDS[planting.status] ?? planting.status}. You can change it again
        later.
      </p>
      <div className={styles.rows}>
        {[...(farmCrop?.varieties ?? []).map((variety) => variety.id), NO_VARIETY].map((id) => {
          const varietyId = id === NO_VARIETY ? null : id;
          return (
            <button
              key={id}
              className={clsx(styles.row, picked === id && styles.rowPicked)}
              role="radio"
              aria-checked={picked === id}
              onClick={() => setPicked(id)}
              data-testid={`pick-variety-${id}`}
            >
              <span className={styles.main}>
                <span className={styles.t}>{nameOfPick(varietyId)}</span>
              </span>
              <span className={styles.m}>{daysText(varietyId)}</span>
            </button>
          );
        })}
      </div>
      <button
        className={clsx(styles.link)}
        onClick={() => setAdding(true)}
        data-testid="pick-new-variety"
      >
        + New variety
      </button>
      {harvestMoves && (
        <p className={clsx(styles.help, styles.note)} data-testid="pick-harvest-note">
          Harvest moves from {formatShort(oldHarvest)} ({daysFrom(planting.variety_id)}) to{' '}
          {formatShort(newHarvest)} ({daysFrom(pickedId)}).{' '}
          {harvestTask && !harvestTask.completed && !harvestTask.abandoned
            ? harvestTask.assignee
              ? `The Harvest task is assigned to ${harvestTask.assignee.first_name}, so it keeps its date.`
              : 'The unassigned Harvest task moves too.'
            : ''}
        </p>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
      <button
        className={clsx(styles.btn, styles.primary, styles.block)}
        onClick={save}
        disabled={saving || pickedId === planting.variety_id}
        data-testid="pick-variety-save"
      >
        Use {nameOfPick(pickedId)}
      </button>
    </Sheet>
  );
}
