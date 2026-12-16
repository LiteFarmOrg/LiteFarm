import PropTypes from 'prop-types';
import CalendarIcon from '../../../assets/images/task/Calendar.svg?react';
import UnassignedIcon from '../../../assets/images/task/Unassigned.svg?react';
import styles from './styles.module.scss';

import getTaskTypeIcon from '../../util/getTaskTypeIcon';

import { useTranslation } from 'react-i18next';
import { CardWithStatus } from '../index';
import clsx from 'clsx';

const statusColorMap = {
  planned: 'secondary',
  late: 'secondary',
  completed: 'completed',
  abandoned: 'completed',
};

const activeCardColorMap = {
  planned: 'taskCurrentActive',
  late: 'taskCurrentActive',
  completed: 'taskMarkedActive',
  abandoned: 'taskMarkedActive',
};

export const taskStatusTranslateKey = {
  forReview: 'FOR_REVIEW',
  planned: 'PLANNED',
  completed: 'COMPLETED',
  late: 'LATE',
  abandoned: 'ABANDONED',
};

import { languageCodes } from '../../../hooks/useLanguageOptions';
import { getIntlDate } from '../../../util/date-migrate-TS';
import { getFirstNameWithLastInitial } from '../../../util/getFirstNameWithLastInitial';
import RevisionInfoText from '../../RevisionInfoText';

export const PureTaskCard = ({
  taskType,
  status,
  locationName,
  cropVarietyName,
  completeOrDueDate,
  assignee = null,
  style,
  onClick = null,
  onClickAssignee = null,
  onClickCompleteOrDueDate = null,
  selected,
  happiness,
  classes = { card: {} },
  isAdmin,
  isAssignee,
  language,
  revision_date,
  reviser,
  to_sync = false,
  actions,
  selectionCheckbox,
  ...props
}) => {
  const { t } = useTranslation();
  const isCustomType = !!taskType.farm_id;
  const TaskIcon = getTaskTypeIcon(isCustomType ? 'CUSTOM_TASK' : taskType.task_translation_key);
  const onAssignTask = (e) => {
    e.stopPropagation();
    onClickAssignee?.();
  };
  const onAssignDate = (e) => {
    e.stopPropagation();
    onClickCompleteOrDueDate?.();
  };

  const isAssigneeInactive = assignee?.status === 'Inactive';
  const assigneeName = assignee ? getFirstNameWithLastInitial(assignee) : '';

  const isRevised = !!revision_date;

  return (
    <CardWithStatus
      data-cy="taskCard"
      color={selected ? activeCardColorMap[status] : statusColorMap[status]}
      style={style}
      status={status}
      label={t(`TASK.STATUS.${taskStatusTranslateKey[status]}`)}
      className={clsx(to_sync && styles.cardAwaitingSync)}
      classes={{
        ...classes,
        card: {
          display: 'flex',
          flexDirection: 'row',
          minHeight: '98px',
          minWidth: '312px',
          padding: '16px',
          ...classes.card,
        },
      }}
      onClick={to_sync ? undefined : onClick}
      score={happiness}
      to_sync={to_sync}
    >
      <div className={styles.taskIconColumn}>
        <TaskIcon className={styles.taskIcon} />
        {selectionCheckbox}
      </div>
      <div className={styles.info}>
        <div className={styles.mainTypographySansColor}>
          {t(`task:${taskType.task_translation_key}`)}
        </div>
        <div className={styles.subMain}>
          {locationName || t('TASK.CARD.MULTIPLE_LOCATIONS')}
          {cropVarietyName && ` | ${cropVarietyName}`}
        </div>
        <div onClick={onAssignDate} className={styles.dateUserContainer}>
          <div
            className={
              status === 'completed' || status === 'abandoned' || !isAdmin
                ? styles.iconTextContainerNoUnderline
                : styles.iconTextContainer
            }
          >
            <CalendarIcon />
            <div data-cy="taskCard-dueDate">
              {getIntlDate(
                status === 'abandoned' ? props['abandonDate'] : completeOrDueDate,
                language,
              )}
            </div>
          </div>
          {assignee ? (
            <div
              className={
                status === 'completed' || status === 'abandoned' || (!isAdmin && !isAssignee)
                  ? styles.iconTextContainerNoUnderline
                  : styles.iconTextContainer
              }
              onClick={onAssignTask}
            >
              <div
                className={clsx(
                  styles.firstInitial,
                  styles.icon,
                  isAssigneeInactive ? styles.inactive : '',
                )}
              >
                {assignee.first_name.toUpperCase().charAt(0)}
              </div>
              <div className={clsx(isAssigneeInactive ? styles.inactive : '')}>
                {isAssigneeInactive
                  ? `${assigneeName} (${t('STATUS.INACTIVE').toLowerCase()})`
                  : assigneeName}
              </div>
            </div>
          ) : (
            <div
              data-cy="taskCard-assignee"
              className={clsx(styles.iconTextContainer, styles.unassigned)}
              onClick={onAssignTask}
              style={{ cursor: onClickAssignee ? 'pointer' : 'default' }}
            >
              <UnassignedIcon />
              <div>{t('TASK.UNASSIGNED')}</div>
            </div>
          )}
        </div>
      </div>
      {isRevised && (
        <div className={styles.revisionInfo}>
          <RevisionInfoText revisionDate={revision_date} reviser={reviser} language={language} />
        </div>
      )}
      {to_sync && <span className={styles.willSaveText}>{t('TASK.WILL_SAVE_ONLINE')}</span>}
      {actions}
    </CardWithStatus>
  );
};

PureTaskCard.propTypes = {
  style: PropTypes.object,
  status: PropTypes.oneOf(['late', 'planned', 'completed', 'abandoned', 'forReview']),
  classes: PropTypes.shape({ container: PropTypes.object, card: PropTypes.object }),
  onClick: PropTypes.func,
  happiness: PropTypes.oneOf([1, 2, 3, 4, 5, 0, null]),
  locationName: PropTypes.string,
  taskType: PropTypes.object,
  cropVarietyName: PropTypes.string,
  completeOrDueDate: PropTypes.string,
  assignee: PropTypes.object,
  onClickAssignee: PropTypes.func,
  onClickCompleteOrDueDate: PropTypes.func,
  selected: PropTypes.bool,
  language: PropTypes.oneOf(languageCodes),
  to_sync: PropTypes.bool,
  actions: PropTypes.node,
  selectionCheckbox: PropTypes.node,
};
