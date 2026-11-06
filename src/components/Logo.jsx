import React from 'react';
import { cn } from '@shadcn/ui';

export default function Logo({ className, alt = 'Fotissimo' }) {
    return (
        <span
            role={alt ? 'img' : undefined}
            aria-label={alt || undefined}
            aria-hidden={alt ? undefined : true}
            className={cn('inline-flex items-center font-bold tracking-tight select-none leading-none', className)}
        >
            Fotissimo
        </span>
    );
}
