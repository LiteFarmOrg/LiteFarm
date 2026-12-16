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
import {
  useDeleteVarietyMutation,
  useEditVarietyMutation,
  useGetFarmCropsQuery,
  useGetPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import {
  BASE,
  Back,
  FigmaLink,
  PagePhoto,
  ForDevs,
  ForUx,
  Sheet,
  StatusTag,
  tagOf,
  cropName,
  errorText,
  formatShort,
  lifecycleText,
  daysLabel,
  pct,
  styles,
  useCroplandLocations,
  useNotInPrototype,
  startOf,
} from './common';

export default function VarietyPage() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const { farmCropId, varietyId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [] } = useGetPlantingsQuery(farm_crop_id);
  const { nameOf } = useCroplandLocations();
  const [deleteVariety, { isLoading: deleting }] = useDeleteVarietyMutation();
  const [confirming, setConfirming] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [editVariety, { isLoading: saving }] = useEditVarietyMutation();
  const [error, setError] = useState('');

  const variety = farmCrop?.varieties.find((other) => other.id === varietyId);
  if (!farmCrop || !variety) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);
  const own = plantings
    .filter((planting) => planting.variety_id === variety.id)
    .sort((a, b) => (startOf(a) ?? '').localeCompare(startOf(b) ?? ''));

  const onDelete = async () => {
    setError('');
    const result = await deleteVariety({ farm_crop_id, variety_id: variety.id });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(`${BASE}/${farm_crop_id}`);
  };

  const onRename = async () => {
    setError('');
    const result = await editVariety({ farm_crop_id, variety_id: variety.id, name: newName });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    setRenaming(false);
  };

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/${farm_crop_id}`}>{crop}</Back>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h1>{variety.name}</h1>
          <button
            className={styles.link}
            onClick={() => {
              setError('');
              setNewName(variety.name ?? '');
              setRenaming(true);
            }}
            data-testid="rename-variety"
          >
            Rename
          </button>
        </div>
        <p className={styles.sub}>
          A variety of {crop} · {lifecycleText(farmCrop.lifecycle)}
        </p>
      </div>
      <PagePhoto
        src={variety.photo_url ?? farmCrop.crop_photo_url}
        name={variety.name ?? crop}
        onChange={(url) => editVariety({ farm_crop_id, variety_id: variety.id, photo_url: url })}
        onRemove={() => editVariety({ farm_crop_id, variety_id: variety.id, photo_url: null })}
        removable={variety.photo_url != null && variety.photo_url !== farmCrop.crop_photo_url}
        testId="variety-photo"
      />
      <ForUx>
        Photos show on the variety page (UX, Dec 3), but neither design draws one. Where does it go,
        and how does the farmer set or change it? We put it at the top, as on today&apos;s crop
        page. A variety with no photo shows {crop}&apos;s, as today.
      </ForUx>
      <button
        className={clsx(styles.btn, styles.primary, styles.block)}
        onClick={() => navigate(`${BASE}/${farm_crop_id}/plan?variety=${variety.id}`)}
      >
        Plan a planting of this variety
      </button>

      <div className={styles.section}>
        <h2>Plantings</h2>
        {own.length ? (
          <div className={styles.rows}>
            {own.map((planting) => (
              <Link key={planting.id} to={`${BASE}/planting/${planting.id}`} className={styles.row}>
                <span className={styles.main}>
                  <span className={styles.t}>
                    {planting.name && `${planting.name} · `}
                    {nameOf(planting.final.location_id)} · {pct(planting.final.share_percent)}
                  </span>
                  <span className={styles.m}>
                    {planting.starting_from === 'SEEDLING' ? 'Planting' : 'Sowing'}{' '}
                    {formatShort(startOf(planting))}
                    {planting.harvest_date
                      ? ` · harvest around ${formatShort(planting.harvest_date)}`
                      : ''}
                  </span>
                </span>
                <StatusTag status={tagOf(planting)} />
              </Link>
            ))}
          </div>
        ) : (
          <p className={styles.help}>No plantings of {variety.name} yet.</p>
        )}
      </div>

      <div className={styles.section}>
        <h2>Its own numbers</h2>
        <div className={styles.kv}>
          <div>
            <div className={styles.k}>{daysLabel(farmCrop.lifecycle)}</div>
            <div className={styles.v}>
              {variety.days_to_harvest != null
                ? `${variety.days_to_harvest} days · set here`
                : farmCrop.days_to_harvest
                  ? `${farmCrop.days_to_harvest} days · from ${crop}`
                  : 'Not set'}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.section} style={{ gap: 6 }}>
        <button
          className={styles.redLink}
          onClick={() => setConfirming(true)}
          data-testid="delete-variety"
        >
          Delete this variety
        </button>
      </div>

      {renaming && (
        <Sheet onClose={() => setRenaming(false)}>
          <h2>Rename variety</h2>
          <div className={styles.field}>
            <label className={styles.lab}>Name</label>
            <div className={clsx(styles.inp, error && styles.inpErr)}>
              <input
                value={newName}
                onChange={(event) => {
                  setError('');
                  setNewName(event.target.value);
                }}
                autoFocus
                data-testid="rename-variety-name"
              />
            </div>
            {error && <p className={styles.errmsg}>{error}</p>}
            <p className={styles.help}>
              {own.length
                ? `Shows the new name on its ${own.length} planting${own.length > 1 ? 's' : ''}, their tasks and the task list. `
                : ''}
              Same variety, same numbers, same history.
            </p>
          </div>
          <button
            className={clsx(styles.btn, styles.primary, styles.block)}
            onClick={onRename}
            disabled={saving || !newName.trim()}
            data-testid="rename-variety-save"
          >
            Rename
          </button>
          <button
            className={clsx(styles.btn, styles.ghost, styles.block)}
            onClick={() => setRenaming(false)}
          >
            Cancel
          </button>
        </Sheet>
      )}

      {confirming && (
        <Sheet onClose={() => setConfirming(false)}>
          <h2>Delete {variety.name}?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            {own.length
              ? own.length > 1
                ? `Its ${own.length} plantings stay, with their dates. They lose the variety name. This can't be undone.`
                : "Its planting stays, with its dates. It loses the variety name. This can't be undone."
              : "No plantings use it. This can't be undone."}
          </p>
          <ForUx>
            Should a past planting keep its deleted variety&apos;s name ({variety.name}), so the
            farm&apos;s history and the organic certification export still say which variety was
            grown? (<FigmaLink node="85825:9083">Figma S1.7</FigmaLink> moves every planting to
            &quot;No variety&quot;, past ones too.)
          </ForUx>
          <ForDevs>
            When a sale has a line for this variety and one for &quot;No variety&quot; that measure
            different things (a weight and a volume or a count), how are they merged? For now the
            delete is refused.
          </ForDevs>
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.dangerFill, styles.md)}
              onClick={onDelete}
              disabled={deleting}
            >
              Delete variety
            </button>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
