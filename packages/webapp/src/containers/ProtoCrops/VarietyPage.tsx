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
} from '../../store/api/cropPlanProtoApi';
import { usePlantings } from './farmReads';
import NewVarietySheet from './NewVarietySheet';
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
  kgOf,
  kgText,
  useToast,
  OnlineOnly,
} from './common';

export default function VarietyPage() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const { farmCropId, varietyId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [] } = usePlantings(farm_crop_id);
  const { nameOf } = useCroplandLocations();
  const [deleteVariety, { isLoading: deleting }] = useDeleteVarietyMutation();
  const [confirming, setConfirming] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [editVariety, { isLoading: saving }] = useEditVarietyMutation();
  const [error, setError] = useState('');
  const [renameTo, setRenameTo] = useState<string | null>(null);
  const [addingAs, setAddingAs] = useState<string | null>(null);
  const toast = useToast();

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

  const usedInPast = own.some(
    (planting) =>
      planting.status === 'HARVESTED' ||
      planting.status === 'ABANDONED' ||
      planting.tasks.some((task) => task.type === 'HARVEST_TASK' && task.completed),
  );
  const harvestedKg = own.reduce(
    (sum, planting) =>
      sum +
      planting.tasks
        .filter((task) => task.type === 'HARVEST_TASK' && task.completed)
        .reduce((total, task) => total + kgOf(task), 0),
    0,
  );
  const plantingCount = `${own.length} planting${own.length > 1 ? 's' : ''}`;

  const rename = async (name: string) => {
    const result = await editVariety({ farm_crop_id, variety_id: variety.id, name });
    if ('error' in result) {
      setRenameTo(null);
      setError(errorText(result.error));
      return;
    }
    setRenameTo(null);
    setRenaming(false);
    toast('Renamed');
  };

  const onRename = () => {
    setError('');
    const name = newName.trim();
    if (!name) {
      setError('Give the variety a name.');
      return;
    }
    if (name === variety.name) {
      setRenaming(false);
      return;
    }
    if (
      farmCrop.varieties.some(
        (other) => other.id !== variety.id && other.name?.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setError(`${name} is already a ${crop} variety.`);
      return;
    }
    if (own.length) {
      setRenameTo(name);
      return;
    }
    rename(name);
  };

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/${farm_crop_id}`}>{crop}</Back>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h1>{variety.name}</h1>
          <OnlineOnly>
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
          </OnlineOnly>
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
      <OnlineOnly>
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() => navigate(`${BASE}/${farm_crop_id}/plan?variety=${variety.id}`)}
        >
          Plan a planting of this variety
        </button>
      </OnlineOnly>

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

      <OnlineOnly>
        <div className={styles.section} style={{ gap: 6 }}>
          <button
            className={styles.redLink}
            onClick={() => setConfirming(true)}
            data-testid="delete-variety"
          >
            Delete this variety
          </button>
        </div>
      </OnlineOnly>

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
                ? `Used by ${plantingCount}. They'll show the new name${usedInPast ? ', past ones included' : ''}.`
                : 'Nothing uses it yet. Only the name changes.'}
            </p>
          </div>
          <button
            className={clsx(styles.btn, styles.primary, styles.block)}
            onClick={onRename}
            disabled={saving}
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

      {renameTo !== null && (
        <Sheet onClose={() => setRenameTo(null)}>
          <h2>
            Rename {variety.name} to {renameTo}?
          </h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            {plantingCount}
            {harvestedKg > 0 && ` and ${kgText(harvestedKg)} of harvests`} will show as {renameTo}
            {usedInPast ? ', past seasons included.' : '.'}
          </p>
          <p className={styles.sub} style={{ margin: 0 }}>
            Trying something different? Add {renameTo} as a new variety and {variety.name} keeps its
            history.
          </p>
          <button
            className={clsx(styles.btn, styles.primary, styles.block)}
            onClick={() => {
              setAddingAs(renameTo);
              setRenameTo(null);
              setRenaming(false);
            }}
            data-testid="rename-add-new"
          >
            Add {renameTo} as a new variety
          </button>
          <button
            className={clsx(styles.btn, styles.secondary, styles.block)}
            onClick={() => rename(renameTo)}
            disabled={saving}
            data-testid="rename-anyway"
          >
            Rename anyway
          </button>
          <button
            className={clsx(styles.btn, styles.ghost, styles.block)}
            onClick={() => setRenameTo(null)}
          >
            Cancel
          </button>
        </Sheet>
      )}

      {addingAs !== null && (
        <NewVarietySheet
          farmCrop={farmCrop}
          fromPlan={false}
          initialName={addingAs}
          onClose={() => setAddingAs(null)}
          onAdded={(added) => {
            setAddingAs(null);
            navigate(`${BASE}/${farm_crop_id}/variety/${added.id}`);
            toast(`${added.name} added. ${variety.name} keeps its plantings.`);
          }}
        />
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
