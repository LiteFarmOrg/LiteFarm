import PropTypes from 'prop-types';
import { DialogActions, DialogContent } from '@mui/material';
import { useTranslation } from 'react-i18next';
import Button from './Button';
import Layout from '../Layout';
import styles from './form.module.scss';

const Form = ({
  classes = { footer: { padding: '24px 16px 24px 16px', position: 'relative' } },
  children,
  buttonGroup,
  onSubmit,
  fullWidthContent = false,
  classNames = {},
  hasWhiteBackground = false,
  dialog = undefined,
}) => {
  const { t } = useTranslation();

  if (dialog) {
    return (
      <form onSubmit={onSubmit} className={styles.form} noValidate style={{ minHeight: 0 }}>
        <DialogContent>{children}</DialogContent>
        <DialogActions>
          <Button type="button" color="secondary" onClick={dialog.onCancel} disabled={dialog.busy}>
            {t('common:CANCEL')}
          </Button>
          {dialog.onBack && (
            <Button type="button" color="secondary" onClick={dialog.onBack} disabled={dialog.busy}>
              {t('common:BACK')}
            </Button>
          )}
          {buttonGroup}
        </DialogActions>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className={styles.form} noValidate={true}>
      <Layout
        buttonGroup={buttonGroup}
        classes={classes}
        isSVG={false}
        fullWidthContent={fullWidthContent}
        className={classNames?.layout}
        hasWhiteBackground={hasWhiteBackground}
      >
        {children}
      </Layout>
    </form>
  );
};

Form.propTypes = {
  children: PropTypes.oneOfType([PropTypes.arrayOf(PropTypes.node), PropTypes.node]),
  buttonGroup: PropTypes.node,
  classes: PropTypes.exact({
    container: PropTypes.object,
    footer: PropTypes.object,
  }),
  onSubmit: PropTypes.func,
  dialog: PropTypes.shape({
    onCancel: PropTypes.func.isRequired,
    onBack: PropTypes.func,
    busy: PropTypes.bool,
  }),
  classNames: PropTypes.exact({
    layout: PropTypes.string,
  }),
};

export default Form;
