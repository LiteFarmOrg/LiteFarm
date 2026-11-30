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

import { Link, useNavigate, useParams } from 'react-router-dom';
import { useGetFarmCropsQuery, useGetPlantingsQuery } from '../../store/api/cropPlanProtoApi';
import {
  BASE,
  Back,
  StatusTag,
  card,
  cropName,
  formatDate,
  page,
  primaryButton,
  useCroplandLocations,
  varietyName,
} from './common';

export default function CropPage() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [], isLoading } = useGetPlantingsQuery(farm_crop_id);
  const { nameOf } = useCroplandLocations();

  const groups: (string | null)[] = [
    ...(farmCrop?.varieties.map((variety) => variety.id) ?? []),
    null,
  ];

  return (
    <div style={page}>
      <Back to={BASE}>Crops</Back>
      <h2>{cropName(farmCrop)}</h2>
      <p style={{ color: '#667', fontSize: 12 }}>
        Minimal crop page for the prototype: plantings grouped by variety.
      </p>
      <button style={primaryButton} onClick={() => navigate(`${BASE}/${farm_crop_id}/plan`)}>
        + Plan a planting
      </button>
      {isLoading && <p>Loading…</p>}
      {groups.map((variety_id) => {
        const inGroup = plantings.filter((planting) => planting.variety_id === variety_id);
        if (!inGroup.length) {
          return null;
        }
        return (
          <div key={variety_id ?? 'none'}>
            <h4>{varietyName(farmCrop, variety_id)}</h4>
            {inGroup.map((planting) => (
              <Link
                key={planting.id}
                to={`${BASE}/planting/${planting.id}`}
                data-testid={`planting-link-${planting.id}`}
                style={{ ...card, display: 'block', textDecoration: 'none', color: 'inherit' }}
              >
                <StatusTag status={planting.status} /> <strong>{planting.name}</strong> #{planting.id}
                <div style={{ fontSize: 12, color: '#667' }}>
                  {nameOf(planting.final.location_id)} · {planting.final.share_percent ?? '—'}% · sown{' '}
                  {formatDate(planting.sowing_date)}
                </div>
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}
