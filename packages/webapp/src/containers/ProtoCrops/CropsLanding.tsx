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
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ProtoFarmCrop, useGetFarmCropsQuery } from '../../store/api/cropPlanProtoApi';
import {
  BASE,
  ChipStatus,
  CropThumb,
  PlusCircle,
  StatusTag,
  ForUx,
  cropName,
  photoOf,
  styles,
  useCatalogue,
  OnlineOnly,
} from './common';

const topStatus = (farmCrop: ProtoFarmCrop): ChipStatus =>
  farmCrop.counts.active > 0 ? 'ACTIVE' : farmCrop.counts.planned > 0 ? 'PLANNED' : 'NEEDS';

const cardTag = (farmCrop: ProtoFarmCrop): ChipStatus =>
  farmCrop.counts.needs_update > 0 ? 'NEEDS_UPDATE' : topStatus(farmCrop);

const ORDER: Record<string, number> = { NEEDS_UPDATE: 0, ACTIVE: 1, PLANNED: 2, NEEDS: 3 };

type Filter = 'active' | 'planned' | 'past' | 'needs' | 'update';

const matchesFilter = (farmCrop: ProtoFarmCrop, filter: Filter | null) => {
  if (!filter) {
    return true;
  }
  if (filter === 'needs') {
    return topStatus(farmCrop) === 'NEEDS';
  }
  if (filter === 'update') {
    return farmCrop.counts.needs_update > 0;
  }
  return farmCrop.counts[filter] > 0;
};

const varietiesText = (farmCrop: ProtoFarmCrop) => {
  const names = farmCrop.varieties.map((variety) => variety.name ?? '');
  if (!names.length) {
    return 'No varieties';
  }
  return names.length > 2
    ? `${names.slice(0, 2).join(', ')}, +${names.length - 2}`
    : names.join(', ');
};

export default function CropsLanding() {
  const navigate = useNavigate();
  const { data: allFarmCrops = [], isLoading } = useGetFarmCropsQuery();
  const farmCrops = allFarmCrops.filter((farmCrop) => !farmCrop.archived);
  const archived = allFarmCrops.filter((farmCrop) => farmCrop.archived);
  const catalogue = useCatalogue();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter | null>(null);

  const totals = farmCrops.reduce(
    (sum, farmCrop) => ({
      active: sum.active + (farmCrop.counts.active > 0 ? 1 : 0),
      planned: sum.planned + (farmCrop.counts.planned > 0 ? 1 : 0),
      past: sum.past + (farmCrop.counts.past > 0 ? 1 : 0),
      withoutPlan: sum.withoutPlan + (topStatus(farmCrop) === 'NEEDS' ? 1 : 0),
      needsUpdate: sum.needsUpdate + (farmCrop.counts.needs_update > 0 ? 1 : 0),
    }),
    { active: 0, planned: 0, past: 0, withoutPlan: 0, needsUpdate: 0 },
  );

  const term = search.trim().toLowerCase();
  const shown = farmCrops
    .filter((farmCrop) => cropName(farmCrop).toLowerCase().includes(term))
    .filter((farmCrop) => matchesFilter(farmCrop, filter))
    .sort(
      (a, b) => ORDER[cardTag(a)] - ORDER[cardTag(b)] || cropName(a).localeCompare(cropName(b)),
    );

  const tiles: [Filter, string, string, number][] = [
    ['active', 'var(--p-green700)', 'Active', totals.active],
    ['planned', 'var(--p-brown)', 'Planned', totals.planned],
    ['past', 'var(--p-n400)', 'Past', totals.past],
    ['needs', 'var(--p-red)', 'Crops without a plan', totals.withoutPlan],
    ...(totals.needsUpdate > 0
      ? [
          ['update', 'var(--p-purple)', 'Needs update', totals.needsUpdate] as [
            Filter,
            string,
            string,
            number,
          ],
        ]
      : []),
  ];
  const filterLabel = tiles.find(([key]) => key === filter)?.[2];

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1>Crops on your farm</h1>
      </div>
      <div className={styles.inp}>
        <input
          type="search"
          placeholder="Search your crops"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
        />
      </div>
      <OnlineOnly>
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() => navigate(`${BASE}/add`)}
        >
          <PlusCircle />
          Add a crop
        </button>
      </OnlineOnly>
      <div className={styles.filters}>
        {tiles.map(([key, colour, label, count]) => (
          <button
            key={key}
            className={styles.ftile}
            aria-pressed={filter === key}
            onClick={() => setFilter(filter === key ? null : key)}
            data-testid={`count-${label}`}
          >
            <span className={styles.num} style={{ background: colour }}>
              {count}
            </span>
            {label}
          </button>
        ))}
      </div>
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>{filterLabel ?? 'Your crops'}</h2>
        </div>
        {isLoading && <div className={styles.sk} />}
        {shown.length ? (
          <div className={styles.grid}>
            {shown.map((farmCrop) => (
              <Link
                key={farmCrop.id}
                to={`${BASE}/${farmCrop.id}`}
                data-testid={`crop-card-${farmCrop.id}`}
                className={styles.tile}
              >
                <span className={styles.ph}>
                  <CropThumb
                    src={photoOf(farmCrop, catalogue)}
                    name={cropName(farmCrop)}
                    className=""
                  />
                </span>
                <StatusTag status={cardTag(farmCrop)} />
                <span className={styles.info}>
                  <span className={styles.nm}>{cropName(farmCrop)}</span>
                  <span className={styles.mt}>{varietiesText(farmCrop)}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          !isLoading &&
          (term ? (
            <div className={styles.empty}>
              <span>No crops on your farm match “{search}”.</span>
              <button
                className={clsx(styles.btn, styles.teal, styles.md)}
                onClick={() => navigate(`${BASE}/add?q=${encodeURIComponent(search.trim())}`)}
              >
                Add {search.trim()} to your farm
              </button>
              <span className={styles.help}>Search covers your farm only.</span>
            </div>
          ) : (
            <div className={styles.empty}>
              <span>Nothing here.</span>
              {filter && (
                <button className={styles.link} onClick={() => setFilter(null)}>
                  Show all crops
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {archived.length > 0 && (
        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Archived crops</h2>
          </div>
          <div className={styles.grid}>
            {archived.map((farmCrop) => (
              <Link
                key={farmCrop.id}
                to={`${BASE}/${farmCrop.id}`}
                className={clsx(styles.tile, styles.tileArchived)}
                data-testid={`archived-crop-${farmCrop.id}`}
              >
                <span className={styles.ph}>
                  <CropThumb
                    src={photoOf(farmCrop, catalogue)}
                    name={cropName(farmCrop)}
                    className=""
                  />
                </span>
                <span className={styles.info}>
                  <span className={styles.nm}>{cropName(farmCrop)}</span>
                  <span className={styles.mt}>{varietiesText(farmCrop)}</span>
                </span>
              </Link>
            ))}
          </div>
          <ForUx>
            We decided to list archived crops here, below your crops and out of the counts. No Figma
            screen shows where archived crops go. Is this the right place, or should it be a filter?
          </ForUx>
        </div>
      )}
    </div>
  );
}
