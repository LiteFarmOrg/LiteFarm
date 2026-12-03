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
  useArchiveFarmCropMutation,
  useDeleteFarmCropMutation,
  useGetFarmCropsQuery,
  useGetPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronRight,
  FigmaVsUx,
  FigmaLink,
  UxLink,
  PlusCircle,
  Sheet,
  StatusTag,
  ForDevs,
  FyiForDevs,
  ForUx,
  cropName,
  errorText,
  formatDate,
  formatShort,
  lifeText,
  lifecycleText,
  pct,
  styles,
  useCatalogue,
  useCroplandLocations,
  useNotInPrototype,
} from './common';

const LIVE = ['PLANNED', 'ACTIVE'];

export default function CropPage() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [], isLoading } = useGetPlantingsQuery(farm_crop_id);
  const { nameOf } = useCroplandLocations();
  const catalogue = useCatalogue();
  const [showPast, setShowPast] = useState(false);
  const [newVarietyOpen, setNewVarietyOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<'delete' | 'archive' | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [archiveFarmCrop, { isLoading: archiving }] = useArchiveFarmCropMutation();
  const [deleteFarmCrop, { isLoading: deleting }] = useDeleteFarmCropMutation();

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);
  const varieties = farmCrop.varieties;

  const setArchived = async (archived: boolean) => {
    setDeleteError('');
    const result = await archiveFarmCrop({ id: farm_crop_id, archived });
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
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() => setArchived(false)}
          disabled={archiving}
          data-testid="restore-crop"
        >
          Restore {crop}
        </button>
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
                      {planting.variety_id
                        ? `${varieties.find((variety) => variety.id === planting.variety_id)?.name} · `
                        : ''}
                      {nameOf(planting.final.location_id)}
                    </span>
                    <span className={styles.m}>Sowing {formatShort(planting.sowing_date)}</span>
                  </span>
                  <StatusTag status={planting.status} />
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
  const custom = Boolean(catalogue.find((item) => item.crop_id === farmCrop.crop_id)?.farm_id);

  const season = plantings
    .filter((planting) => LIVE.includes(planting.status) || planting.status === 'ABANDONED')
    .sort((a, b) => (a.sowing_date ?? '').localeCompare(b.sowing_date ?? ''));
  const past = plantings
    .filter((planting) => planting.status === 'HARVESTED')
    .sort((a, b) => (b.harvest_date ?? '').localeCompare(a.harvest_date ?? ''));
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
    const base =
      planting.status === 'PLANNED'
        ? `${sow} ${formatShort(planting.sowing_date)}`
        : planting.status === 'ABANDONED'
          ? `Sown ${formatShort(planting.sowing_date)} · abandoned`
          : `Sown ${formatShort(planting.sowing_date)}`;
    const end = LIVE.includes(planting.status)
      ? planting.cover_crop
        ? ` · terminate around ${formatShort(planting.termination_date)}`
        : ` · harvest around ${formatShort(planting.harvest_date)}`
      : '';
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
      <ForUx>
        Does the crop page show the crop&apos;s photo? Today&apos;s crop page shows one at the top;
        neither design draws one
      </ForUx>
      <button
        className={clsx(styles.btn, hasAny ? styles.teal : styles.primary, styles.block)}
        onClick={() => navigate(`${BASE}/${farm_crop_id}/start`)}
      >
        {!hasAny && <PlusCircle />}
        Add a planting
      </button>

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
                      {nameOf(planting.final.location_id)} · {pct(planting.final.share_percent)}
                    </span>
                    <span className={styles.m}>{when(planting)}</span>
                  </span>
                  <StatusTag status={planting.status} />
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
                      {planting.variety_id
                        ? `${varieties.find((variety) => variety.id === planting.variety_id)?.name} · `
                        : ''}
                      {nameOf(planting.final.location_id)}
                    </span>
                    <span className={styles.m}>Harvested {formatDate(planting.harvest_date)}</span>
                  </span>
                  <StatusTag status="HARVESTED" />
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
        {season.some((planting) => planting.status === 'ABANDONED') && (
          <ForUx>
            Do abandoned plantings stay in this season&apos;s list, or move to Past seasons with the
            harvested ones?
          </ForUx>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Varieties</h2>
          <button
            className={clsx(styles.btn, styles.teal, styles.sm)}
            onClick={() => setNewVarietyOpen(true)}
            data-testid="crop-new-variety"
          >
            + New variety
          </button>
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
        <h2>About this crop</h2>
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
            <div className={styles.k}>Days to harvest</div>
            <div className={clsx(styles.v, !farmCrop.days_to_harvest && styles.dim)}>
              {farmCrop.days_to_harvest ? `${farmCrop.days_to_harvest} days` : 'Not set'}
            </div>
          </div>
          <div>
            <div className={styles.k}>Source</div>
            <div className={styles.v}>{custom ? 'Custom crop' : 'LiteFarm catalogue'}</div>
          </div>
        </div>
      </div>
      <FigmaVsUx>
        <FigmaLink node="85825:8874" />: About this crop shows Lifecycle and Cover crop only;{' '}
        <UxLink /> adds Days to harvest and Source
      </FigmaVsUx>
      <ForUx>
        No screen edits a crop after it is added: its name, photo, lifecycle, cover crop or days to
        harvest. Is an edit screen needed?
      </ForUx>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Organic certification</h2>
          <button
            className={styles.link}
            style={{ fontSize: 13 }}
            onClick={() =>
              notInPrototype(
                'organic certification',
                'per crop with a variety override (Figma F4.14) or per planting (UX Nov 26)',
              )
            }
          >
            Set
          </button>
        </div>
        <p style={{ fontSize: 14, color: 'var(--p-n300)' }}>Not set</p>
        <p className={styles.help}>
          {varieties.length
            ? 'Used by every variety. You can change it on a single variety.'
            : 'Used by every variety. A single variety can have its own.'}
        </p>
        <ForUx>
          Does the crop page&apos;s Organic certification go? UX decided on Nov 26 that the answers
          belong to each planting
        </ForUx>
      </div>

      <div className={styles.section}>
        <h2>Add details when they matter</h2>
        {[
          'Genus and species',
          'Crop group',
          'Physiology and anatomy',
          'Nominate for the LiteFarm catalogue',
        ].map((detail) => (
          <button key={detail} className={styles.addrow} onClick={() => notInPrototype(detail)}>
            + {detail}
          </button>
        ))}
        <ForUx>
          Can a farmer change a catalogue crop&apos;s genus, species and crop group (
          <FigmaLink node="85809:87864">Figma S6.2</FigmaLink>: &quot;From the catalogue.
          Editable.&quot;), or only fill them in for a custom crop?
        </ForUx>
        <ForUx>
          Are Physiology and anatomy and Nominate for the LiteFarm catalogue kept on the crop page,
          and for which crops? Today both are only on the custom crop form
        </ForUx>
        <ForDevs>
          Where is a farm&apos;s own genus, species and crop group stored? farm_crop and
          crop_variety have no columns for them, and the crop row is shared by every farm
        </ForDevs>
      </div>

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

      {deleteDialog === 'delete' && (
        <Sheet onClose={() => setDeleteDialog(null)}>
          <h2>Delete {crop}?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            No plantings use it, so it&apos;s removed from your farm for good. This can&apos;t be
            undone.
          </p>
          <FyiForDevs>
            deleting soft-deletes the farm crop and all its varieties, &quot;No variety&quot;
            included. The API also refuses (409) when a sale line or expense allocation uses one of
            them
          </FyiForDevs>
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
          <ForUx>
            Where does the farmer find an archived crop? Figma draws its Restore button but no way
            to reach it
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
