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
  FarmCropEdit,
  ProtoFarmCrop,
  useEditFarmCropMutation,
} from '../../store/api/cropPlanProtoApi';
import {
  CropThumb,
  ForUx,
  Seg,
  Sheet,
  cropName,
  daysLabel,
  errorText,
  isDefaultPhoto,
  styles,
  usePhotoUpload,
} from './common';

export default function EditCropSheet({
  farmCrop,
  hasPlantings,
  onClose,
}: {
  farmCrop: ProtoFarmCrop;
  hasPlantings: boolean;
  onClose: () => void;
}) {
  const [editFarmCrop, { isLoading }] = useEditFarmCropMutation();
  const crop = cropName(farmCrop);
  const [name, setName] = useState(crop);
  const [lifecycle, setLifecycle] = useState(farmCrop.lifecycle ?? 'ANNUAL');
  const [cover, setCover] = useState<'yes' | 'no'>(farmCrop.can_be_cover_crop ? 'yes' : 'no');
  const [days, setDays] = useState(
    farmCrop.days_to_harvest != null ? String(farmCrop.days_to_harvest) : '',
  );
  const [hsCode, setHsCode] = useState(farmCrop.hs_code_id ?? '');
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const { upload, uploading } = usePhotoUpload();
  const shownPhoto = photo === undefined ? farmCrop.crop_photo_url : photo;
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    const body: FarmCropEdit = {};
    if (!hasPlantings && lifecycle !== farmCrop.lifecycle) {
      body.lifecycle = lifecycle;
    }
    if ((cover === 'yes') !== farmCrop.can_be_cover_crop) {
      body.can_be_cover_crop = cover === 'yes';
    }
    const newDays = days ? Number(days) : null;
    if (!hasPlantings && newDays !== farmCrop.days_to_harvest) {
      body.days_to_harvest = newDays;
    }
    if (hsCode !== (farmCrop.hs_code_id ?? '')) {
      body.hs_code_id = hsCode.trim() || null;
    }
    if (farmCrop.custom && name.trim() !== crop) {
      body.crop = { crop_common_name: name };
    }
    if (farmCrop.custom && photo !== undefined) {
      body.crop = { ...body.crop, crop_photo_url: photo };
    }
    if (Object.keys(body).length) {
      const result = await editFarmCrop({ id: farmCrop.id, ...body });
      if ('error' in result) {
        setError(errorText(result.error));
        return;
      }
    }
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <h2>Edit {crop}</h2>
      {farmCrop.custom && (
        <div className={styles.field}>
          <label className={styles.lab}>Name</label>
          <div className={styles.inp}>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              data-testid="edit-crop-name"
            />
          </div>
        </div>
      )}
      {farmCrop.custom && (
        <div className={styles.field}>
          <label className={styles.lab}>Photo</label>
          <div className={styles.editPhotoRow}>
            <CropThumb src={shownPhoto} name={name || crop} />
            <label className={styles.link} data-testid="edit-crop-photo">
              {uploading
                ? 'Uploading…'
                : isDefaultPhoto(shownPhoto)
                  ? '+ Add photo'
                  : 'Change photo'}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => upload(event.target.files?.[0], setPhoto)}
                data-testid="edit-crop-photo-input"
              />
            </label>
            {!isDefaultPhoto(shownPhoto) && !uploading && (
              <button
                type="button"
                className={styles.link}
                onClick={() => setPhoto(null)}
                data-testid="edit-crop-photo-remove"
              >
                Remove photo
              </button>
            )}
          </div>
        </div>
      )}
      <div className={styles.field}>
        <label className={styles.lab}>Lifecycle</label>
        <Seg
          value={lifecycle}
          options={[
            { v: 'ANNUAL', t: 'Annual' },
            { v: 'PERENNIAL', t: 'Perennial' },
          ]}
          onChange={setLifecycle}
          disabled={hasPlantings}
        />
        {hasPlantings && (
          <p className={styles.help}>Can&apos;t be changed while {crop} has plantings.</p>
        )}
        <ForUx>
          Can a farmer switch a crop between annual and perennial? We allow it only while the crop
          has no plantings, because a perennial&apos;s plantings work differently.
        </ForUx>
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>Can this be grown as a cover crop?</label>
        <Seg
          value={cover}
          options={[
            { v: 'yes', t: 'Yes' },
            { v: 'no', t: 'No' },
          ]}
          onChange={setCover}
        />
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          {daysLabel(lifecycle)} <span className={styles.opt}>Optional</span>
        </label>
        <div className={styles.inp}>
          <input
            type="number"
            min="1"
            value={days}
            disabled={hasPlantings}
            onChange={(event) => setDays(event.target.value)}
            data-testid="edit-crop-days"
          />
          <span className={styles.unit}>days</span>
        </div>
        {hasPlantings && (
          <p className={styles.help}>Can&apos;t be changed while {crop} has plantings.</p>
        )}
        <ForUx>
          A crop&apos;s days to harvest can be changed only while it has no plantings. Is that the
          rule, and is this wording right?
        </ForUx>
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          HS code <span className={styles.opt}>Optional</span>
        </label>
        <div className={styles.inp}>
          <input
            type="text"
            inputMode="decimal"
            value={hsCode}
            onChange={(event) => setHsCode(event.target.value.replace(/[^\d.]/g, ''))}
            data-testid="edit-crop-hs-code"
          />
        </div>
      </div>
      {!farmCrop.custom && (
        <p className={styles.help}>A catalogue crop&apos;s name and photo can&apos;t be changed.</p>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
      <button
        className={clsx(styles.btn, styles.primary, styles.block)}
        onClick={save}
        disabled={isLoading || uploading || (farmCrop.custom && !name.trim())}
        data-testid="edit-crop-save"
      >
        Save
      </button>
      <button className={clsx(styles.btn, styles.ghost, styles.block)} onClick={onClose}>
        Cancel
      </button>
    </Sheet>
  );
}
