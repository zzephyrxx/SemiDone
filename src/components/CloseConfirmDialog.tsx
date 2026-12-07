import { useI18n } from '../i18n';
import React from 'react';
import { Power, X } from '../ui/icons';
import { useDialogMotion } from '../ui/useDialogMotion';
import { Surface } from '../ui/Surface';
import { useDraggableDialog } from '../ui/useDraggableDialog';

interface CloseConfirmDialogProps {
  isOpen: boolean;
  zenWindow?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function CloseConfirmDialog({ isOpen, zenWindow = false, onConfirm, onCancel }: CloseConfirmDialogProps) {
  const { t } = useI18n();
  const { root, present } = useDialogMotion(isOpen);
  const drag = useDraggableDialog(present);
  if (!present) return null;

  return (
    <div ref={root} className={`close-dialog-overlay fixed inset-0 bg-black/50 flex items-center justify-center z-50${zenWindow ? '' : ' liquid-glass-modal-overlay'}`}>
      <Surface role="dialog" material={zenWindow ? 'solid' : 'auto'} elementRef={drag.surface}
        htmlRole="alertdialog"
        aria-modal="true"
        aria-labelledby="close-app-title"
        aria-describedby="close-app-description"
        className={`close-dialog bg-background border border-border rounded-lg shadow-lg p-6 w-80 mx-4${zenWindow ? '' : ' liquid-glass-modal-surface'}`}
      >
        {/* Header */}
        <div {...drag.handle} aria-label={t('dialog.closeDragAria')} className="dialog-drag-handle close-dialog-header flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <div className="close-dialog-icon w-8 h-8 bg-destructive/10 rounded-full flex items-center justify-center">
              <Power className="w-4 h-4 text-destructive" />
            </div>
            <h3 id="close-app-title" className="text-lg font-semibold text-foreground">{t('dialog.closeTitle')}</h3>
          </div>
          <button
            onClick={onCancel}
            aria-label={t('dialog.closeCancelAria')}
            className="dialog-close-button close-dialog-dismiss p-1 rounded-full hover:bg-accent transition-colors"
          >
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        {/* Content */}
        <div id="close-app-description" className="close-dialog-body mb-6">
          <p className="text-sm text-muted-foreground">
            {t('dialog.closePromptPrefix')}<span className="font-medium text-foreground">{t('app.windowTitle')}</span>{t('dialog.closePromptSuffix')}
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            {t('dialog.closeSubtext')}
          </p>
        </div>

        {/* Actions */}
        <div className="close-dialog-footer flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent rounded-lg transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-lg transition-colors flex items-center space-x-1"
          >
            <Power className="w-4 h-4" />
            <span>{t('dialog.closeTitle')}</span>
          </button>
        </div>
      </Surface>
    </div>
  );
}
