import { useI18n } from '../../i18n';
import { Overlay } from '../../ui/Overlay';

interface DataDirectoryDialogProps {
  isOpen: boolean;
  currentDataDir: string;
  newDataDir: string;
  isMigrating: boolean;
  onPickDirectory: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DataDirectoryDialog({
  isOpen,
  currentDataDir,
  newDataDir,
  isMigrating,
  onPickDirectory,
  onConfirm,
  onCancel,
}: DataDirectoryDialogProps) {
  const { t } = useI18n();

  return (
    <Overlay label={t('dialog.dataDirTitle')} open={isOpen} onClose={() => { if (!isMigrating) onCancel(); }} dialogClassName="data-directory-dialog">
      <div className="p-5">
        <h3 id="data-directory-title" className="text-lg font-semibold text-foreground mb-4">{t('dialog.dataDirTitle')}</h3>
        <p className="text-sm text-muted-foreground mb-4 break-all">{t('dialog.dataDirCurrent', { dir: currentDataDir })}</p>
        <div className="mb-4">
          <label htmlFor="data-directory-target" className="block text-sm font-medium text-foreground mb-2">{t('dialog.dataDirTarget')}</label>
          <div className="flex gap-2">
            <input
              id="data-directory-target"
              type="text"
              value={newDataDir}
              readOnly
              placeholder={t('dialog.dataDirPlaceholder')}
              className="min-w-0 flex-1 px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground text-sm font-mono"
            />
            <button
              onClick={onPickDirectory}
              className="px-3 py-2 bg-gray-200 dark:bg-gray-700 text-foreground rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors text-sm font-medium"
              disabled={isMigrating}
            >
              {t('common.select')}
            </button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {t('dialog.dataDirHint')}
          </p>
          <p className="text-xs text-destructive mt-2">{t('dialog.dataDirDanger')}</p>
        </div>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors" disabled={isMigrating}>
            {t('common.cancel')}
          </button>
          <button
            onClick={onConfirm}
            disabled={isMigrating || !newDataDir.trim()}
            className="px-4 py-2 bg-primary text-primary-foreground text-sm font-medium rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {isMigrating ? (
              <>
                <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                {t('dialog.dataDirMigrating')}</>
            ) : t('dialog.dataDirConfirm')}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
