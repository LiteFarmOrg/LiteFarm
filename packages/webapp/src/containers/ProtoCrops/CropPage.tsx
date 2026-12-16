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
  ProtoPlanting,
  useEditFarmCropMutation,
  useDeleteFarmCropMutation,
  useGetFarmCropsQuery,
} from '../../store/api/cropPlanProtoApi';
import { usePlantings } from './farmReads';
import CropDetailsCards from './CropDetailsCards';
import EditCropSheet from './EditCropSheet';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronRight,
  FigmaVsUx,
  FigmaLink,
  UxLink,
  PagePhoto,
  PlusCircle,
  Sheet,
  StatusTag,
  tagOf,
  ForUx,
  ForDevs,
  cropName,
  errorText,
  formatDate,
  formatShort,
  lifeText,
  lifecycleText,
  daysLabel,
  pct,
  styles,
  useCroplandLocations,
  startOf,
  OnlineOnly,
} from './common';

const LIVE = ['PLANNED', 'ACTIVE'];

export default function CropPage() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [], isLoading } = usePlantings(farm_crop_id);
  const { nameOf } = useCroplandLocations();
  const [showPast, setShowPast] = useState(false);
  const [newVarietyOpen, setNewVarietyOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<'delete' | 'archive' | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [editFarmCrop, { isLoading: archiving }] = useEditFarmCropMutation();
  const [deleteFarmCrop, { isLoading: deleting }] = useDeleteFarmCropMutation();

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);
  const varieties = farmCrop.varieties;

  const setArchived = async (archived: boolean) => {
    setDeleteError('');
    const result = await editFarmCrop({ id: farm_crop_id, archived });
    if ('error' in result) {
      setDeleteError(errorText(result.error));
      return;
    }
    setDeleteDialog(null);
  };

  const onDelete = async () => {
    setDeleteError('');
    const result = await deleteFarmCrop(farm_crop_id);
    if ('error' in result) {
      setDeleteError(errorText(result.error));
      setDeleteDialog('archive');
      return;
    }
    navigate(BASE);
  };

  if (farmCrop.archived) {
    return (
      <div className={styles.page}>
        <Back to={BASE}>Crops</Back>
        <div className={styles.head}>
          <h1>{crop}</h1>
          <div className={styles.chipRow}>
            <span className={styles.archivedChip}>Archived</span>
          </div>
        </div>
        <div className={styles.archivedNote}>
          Archived {formatShort(new Date(farmCrop.archived_at!).toLocaleDateString('en-CA'))}.
          Hidden from your crop lists and pickers. Every planting and past season is kept.
        </div>
        <OnlineOnly>
          <button
            className={clsx(styles.btn, styles.primary, styles.block)}
            onClick={() => setArchived(false)}
            disabled={archiving}
            data-testid="restore-crop"
          >
            Restore {crop}
          </button>
        </OnlineOnly>
        {deleteError && <p className={styles.errmsg}>{deleteError}</p>}
        <ForUx>
          When a crop with Planned or Active plantings is archived, do those plantings keep running?
        </ForUx>
        <div className={styles.section}>
          <h2>Plantings</h2>
          {plantings.length ? (
            <div className={styles.rows}>
              {plantings.map((planting) => (
                <Link
                  key={planting.id}
                  to={`${BASE}/planting/${planting.id}`}
                  className={clsx(styles.row, styles.rowMuted)}
                >
                  <span className={styles.main}>
                    <span className={styles.t}>
                      {planting.name && `${planting.name} · `}
                      {planting.variety_id
                        ? `${varieties.find((variety) => variety.id === planting.variety_id)?.name} · `
                        : ''}
                      {nameOf(planting.final.location_id)}
                    </span>
                    <span className={styles.m}>
                      {planting.starting_from === 'SEEDLING' ? 'Planting' : 'Sowing'}{' '}
                      {formatShort(startOf(planting))}
                    </span>
                  </span>
                  <StatusTag status={tagOf(planting)} />
                </Link>
              ))}
            </div>
          ) : (
            <p className={styles.help}>No plantings.</p>
          )}
          <p className={styles.help}>Read-only while archived. Restore to plan it again.</p>
        </div>
      </div>
    );
  }
  const { custom } = farmCrop;

  const season = plantings
    .filter((planting) => LIVE.includes(planting.status))
    .sort((a, b) => (startOf(a) ?? '').localeCompare(startOf(b) ?? ''));
  const endOf = (planting: ProtoPlanting) =>
    planting.harvest_date ?? planting.termination_date ?? startOf(planting) ?? '';
  const doneWord = (planting: ProtoPlanting) =>
    planting.starting_from === 'SEEDLING' || planting.starting_from === 'NOT_SURE'
      ? 'Planted'
      : 'Sown';
  const past = plantings
    .filter((planting) => planting.status === 'HARVESTED' || planting.status === 'ABANDONED')
    .sort((a, b) => endOf(b).localeCompare(endOf(a)));
  const groups: [string | null, ProtoPlanting[]][] = [
    ...varieties.map(
      (variety) =>
        [variety.id, season.filter((planting) => planting.variety_id === variety.id)] as [
          string,
          ProtoPlanting[],
        ],
    ),
    [null, season.filter((planting) => planting.variety_id === null)] as [null, ProtoPlanting[]],
  ].filter(([, list]) => list.length);

  const when = (planting: ProtoPlanting) => {
    const sow = planting.starting_from === 'SEEDLING' ? 'Planting' : 'Sowing';
    const start = startOf(planting);
    const date = !start
      ? 'date not known'
      : planting.sowing_date_precision === 'MONTH'
        ? `in ${new Date(`${start.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`
        : formatShort(start);
    const base = planting.status === 'PLANNED' ? `${sow} ${date}` : `${doneWord(planting)} ${date}`;
    const endDate = planting.cover_crop ? planting.termination_date : planting.harvest_date;
    if (!endDate) {
      return base;
    }
    const end = planting.cover_crop
      ? ` · terminate around ${formatShort(endDate)}`
      : ` · harvest around ${formatShort(endDate)}`;
    return base + end;
  };

  const hasAny = season.length + past.length > 0;

  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <div className={styles.head}>
        <h1>{crop}</h1>
        <p className={styles.sub}>
          {lifeText(farmCrop)} · {varieties.length} variet{varieties.length === 1 ? 'y' : 'ies'}
        </p>
      </div>
      <PagePhoto
        src={farmCrop.crop_photo_url}
        name={crop}
        onChange={
          custom
            ? (url) => editFarmCrop({ id: farm_crop_id, crop: { crop_photo_url: url } })
            : undefined
        }
        onRemove={
          custom
            ? () => editFarmCrop({ id: farm_crop_id, crop: { crop_photo_url: null } })
            : undefined
        }
        testId="crop-photo"
      />
      {custom && (
        <ForUx>
          Can a farmer remove a custom crop&apos;s photo, so the crop goes back to the default
          image?
        </ForUx>
      )}
      <ForUx>
        Photos show on the crop page (UX, Dec 3), but neither design draws one. Where does it go,
        and how does a custom crop&apos;s photo get changed? We put it at the top, as on
        today&apos;s crop page. A catalogue crop&apos;s photo can&apos;t be changed.
      </ForUx>
      <OnlineOnly>
        <button
          className={clsx(styles.btn, hasAny ? styles.teal : styles.primary, styles.block)}
          onClick={() => navigate(`${BASE}/${farm_crop_id}/start`)}
        >
          {!hasAny && <PlusCircle />}
          Add a planting
        </button>
      </OnlineOnly>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Plantings</h2>
          {groups.length > 0 && <span className={styles.help}>Sorted by sowing date</span>}
        </div>
        {isLoading && <div className={styles.sk} />}
        {!isLoading && !groups.length && (
          <p className={styles.help}>
            Nothing planned or growing. Plan it, or log what&apos;s already in the ground.
          </p>
        )}
        {groups.map(([variety_id, list]) => (
          <div key={variety_id ?? 'none'} className={styles.vgroup}>
            <div className={styles.gh}>
              <span className={styles.gn}>
                {variety_id
                  ? varieties.find((variety) => variety.id === variety_id)?.name
                  : 'No variety'}
              </span>
              {variety_id && (
                <button
                  className={styles.link}
                  style={{ fontSize: 13 }}
                  onClick={() => navigate(`${BASE}/${farm_crop_id}/variety/${variety_id}`)}
                >
                  Variety ›
                </button>
              )}
            </div>
            <div className={styles.rows}>
              {list.map((planting) => (
                <Link
                  key={planting.id}
                  to={`${BASE}/planting/${planting.id}`}
                  data-testid={`planting-link-${planting.id}`}
                  className={styles.row}
                >
                  <span className={styles.main}>
                    <span className={styles.t}>
                      {planting.name && `${planting.name} · `}
                      {nameOf(planting.final.location_id)} · {pct(planting.final.share_percent)}
                    </span>
                    <span className={styles.m}>{when(planting)}</span>
                  </span>
                  <StatusTag status={tagOf(planting)} />
                </Link>
              ))}
            </div>
          </div>
        ))}
        {past.length > 0 &&
          (showPast ? (
            <div className={styles.rows}>
              {past.map((planting) => (
                <Link
                  key={planting.id}
                  to={`${BASE}/planting/${planting.id}`}
                  data-testid={`planting-link-${planting.id}`}
                  className={clsx(styles.row, styles.rowMuted)}
                >
                  <span className={styles.main}>
                    <span className={styles.t}>
                      {planting.name && `${planting.name} · `}
                      {planting.variety_id
                        ? `${varieties.find((variety) => variety.id === planting.variety_id)?.name} · `
                        : ''}
                      {nameOf(planting.final.location_id)}
                    </span>
                    <span className={styles.m}>
                      {planting.status === 'ABANDONED'
                        ? `${doneWord(planting)} ${formatDate(startOf(planting))} · abandoned`
                        : `Harvested ${formatDate(planting.harvest_date)}`}
                    </span>
                  </span>
                  <StatusTag status={tagOf(planting)} />
                </Link>
              ))}
            </div>
          ) : (
            <button
              className={styles.pastrow}
              onClick={() => setShowPast(true)}
              data-testid="past-seasons"
            >
              <span>
                Past seasons · {past.length} planting{past.length > 1 ? 's' : ''}
              </span>
              <ChevronRight />
            </button>
          ))}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Varieties</h2>
          <OnlineOnly>
            <button
              className={clsx(styles.btn, styles.teal, styles.sm)}
              onClick={() => setNewVarietyOpen(true)}
              data-testid="crop-new-variety"
            >
              + New variety
            </button>
          </OnlineOnly>
        </div>
        {varieties.length ? (
          <div className={styles.rows}>
            {varieties.map((variety) => {
              const count = plantings.filter(
                (planting) => planting.variety_id === variety.id && LIVE.includes(planting.status),
              ).length;
              return (
                <button
                  key={variety.id}
                  className={styles.row}
                  onClick={() => navigate(`${BASE}/${farm_crop_id}/variety/${variety.id}`)}
                >
                  <span className={styles.main}>
                    <span className={styles.t}>{variety.name}</span>
                    <span className={styles.m}>
                      {variety.days_to_harvest != null
                        ? `${variety.days_to_harvest} days · set on variety`
                        : farmCrop.days_to_harvest
                          ? `${farmCrop.days_to_harvest} days · from ${crop}`
                          : 'no days set'}{' '}
                      ·{' '}
                      {count
                        ? `${count} planting${count > 1 ? 's' : ''} this season`
                        : 'no plantings yet'}
                    </span>
                  </span>
                  <ChevronRight className={styles.chevRight} />
                </button>
              );
            })}
          </div>
        ) : (
          <p className={styles.help}>No varieties yet. Add one here or while planning.</p>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>About this crop</h2>
          <OnlineOnly>
            <button
              className={styles.link}
              onClick={() => setEditOpen(true)}
              data-testid="edit-crop"
            >
              Edit
            </button>
          </OnlineOnly>
        </div>
        <div className={styles.kv}>
          <div>
            <div className={styles.k}>Lifecycle</div>
            <div className={styles.v}>{lifecycleText(farmCrop.lifecycle)}</div>
          </div>
          <div>
            <div className={styles.k}>Can be a cover crop</div>
            <div className={styles.v}>{farmCrop.can_be_cover_crop ? 'Yes' : 'No'}</div>
          </div>
          <div>
            <div className={styles.k}>{daysLabel(farmCrop.lifecycle)}</div>
            <div className={clsx(styles.v, !farmCrop.days_to_harvest && styles.dim)}>
              {farmCrop.days_to_harvest ? `${farmCrop.days_to_harvest} days` : 'Not set'}
            </div>
          </div>
          <div>
            <div className={styles.k}>HS code</div>
            <div
              className={clsx(styles.v, !farmCrop.hs_code_id && styles.dim)}
              data-testid="hs-code"
            >
              {farmCrop.hs_code_id ?? 'Not set'}
            </div>
          </div>
          <div>
            <div className={styles.k}>Source</div>
            <div className={styles.v}>{custom ? 'Custom crop' : 'LiteFarm catalogue'}</div>
          </div>
        </div>
      </div>
      <ForDevs>
        An HS code typed as 0801.31 shows as 80131: the column is a number, so the leading zero and
        the periods are lost. Should it be stored as text, as typed?
      </ForDevs>
      <FigmaVsUx>
        <FigmaLink node="85825:8874" />: About this crop shows Lifecycle and Cover crop only;{' '}
        <UxLink /> adds Days to harvest and Source
      </FigmaVsUx>
      <ForUx>
        We added Edit to About this crop: the lifecycle, the cover crop answer, days to harvest and
        HS code, and a custom crop&apos;s name (its photo changes on the photo). No Figma screen
        edits a crop after it is added. Is this right?
      </ForUx>

      <OnlineOnly>
        <CropDetailsCards farmCrop={farmCrop} />

        <div className={styles.section} style={{ gap: 6 }}>
          <button
            className={styles.redLink}
            onClick={() => {
              setDeleteError('');
              setDeleteDialog(plantings.length ? 'archive' : 'delete');
            }}
            data-testid="delete-crop"
          >
            Delete this crop
          </button>
        </div>
      </OnlineOnly>

      {deleteDialog === 'delete' && (
        <Sheet onClose={() => setDeleteDialog(null)}>
          <h2>Delete {crop}?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            No plantings use it, so it&apos;s removed from your farm for good. This can&apos;t be
            undone.
          </p>
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.dangerFill, styles.md)}
              onClick={onDelete}
              disabled={deleting}
            >
              Delete crop
            </button>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDeleteDialog(null)}
            >
              Keep it
            </button>
          </div>
        </Sheet>
      )}

      {deleteDialog === 'archive' && (
        <Sheet onClose={() => setDeleteDialog(null)}>
          <h2>{crop} can&apos;t be deleted</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            {season.some((planting) => LIVE.includes(planting.status))
              ? `It has ${season.filter((planting) => LIVE.includes(planting.status)).length} Planned or Active planting${season.filter((planting) => LIVE.includes(planting.status)).length > 1 ? 's' : ''}. `
              : plantings.length
                ? `It has ${plantings.length} past planting${plantings.length > 1 ? 's' : ''}. `
                : 'Its sales or expenses use it. '}
            Archive hides {crop} from your lists and keeps every record and past season.
          </p>
          {deleteError && <p className={styles.help}>{deleteError}</p>}
          <ForUx>
            Should <FigmaLink node="85871:8874">S1.2b</FigmaLink> and{' '}
            <FigmaLink node="85825:9019">S1.4</FigmaLink> change to the Nov 18 rule, that a crop
            anything uses is archived, not deleted? Both still delete a crop with only past
            plantings
          </ForUx>
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              onClick={() => setArchived(true)}
              disabled={archiving}
              data-testid="archive-crop"
            >
              Archive instead
            </button>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDeleteDialog(null)}
            >
              Keep it
            </button>
          </div>
        </Sheet>
      )}

      {editOpen && (
        <EditCropSheet
          farmCrop={farmCrop}
          hasPlantings={plantings.length > 0}
          onClose={() => setEditOpen(false)}
        />
      )}

      {newVarietyOpen && (
        <NewVarietySheet
          farmCrop={farmCrop}
          fromPlan={false}
          onClose={() => setNewVarietyOpen(false)}
          onAdded={() => setNewVarietyOpen(false)}
        />
      )}
    </div>
  );
}
