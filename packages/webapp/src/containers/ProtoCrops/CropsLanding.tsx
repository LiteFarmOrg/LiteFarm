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
  FigmaVsUx,
  FigmaLink,
  UxLink,
  PlusCircle,
  StatusTag,
  ForUx,
  cropName,
  photoOf,
  styles,
  useCatalogue,
  useNotInPrototype,
} from './common';

const topStatus = (farmCrop: ProtoFarmCrop): ChipStatus =>
  farmCrop.counts.active > 0 ? 'ACTIVE' : farmCrop.counts.planned > 0 ? 'PLANNED' : 'NEEDS';

const ORDER: Record<string, number> = { ACTIVE: 0, PLANNED: 1, NEEDS: 2 };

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
  const notInPrototype = useNotInPrototype();
  const { data: allFarmCrops = [], isLoading } = useGetFarmCropsQuery();
  const farmCrops = allFarmCrops.filter((farmCrop) => !farmCrop.archived);
  const archived = allFarmCrops.filter((farmCrop) => farmCrop.archived);
  const catalogue = useCatalogue();
  const [search, setSearch] = useState('');

  const totals = farmCrops.reduce(
    (sum, farmCrop) => ({
      active: sum.active + farmCrop.counts.active,
      planned: sum.planned + farmCrop.counts.planned,
      past: sum.past + farmCrop.counts.past,
      withoutPlan: sum.withoutPlan + (topStatus(farmCrop) === 'NEEDS' ? 1 : 0),
    }),
    { active: 0, planned: 0, past: 0, withoutPlan: 0 },
  );

  const term = search.trim().toLowerCase();
  const shown = farmCrops
    .filter((farmCrop) => cropName(farmCrop).toLowerCase().includes(term))
    .sort(
      (a, b) => ORDER[topStatus(a)] - ORDER[topStatus(b)] || cropName(a).localeCompare(cropName(b)),
    );

  const tiles: [string, string, number][] = [
    ['var(--p-green700)', 'Active', totals.active],
    ['var(--p-brown)', 'Planned', totals.planned],
    ['var(--p-n400)', 'Past', totals.past],
    ['var(--p-red)', 'Crops without a plan', totals.withoutPlan],
  ];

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
      <button
        className={clsx(styles.btn, styles.primary, styles.block)}
        onClick={() => navigate(`${BASE}/add`)}
      >
        <PlusCircle />
        Add a crop
      </button>
      <div className={styles.filters}>
        {tiles.map(([colour, label, count]) => (
          <button
            key={label}
            className={styles.ftile}
            onClick={() => notInPrototype(`filtering by ${label}`)}
            data-testid={`count-${label}`}
          >
            <span className={styles.num} style={{ background: colour }}>
              {count}
            </span>
            {label}
          </button>
        ))}
      </div>
      <ForUx>
        Should a crop whose plantings are all Past (harvested or abandoned) count under &quot;Crops
        without a plan&quot;? Does the tile mean &quot;nothing coming up&quot; or &quot;never
        planted&quot;?
      </ForUx>
      <FigmaVsUx>
        <FigmaLink node="85809:86627" />: each crop card shows a count for each status. <UxLink />:
        each card shows one tag: Active if the crop has an Active planting, else Planned, else No
        plan
      </FigmaVsUx>
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Your crops</h2>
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
                <StatusTag status={topStatus(farmCrop)} />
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
            </div>
          ))
        )}
      </div>
      {archived.length > 0 && (
        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Archived crops</h2>
          </div>
          <div className={styles.rows}>
            {archived.map((farmCrop) => (
              <Link
                key={farmCrop.id}
                to={`${BASE}/${farmCrop.id}`}
                className={clsx(styles.row, styles.rowMuted)}
                data-testid={`archived-crop-${farmCrop.id}`}
              >
                <span className={styles.main}>
                  <span className={styles.t}>{cropName(farmCrop)}</span>
                  <span className={styles.m}>{varietiesText(farmCrop)}</span>
                </span>
              </Link>
            ))}
          </div>
          <ForUx>
            where archived crops are found: Figma draws Restore (S1.5) but no way back to an
            archived crop. The code prototype lists them here, out of the grid and the counts
          </ForUx>
        </div>
      )}
    </div>
  );
}
