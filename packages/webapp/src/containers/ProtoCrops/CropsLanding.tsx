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
import Button from '../../components/Form/Button';
import { useGetFarmCropsQuery } from '../../store/api/cropPlanProtoApi';
import { BASE, CropPhoto, Undecided, cropName, photoOf, styles, useCatalogue } from './common';

export default function CropsLanding() {
  const navigate = useNavigate();
  const { data: farmCrops = [], isLoading } = useGetFarmCropsQuery();
  const catalogue = useCatalogue();
  const [search, setSearch] = useState('');

  const totals = farmCrops.reduce(
    (sum, farmCrop) => ({
      active: sum.active + farmCrop.counts.active,
      planned: sum.planned + farmCrop.counts.planned,
      past: sum.past + farmCrop.counts.past,
      withoutPlan:
        sum.withoutPlan + (farmCrop.counts.active + farmCrop.counts.planned === 0 ? 1 : 0),
    }),
    { active: 0, planned: 0, past: 0, withoutPlan: 0 },
  );

  const shown = farmCrops.filter((farmCrop) =>
    cropName(farmCrop).toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className={styles.page}>
      <h2 className={styles.title} style={{ marginBottom: 16 }}>
        Crops on your farm
      </h2>
      <input
        className={styles.input}
        placeholder="Search crops"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <Button color="primary" fullLength className={styles.primary} onClick={() => navigate(`${BASE}/add`)}>
        + Add a crop
      </Button>
      <div className={styles.grid} style={{ marginTop: 12 }}>
        <div className={styles.tile}>
          <span className={styles.countActive}>{totals.active}</span> Active
        </div>
        <div className={styles.tile}>
          <span className={styles.countPlanned}>{totals.planned}</span> Planned
        </div>
        <div className={styles.tile}>
          <span className={styles.countPast}>{totals.past}</span> Past
        </div>
        <div className={styles.tile}>
          <span className={styles.countNoPlan}>{totals.withoutPlan}</span> Crops without a plan
        </div>
      </div>
      <Undecided>
        &quot;Crops without a plan&quot; is counted on the client: 0 Active and 0 Planned (Past only counts too)
      </Undecided>
      <h4 className={styles.subheading} style={{ marginTop: 20 }}>
        Your crops
      </h4>
      {isLoading && <p className={styles.caption}>Loading…</p>}
      <div className={styles.grid}>
        {shown.map((farmCrop) => (
          <Link
            key={farmCrop.id}
            to={`${BASE}/${farmCrop.id}`}
            data-testid={`crop-card-${farmCrop.id}`}
            className={styles.cropCard}
          >
            <div className={styles.cropPhoto}>
              <CropPhoto src={photoOf(farmCrop, catalogue)} />
              <div className={styles.cropCounts}>
                {farmCrop.counts.active > 0 && (
                  <span className={styles.countActive}>{farmCrop.counts.active}</span>
                )}
                {farmCrop.counts.planned > 0 && (
                  <span className={styles.countPlanned}>{farmCrop.counts.planned}</span>
                )}
                {farmCrop.counts.past > 0 && <span className={styles.countPast}>{farmCrop.counts.past}</span>}
              </div>
            </div>
            <div className={styles.cropText}>
              <div className={styles.cardTitle}>{cropName(farmCrop)}</div>
              <div className={styles.caption}>
                {farmCrop.varieties.length
                  ? farmCrop.varieties.map((variety) => variety.name).join(', ')
                  : 'No varieties'}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
