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
  useGetFarmCropsQuery,
  useGetPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import NewVarietySheet from './NewVarietySheet';
import {
  BASE,
  Back,
  ChevronRight,
  FigmaVsUx,
  PlusCircle,
  StatusTag,
  Undecided,
  cropName,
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

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }
  const crop = cropName(farmCrop);
  const varieties = farmCrop.varieties;
  const custom = Boolean(catalogue.find((item) => item.crop_id === farmCrop.crop_id)?.farm_id);

  const season = plantings
    .filter((planting) => LIVE.includes(planting.status) || planting.status === 'ABANDONED')
    .sort((a, b) => (a.sowing_date ?? '').localeCompare(b.sowing_date ?? ''));
  const past = plantings
    .filter((planting) => planting.status === 'HARVESTED')
    .sort((a, b) => (b.harvest_date ?? '').localeCompare(a.harvest_date ?? ''));
  const groups: [string | null, ProtoPlanting[]][] = [
    ...varieties.map((variety) => [variety.id, season.filter((planting) => planting.variety_id === variety.id)] as [string, ProtoPlanting[]]),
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
      <button
        className={clsx(styles.btn, hasAny ? styles.teal : styles.primary, styles.block)}
        onClick={() => navigate(`${BASE}/${farm_crop_id}/plan`)}
      >
        {!hasAny && <PlusCircle />}
        Add a planting
      </button>
      <Undecided>Add a planting opens Plan essentials directly; Log is out of scope, so the fork is skipped</Undecided>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Plantings</h2>
          {groups.length > 0 && <span className={styles.help}>Sorted by sowing date</span>}
        </div>
        {isLoading && <div className={styles.sk} />}
        {!isLoading && !groups.length && (
          <p className={styles.help}>Nothing planned or growing. Plan it, or log what&apos;s already in the ground.</p>
        )}
        {groups.map(([variety_id, list]) => (
          <div key={variety_id ?? 'none'} className={styles.vgroup}>
            <div className={styles.gh}>
              <span className={styles.gn}>
                {variety_id ? varieties.find((variety) => variety.id === variety_id)?.name : 'No variety'}
              </span>
              {variety_id && (
                <button
                  className={styles.link}
                  style={{ fontSize: 13 }}
                  onClick={() => notInPrototype('the variety page')}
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
            <button className={styles.pastrow} onClick={() => setShowPast(true)} data-testid="past-seasons">
              <span>
                Past seasons · {past.length} planting{past.length > 1 ? 's' : ''}
              </span>
              <ChevronRight />
            </button>
          ))}
        {season.some((planting) => planting.status === 'ABANDONED') && (
          <Undecided>abandoned plantings stay in this season&apos;s list (UX prototype); Past seasons holds harvested ones only</Undecided>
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
                  onClick={() => notInPrototype('the variety page')}
                >
                  <span className={styles.main}>
                    <span className={styles.t}>{variety.name}</span>
                    <span className={styles.m}>
                      {variety.days_to_harvest != null
                        ? `${variety.days_to_harvest} days · set on variety`
                        : farmCrop.days_to_harvest
                          ? `${farmCrop.days_to_harvest} days · from ${crop}`
                          : 'no days set'}{' '}
                      · {count ? `${count} planting${count > 1 ? 's' : ''} this season` : 'no plantings yet'}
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
      <FigmaVsUx>Figma: About this crop shows Lifecycle and Cover crop only; UX prototype adds Days to harvest and Source</FigmaVsUx>

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Organic certification</h2>
          <button
            className={styles.link}
            style={{ fontSize: 13 }}
            onClick={() => notInPrototype('organic certification', 'per crop with a variety override (Figma F4.14) or per planting (UX Nov 26)')}
          >
            Set
          </button>
        </div>
        <p style={{ fontSize: 14, color: 'var(--p-n300)' }}>Not set</p>
        <p className={styles.help}>
          {varieties.length ? 'Used by every variety. You can change it on a single variety.' : 'Used by every variety. A single variety can have its own.'}
        </p>
      </div>

      <div className={styles.section}>
        <h2>Add details when they matter</h2>
        {['Genus and species', 'Crop group', 'Physiology and anatomy', 'Nominate for the LiteFarm catalogue'].map(
          (detail) => (
            <button key={detail} className={styles.addrow} onClick={() => notInPrototype(detail)}>
              + {detail}
            </button>
          ),
        )}
      </div>

      <div className={styles.section} style={{ gap: 6 }}>
        <button
          className={styles.redLink}
          onClick={() =>
            notInPrototype(
              'Delete this crop',
              'UX prototype: blocked while anything is Planned or Active, offers Archive instead; Figma draws only the link',
            )
          }
        >
          Delete this crop
        </button>
      </div>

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
