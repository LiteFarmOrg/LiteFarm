/*
 *  Copyright 2021 - 2025 LiteFarm.org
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
import { useMemo } from 'react';
import MultiStepPageTitle from '../../../PageTitle/MultiStepPageTitle';
import { useTranslation } from 'react-i18next';
import Form from '../../../Form';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import Button from '../../../Form/Button';
import { AddLink, Error, Label, Main, SubtractLink } from '../../../Typography';
import Unit from '../../../Form/Unit';
import { harvestAmounts, roundToTwoDecimal } from '../../../../util/convert-units/unit';
import ReactSelect from '../../../Form/ReactSelect';
import UnitLabel from './UnitLabel';
import { colors } from '../../../../assets/theme';
import PageBreak from '../../../PageBreak';
import navStyles from '@navStyles';

const HARVEST_USE_QUANTITY_UNIT = 'quantity_unit';
const HARVEST_USE_QUANTITY = 'quantity';
const HARVEST_USE_TYPE = 'harvest_use_type_id';

const formatHarvestUse = (harvestUse, harvestUseTypes, t) => {
  const { quantity, quantity_unit, harvest_use_type_id } = harvestUse;
  const useType = harvestUseTypes.find((type) => type.harvest_use_type_id === harvest_use_type_id);

  return {
    [HARVEST_USE_QUANTITY]: quantity,
    [HARVEST_USE_QUANTITY_UNIT]: quantity_unit,
    [HARVEST_USE_TYPE]: {
      value: harvest_use_type_id,
      label: t(`harvest_uses:${useType.harvest_use_type_translation_key}`),
    },
  };
};

const formatHarvestUses = (persistedFormData, task, harvestUseTypes, t) => {
  if (persistedFormData?.harvest_uses) {
    return persistedFormData.harvest_uses;
  }

  const isCompleted = !!task.complete_date;

  return isCompleted
    ? task.harvest_task.harvest_use.map((use) => formatHarvestUse(use, harvestUseTypes, t))
    : [{}];
};

export default function PureHarvestUses({
  onContinue,
  onGoBack,
  dialog,
  system,
  persistedFormData,
  useHookFormPersist,
  amount,
  unit,
  harvestUseTypes,
  task,
  onAddHarvestType,
}) {
  const { t } = useTranslation();

  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setValue,
    control,
    formState: { isValid },
  } = useForm({
    mode: 'onChange',
    shouldUnregister: false,
    defaultValues: {
      ...persistedFormData,
      harvest_uses: formatHarvestUses(persistedFormData, task, harvestUseTypes, t),
      ...structuredClone(task),
    },
  });

  const { historyCancel } = useHookFormPersist(getValues);

  const progress = 50;

  const { fields, append, remove, swap } = useFieldArray({
    control,
    name: 'harvest_uses',
    shouldUnregister: false,
  });

  const watchFields = watch('harvest_uses');
  const quantities = watchFields.map((field) => field[HARVEST_USE_QUANTITY]);

  const { amount_to_allocate } = useMemo(() => {
    let allocated_amount = 0;
    for (let field of watchFields) {
      const quantity = field[HARVEST_USE_QUANTITY] || 0;
      if (quantity !== undefined) {
        allocated_amount += quantity;
      }
    }
    return { amount_to_allocate: amount - allocated_amount };
  }, [quantities]);

  const harvestUseIds = watchFields.map((field) => field?.[HARVEST_USE_TYPE]?.value);

  const harvest_uses_options = useMemo(() => {
    return harvestUseTypes
      .map((harvestUseType) => ({
        value: harvestUseType.harvest_use_type_id,
        label: t(`harvest_uses:${harvestUseType.harvest_use_type_translation_key}`),
      }))
      .filter((harvestUseType) => !harvestUseIds.includes(harvestUseType.value));
  }, [harvestUseIds]);

  const disabled = !isValid || roundToTwoDecimal(amount_to_allocate) !== 0;

  return (
    <Form
      dialog={dialog}
      buttonGroup={
        <Button
          data-cy="harvestUses-continue"
          type="submit"
          disabled={disabled}
          fullLength={!dialog}
        >
          {t('common:CONTINUE')}
        </Button>
      }
      onSubmit={handleSubmit(onContinue)}
    >
      {!dialog && (
        <MultiStepPageTitle
          style={{ marginBottom: '24px' }}
          onGoBack={onGoBack}
          onCancel={historyCancel}
          title={t('TASK.COMPLETE_TASK')}
          value={progress}
        />
      )}

      <Main style={{ marginBottom: '24px' }}>{t('TASK.HOW_WILL_HARVEST_BE_USED')}</Main>

      <Label style={{ marginBottom: '16px' }}>
        {t('TASK.AMOUNT_TO_ALLOCATE')}
        <UnitLabel style={{ marginLeft: '12px' }} amount={amount_to_allocate} unitLabel={unit} />
      </Label>

      <AddLink
        style={{ marginBottom: '24px' }}
        onClick={() => {
          onAddHarvestType();
        }}
        className={navStyles.hideWhenOffline}
      >
        {t('TASK.ADD_CUSTOM_HARVEST_USE')}
      </AddLink>

      {fields.map((field, index) => {
        return (
          <div key={field.id}>
            <Controller
              style={{ zIndex: '1' }}
              control={control}
              name={`harvest_uses.${index}.` + HARVEST_USE_TYPE}
              render={({ field }) => (
                <ReactSelect
                  data-cy="harvestUses-use"
                  options={harvest_uses_options}
                  label={t('TASK.HARVEST_USE')}
                  required={true}
                  {...field}
                />
              )}
              rules={{ required: true }}
            />
            <Unit
              data-cy="harvestUses-quantity"
              register={register}
              style={{ marginBottom: '14px', marginTop: '40px', zIndex: '0' }}
              label={t('common:QUANTITY')}
              name={`harvest_uses.${index}.` + HARVEST_USE_QUANTITY}
              displayUnitName={`harvest_uses.${index}.` + HARVEST_USE_QUANTITY_UNIT}
              unitType={harvestAmounts}
              system={system}
              hookFormSetValue={setValue}
              hookFormGetValue={getValues}
              hookFromWatch={watch}
              control={control}
              required
              data-testid={`quantity-${index}`}
            />
            {fields.length > 1 && (
              <div>
                <SubtractLink
                  style={{ float: 'right', color: '#AA5F04' }}
                  color={'#AA5F04'}
                  onClick={() => {
                    remove(index);
                  }}
                >
                  {t('TASK.REMOVE_HARVEST_USE')}
                </SubtractLink>
              </div>
            )}
            {index !== fields.length - 1 && (
              <div style={{ marginTop: '40px', marginBottom: '24px' }}>
                <PageBreak />
              </div>
            )}
          </div>
        );
      })}
      {roundToTwoDecimal(amount_to_allocate) < 0 && (
        <Error style={{ marginBottom: '20px' }}>{t('TASK.QUANTITY_CANNOT_EXCEED')}</Error>
      )}

      <AddLink
        style={{ color: colors.blue700 }}
        onClick={() => {
          append({});
        }}
      >
        {t('TASK.ADD_HARVEST_USE')}
      </AddLink>
    </Form>
  );
}
