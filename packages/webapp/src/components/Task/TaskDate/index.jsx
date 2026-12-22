import React, { useRef, useState } from 'react';
import Checkbox from '../../Form/Checkbox';
import PureRepeatCropPlan from '../../RepeatCropPlan';
import MultiStepPageTitle from '../../PageTitle/MultiStepPageTitle';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import Form from '../../Form';
import { useForm } from 'react-hook-form';
import Button from '../../Form/Button';
import Input from '../../Form/Input';
import { Main } from '../../Typography';

export default function PureTaskDate({
  onContinue,
  onGoBack,
  persistedFormData,
  useHookFormPersist,
  progress = 28,
  allowRepeat = true,
}) {
  const { t } = useTranslation();

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    watch,
    formState: { isValid, errors },
  } = useForm({
    mode: 'onChange',
    shouldUnregister: false,
    defaultValues: { ...persistedFormData },
  });

  const { historyCancel } = useHookFormPersist(getValues);

  const DUE_DATE = 'due_date';
  const date = watch(DUE_DATE);

  const canRepeat =
    allowRepeat && !persistedFormData?.irrigation_task?.irrigation_prescription_external_id;
  const [repeating, setRepeating] = useState(!!persistedFormData?.taskRepeat && canRepeat);
  const submitRepeat = useRef(null);

  const continueWithSchedule = (preview) => {
    setValue('taskRepeat', preview);
    onContinue(date)();
  };

  const submit = () => {
    if (repeating) {
      return submitRepeat.current();
    }
    continueWithSchedule(false);
  };

  return (
    <Form
      buttonGroup={
        <Button data-cy="addTask-continue" type={'submit'} disabled={!isValid || !date} fullLength>
          {t('common:CONTINUE')}
        </Button>
      }
      onSubmit={handleSubmit(submit)}
    >
      <MultiStepPageTitle
        style={{ marginBottom: '24px' }}
        onGoBack={onGoBack}
        onCancel={historyCancel}
        title={t('MANAGEMENT_DETAIL.ADD_A_TASK')}
        value={progress}
      />

      <Main style={{ marginBottom: '16px' }}>{t('TASK.SELECT_DATE')}</Main>

      <Input
        openCalendar
        autoFocus
        data-cy="addTask-taskDate"
        type={'date'}
        label={t('common:DATE')}
        hookFormRegister={register(DUE_DATE, {
          required: true,
        })}
        errors={errors[DUE_DATE] && t('common:REQUIRED')}
      />
      {canRepeat && (
        <Checkbox
          style={{ marginTop: '24px' }}
          label={t('ADD_TASK.TASK_REPEATS')}
          checked={repeating}
          onChange={(event) => setRepeating(event.target.checked)}
        />
      )}
      {repeating && date && (
        <PureRepeatCropPlan
          origStartDate={date}
          initialPreview={persistedFormData?.taskRepeat}
          inlineSubmitRef={submitRepeat}
          onPreviewTask={continueWithSchedule}
        />
      )}
    </Form>
  );
}

PureTaskDate.propTypes = {
  onContinue: PropTypes.func,
  onGoBack: PropTypes.func,
  onCancel: PropTypes.func,
  allowRepeat: PropTypes.bool,
  useHookFormPersist: PropTypes.func,
  persistedFormData: PropTypes.object,
};
