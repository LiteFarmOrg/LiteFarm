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

import { Route, Routes } from 'react-router-dom';
import CropsLanding from './CropsLanding';
import { AddCropSearch, NewCropForm, PlanOrLog } from './AddCrop';
import PlanEssentials from './PlanEssentials';
import LogEssentials from './LogEssentials';
import CropPage from './CropPage';
import PlantingPage from './PlantingPage';
import VarietyPage from './VarietyPage';
import { LocationRecord, LocationsList } from './LocationPages';
import { NoticeProvider } from './common';

export default function ProtoCrops({ isCompactSideMenu }: { isCompactSideMenu?: boolean }) {
  return (
    <NoticeProvider isCompactSideMenu={isCompactSideMenu}>
      <Routes>
        <Route index element={<CropsLanding />} />
        <Route path="add" element={<AddCropSearch />} />
        <Route path="add/new" element={<NewCropForm />} />
        <Route path="locations" element={<LocationsList />} />
        <Route path="location/:locationId" element={<LocationRecord />} />
        <Route path="planting/:plantingId" element={<PlantingPage />} />
        <Route path=":farmCropId" element={<CropPage />} />
        <Route path=":farmCropId/start" element={<PlanOrLog />} />
        <Route path=":farmCropId/plan" element={<PlanEssentials />} />
        <Route path=":farmCropId/log" element={<LogEssentials />} />
        <Route path=":farmCropId/variety/:varietyId" element={<VarietyPage />} />
      </Routes>
    </NoticeProvider>
  );
}
