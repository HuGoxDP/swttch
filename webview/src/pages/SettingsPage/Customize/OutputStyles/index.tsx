import { useCliConfig } from '@/contexts/CliConfigContext';
import { useTranslation } from '@/i18n';
import { SettingSection } from '../../common';
import { TabMessage } from '../TabMessage';
import { OutputStyleRow } from './OutputStyleRow';
import { readOutputStyles } from './outputStylesModel';

/**
 * Settings > Customize > Output styles: the `outputStyle` of the open scope, chosen from the styles the CLI offers
 * (the dropdown is the list; the active one is the selection).
 */
export function OutputStylesSettings() {
  const { t } = useTranslation('settings');
  const { controlResponse, isLoading } = useCliConfig();
  const styles = readOutputStyles(controlResponse);

  let body;
  if (!styles) {
    body = <TabMessage>{isLoading ? t('customize.loading') : t('customize.outputStyles.unavailable')}</TabMessage>;
  } else if (styles.available.length === 0) {
    body = <TabMessage>{t('customize.outputStyles.empty')}</TabMessage>;
  } else {
    body = (
      <SettingSection>
        <OutputStyleRow styles={styles} />
      </SettingSection>
    );
  }

  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold text-text-primary">{t('nav.output-styles')}</h2>
      {body}
    </div>
  );
}
