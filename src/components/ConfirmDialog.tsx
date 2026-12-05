import { useI18n } from '../i18n';
import React, { useId, type RefObject } from 'react';
import { AlertTriangle, X } from '../ui/icons';
import { Overlay } from '../ui/Overlay';

export interface ConfirmDialogAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'danger' | 'secondary';
  disabled?: boolean;
  loading?: boolean;
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  actions: ConfirmDialogAction[];
  onClose: () => void;
  icon?: React.ReactNode;
  role?: 'dialog' | 'alertdialog';
  closeLabel?: string;
  returnFocus?: RefObject<HTMLElement>;
}

const ACTION_VARIANT_CLASS: Record<NonNullable<ConfirmDialogAction['variant']>, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  danger: 'bg-red-500 text-white hover:bg-red-600',
  secondary: 'border border-border text-foreground hover:bg-accent',
};

export default function ConfirmDialog({
  isOpen,
  title,
  description,
  actions,
  onClose,
  icon,
  role = 'alertdialog',
  closeLabel,
  returnFocus,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const descriptionId = useId();

  return (
    <Overlay
      open={isOpen}
      onClose={onClose}
      returnFocus={returnFocus}
      role={role}
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
      dialogClassName="ui-overlay-dialog--confirm"
    >
      <div className="p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            {icon ?? <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />}
            <h3 id={titleId} className="text-base font-semibold text-foreground truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel ?? t('dialog.confirmCloseAria')}
            className="dialog-close-button p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id={descriptionId} className="mb-5 text-sm text-muted-foreground leading-relaxed">
          {description}
        </div>

        <div className={`flex flex-wrap items-center justify-end gap-2 ${actions.length === 2 ? 'sm:flex-nowrap' : ''}`}>
          {actions.map((action) => {
            const variant = action.variant ?? 'secondary';
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                disabled={action.disabled || action.loading}
                aria-busy={action.loading || undefined}
                className={`px-3.5 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 ${ACTION_VARIANT_CLASS[variant]}`}
              >
                {action.loading && (
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin"
                  />
                )}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Overlay>
  );
}
