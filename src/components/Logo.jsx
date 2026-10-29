import React from 'react';
import { cn } from '@shadcn/ui';

export default function Logo({ className, alt = 'Fotissimo' }) {
    return (
        <img src="assets/fotissimo_logo-5f9aa103.png" alt={alt} width="332" height="116"
            className={cn('w-auto select-none', className)} draggable="false" />
    );
}