import type { ReactElement, ReactNode } from 'react';

export interface SettingSwitchProps {
  label: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  accentClass: string;
}

export function SettingSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  accentClass,
}: SettingSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-45 ${
        checked ? accentClass : 'bg-muted'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export interface SettingTileProps {
  icon: ReactElement;
  iconClass: string;
  title: ReactNode;
  description?: ReactNode;
  control: ReactElement;
}

export function SettingTile({ icon, iconClass, title, description, control }: SettingTileProps) {
  return (
    <div className="settings-tile flex min-h-[54px] items-center gap-3 rounded-xl border border-border/80 bg-background/35 p-3 transition-colors hover:border-primary/25">
      <div className={`settings-row-icon flex h-5 w-5 shrink-0 items-center justify-center ${iconClass}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-foreground">{title}</p>
        </div>
        {description ? (
          <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {control}
    </div>
  );
}
