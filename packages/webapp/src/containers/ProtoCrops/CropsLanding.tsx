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
import { useGetFarmCropsQuery } from '../../store/api/cropPlanProtoApi';
import { BASE, Undecided, card, cropName, input, page, primaryButton } from './common';

const Badge = ({ count, colour }: { count: number; colour: string }) => (
  <span
    style={{
      background: colour,
      color: 'white',
      borderRadius: 10,
      padding: '1px 7px',
      fontSize: 12,
      fontWeight: 700,
      marginLeft: 4,
    }}
  >
    {count}
  </span>
);

export default function CropsLanding() {
  const navigate = useNavigate();
  const { data: farmCrops = [], isLoading } = useGetFarmCropsQuery();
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
    <div style={page}>
      <h2>Crops on your farm</h2>
      <input
        style={input}
        placeholder="Search crops"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <button style={primaryButton} onClick={() => navigate(`${BASE}/add`)}>
        + Add a crop
      </button>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div style={card}>
          <Badge count={totals.active} colour="#2f7a4f" /> Active
        </div>
        <div style={card}>
          <Badge count={totals.planned} colour="#a35f00" /> Planned
        </div>
        <div style={card}>
          <Badge count={totals.past} colour="#7a7f8a" /> Past
        </div>
        <div style={card}>
          <Badge count={totals.withoutPlan} colour="#b3261e" /> Crops without a plan
          <br />
          <Undecided>counted on the client: 0 Active and 0 Planned (Past only counts too)</Undecided>
        </div>
      </div>
      <h4>Your crops</h4>
      {isLoading && <p>Loading…</p>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {shown.map((farmCrop) => (
          <Link
            key={farmCrop.id}
            to={`${BASE}/${farmCrop.id}`}
            data-testid={`crop-card-${farmCrop.id}`}
            style={{ ...card, textDecoration: 'none', color: 'inherit', display: 'block' }}
          >
            <div style={{ textAlign: 'right', minHeight: 20 }}>
              {farmCrop.counts.active > 0 && <Badge count={farmCrop.counts.active} colour="#2f7a4f" />}
              {farmCrop.counts.planned > 0 && <Badge count={farmCrop.counts.planned} colour="#a35f00" />}
              {farmCrop.counts.past > 0 && <Badge count={farmCrop.counts.past} colour="#7a7f8a" />}
            </div>
            <strong>{cropName(farmCrop)}</strong>
            <div style={{ color: '#667', fontSize: 12 }}>
              {farmCrop.varieties.length
                ? farmCrop.varieties.map((variety) => variety.name).join(', ')
                : 'No varieties'}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
