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
  ProtoVariety,
  useAddVarietyMutation,
} from '../../store/api/cropPlanProtoApi';
import { ForDevs, ForUx, Sheet, cropName, errorText, styles } from './common';

export default function NewVarietySheet({
  farmCrop,
  fromPlan,
  onClose,
  onAdded,
}: {
  farmCrop: ProtoFarmCrop;
  fromPlan: boolean;
  onClose: () => void;
  onAdded: (variety: ProtoVariety) => void;
}) {
  const [addVariety, { isLoading }] = useAddVarietyMutation();
  const [name, setName] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState('');
  const crop = cropName(farmCrop);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the variety a name.');
      return;
    }
    if (
      farmCrop.varieties.some((variety) => variety.name?.toLowerCase() === trimmed.toLowerCase())
    ) {
      setError(`${trimmed} is already a ${crop} variety.`);
      return;
    }
    const result = await addVariety({
      farm_crop_id: farmCrop.id,
      name: trimmed,
      days_to_harvest: days ? Number(days) : null,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    onAdded(result.data);
  };

  return (
    <Sheet onClose={onClose}>
      <h2>New {crop} variety</h2>
      <div className={styles.field}>
        <label className={styles.lab}>Name</label>
        <div className={clsx(styles.inp, error && styles.inpErr)}>
          <input
            placeholder="e.g. Green Magic"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            data-testid="new-variety-name"
          />
        </div>
        {error && <p className={styles.errmsg}>{error}</p>}
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          Days to harvest <span className={styles.opt}>Optional</span>
        </label>
        <div className={styles.inp}>
          <input
            type="number"
            min="1"
            placeholder={
              farmCrop.days_to_harvest ? `${farmCrop.days_to_harvest} · from ${crop}` : ''
            }
            value={days}
            onChange={(event) => setDays(event.target.value)}
            data-testid="new-variety-days"
          />
          <span className={styles.unit}>days</span>
        </div>
        <p className={styles.help}>
          {farmCrop.days_to_harvest
            ? `Blank uses ${crop}'s ${farmCrop.days_to_harvest} days.`
            : `${crop} has no days to harvest, so a blank gives no harvest estimate.`}
        </p>
      </div>
      {fromPlan && (
        <>
          <ForUx>
            the new variety stays on the farm even if the plan form is then left without creating
            plantings
          </ForUx>
          <ForDevs>
            the variety is saved at once (POST) when the farmer taps Save in this New variety pop-up
          </ForDevs>
        </>
      )}
      <div className={styles.acts}>
        <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={onClose}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.md)}
          disabled={isLoading}
          onClick={save}
          data-testid="save-variety"
        >
          {fromPlan ? 'Add and tick' : 'Add variety'}
        </button>
      </div>
    </Sheet>
  );
}
