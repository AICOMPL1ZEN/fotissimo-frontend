import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';

const cx = (...a) => a.filter(Boolean).join(' ');

/* ---------- Textarea ---------- */
export const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cx(
      'flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm',
      'placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      'disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

/* ---------- Switch ---------- */
export const Switch = React.forwardRef(
  ({ className, checked, defaultChecked, onCheckedChange, disabled, ...props }, ref) => {
    const [inner, setInner] = React.useState(!!defaultChecked);
    const controlled = checked !== undefined;
    const on = controlled ? !!checked : inner;
    const toggle = () => {
      if (disabled) return;
      if (!controlled) setInner(!on);
      onCheckedChange?.(!on);
    };
    return (
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={on}
        data-state={on ? 'checked' : 'unchecked'}
        disabled={disabled}
        onClick={toggle}
        className={cx(
          'inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
          on ? 'bg-primary' : 'bg-input',
          className
        )}
        {...props}
      >
        <span
          className={cx(
            'block h-5 w-5 rounded-full bg-background shadow transition-transform',
            on ? 'translate-x-5' : 'translate-x-0'
          )}
        />
      </button>
    );
  }
);
Switch.displayName = 'Switch';

/* ---------- Progress ---------- */
export function Progress({ value = 0, max = 100, className, ...props }) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cx('relative h-2 w-full overflow-hidden rounded-full bg-secondary', className)}
      {...props}
    >
      <div className="h-full bg-primary transition-all" style={{ width: pct + '%' }} />
    </div>
  );
}

/* ---------- Badge ---------- */
const badgeVariants = {
  default: 'bg-primary text-primary-foreground',
  secondary: 'bg-secondary text-secondary-foreground',
  outline: 'border border-input text-foreground',
  destructive: 'bg-destructive text-destructive-foreground',
};
export function Badge({ variant = 'default', className, ...props }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        badgeVariants[variant] || badgeVariants.default,
        className
      )}
      {...props}
    />
  );
}

/* ---------- Tabs ---------- */
const TabsCtx = React.createContext(null);
export function Tabs({ value, defaultValue, onValueChange, className, children, ...props }) {
  const [inner, setInner] = React.useState(defaultValue);
  const current = value !== undefined ? value : inner;
  const set = (v) => {
    if (value === undefined) setInner(v);
    onValueChange?.(v);
  };
  return (
    <TabsCtx.Provider value={{ current, set }}>
      <div className={className} {...props}>{children}</div>
    </TabsCtx.Provider>
  );
}
export function TabsList({ className, ...props }) {
  return (
    <div
      role="tablist"
      className={cx('inline-flex items-center rounded-md bg-muted p-1 text-muted-foreground', className)}
      {...props}
    />
  );
}
export function TabsTrigger({ value, className, ...props }) {
  const ctx = React.useContext(TabsCtx);
  const active = ctx?.current === value;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-state={active ? 'active' : 'inactive'}
      onClick={() => ctx?.set(value)}
      className={cx(
        'rounded-sm px-3 py-1.5 text-sm font-medium transition-colors',
        active ? 'bg-background text-foreground shadow' : 'hover:text-foreground',
        className
      )}
      {...props}
    />
  );
}
export function TabsContent({ value, className, ...props }) {
  const ctx = React.useContext(TabsCtx);
  if (ctx?.current !== value) return null;
  return <div role="tabpanel" className={className} {...props} />;
}

/* ---------- Dialog-Bausteine (nur falls in index.jsx nicht vorhanden) ---------- */
export function DialogHeader({ className, ...props }) {
  return <div className={cx('flex flex-col gap-1.5 text-left', className)} {...props} />;
}
export function DialogFooter({ className, ...props }) {
  return <div className={cx('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />;
}
export const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cx('text-lg font-semibold leading-none', className)} {...props} />
));
DialogTitle.displayName = 'DialogTitle';
export const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cx('text-sm text-muted-foreground', className)} {...props} />
));
DialogDescription.displayName = 'DialogDescription';

/* ---------- Sheet (Radix Dialog als Seitenpanel) ---------- */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

const sideCls = {
  left: 'inset-y-0 left-0 h-full w-3/4 max-w-sm border-r',
  right: 'inset-y-0 right-0 h-full w-3/4 max-w-sm border-l',
  top: 'inset-x-0 top-0 border-b',
  bottom: 'inset-x-0 bottom-0 border-t',
};
export const SheetContent = React.forwardRef(
  ({ side = 'left', className, children, ...props }, ref) => (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <DialogPrimitive.Content
        ref={ref}
        className={cx('fixed z-50 flex flex-col gap-4 bg-background p-6 shadow-lg', sideCls[side] || sideCls.left, className)}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label="Schließen"
          className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ×
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
);
SheetContent.displayName = 'SheetContent';
export function SheetHeader({ className, ...props }) {
  return <div className={cx('flex flex-col gap-1.5', className)} {...props} />;
}
export function SheetFooter({ className, ...props }) {
  return <div className={cx('mt-auto flex flex-col gap-2', className)} {...props} />;
}
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;
