import { useCallback, useEffect, useRef, useState } from 'react';
import './sidebar.css';

const STORAGE_KEY = 'fotissimo-sidebar-collapsed';
const MOBILE_QUERY = '(max-width: 900px)';

function useIsMobile() {
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches
  );

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = (e) => setMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return mobile;
}

/**
 * Zustand der Sidebar.
 * Desktop: ein- und ausklappen (nur Icons), Zustand bleibt im Browser gespeichert.
 * Mobil: Off-Canvas-Schublade mit Abdunklung.
 */
export function useSidebarState() {
  const isMobile = useIsMobile();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      /* Speicher nicht verfügbar: Zustand gilt nur für diese Sitzung */
    }
  }, [collapsed]);

  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  const toggle = useCallback(() => {
    if (isMobile) setMobileOpen((o) => !o);
    else setCollapsed((c) => !c);
  }, [isMobile]);

  const close = useCallback(() => setMobileOpen(false), []);

  return {
    isMobile,
    collapsed: !isMobile && collapsed,
    mobileOpen,
    toggle,
    close,
  };
}

function MenuIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

function CloseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

/** Button für den Header: auf dem Desktop ein- und ausklappen, mobil öffnen und schließen. */
export function SidebarToggle({ state, controls = 'fx-sidebar' }) {
  const expanded = state.isMobile ? state.mobileOpen : !state.collapsed;
  return (
    <button
      type="button"
      className="fx-sidebar-toggle"
      onClick={state.toggle}
      aria-controls={controls}
      aria-expanded={expanded}
      aria-label={expanded ? 'Navigation einklappen' : 'Navigation ausklappen'}
      title={expanded ? 'Navigation einklappen' : 'Navigation ausklappen'}
    >
      <MenuIcon />
    </button>
  );
}

/**
 * sections: [{ title: 'Bibliothek', items: [{ id: 'photos', label: 'Fotos', icon: IconComponent }] }]
 * footer: z. B. die Speicheranzeige. Wird im eingeklappten Zustand ausgeblendet.
 */
export default function Sidebar({ state, sections, activeId, onSelect, footer, id = 'fx-sidebar' }) {
  const { isMobile, collapsed, mobileOpen, close } = state;
  const closeRef = useRef(null);

  useEffect(() => {
    if (!isMobile || !mobileOpen) return undefined;

    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isMobile, mobileOpen, close]);

  const className = [
    'fx-sidebar',
    collapsed && 'is-collapsed',
    isMobile && 'is-mobile',
    mobileOpen && 'is-open',
  ].filter(Boolean).join(' ');

  return (
    <>
      {isMobile && mobileOpen && (
        <div className="fx-sidebar-backdrop" onClick={close} aria-hidden="true" />
      )}

      <nav id={id} className={className} aria-label="Hauptnavigation">
        {isMobile && (
          <div className="fx-sidebar-mobile-head">
            <span className="fx-sidebar-brand">Fotissimo</span>
            <button
              ref={closeRef}
              type="button"
              className="fx-sidebar-toggle"
              onClick={close}
              aria-label="Navigation schließen"
            >
              <CloseIcon />
            </button>
          </div>
        )}

        <div className="fx-sidebar-scroll">
          {sections.map((section) => (
            <div className="fx-sidebar-section" key={section.title}>
              <div className="fx-sidebar-heading">{section.title}</div>
              <ul className="fx-sidebar-list">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeId;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="fx-nav-item"
                        aria-current={active ? 'page' : undefined}
                        title={collapsed ? item.label : undefined}
                        onClick={() => {
                          onSelect(item.id);
                          if (isMobile) close();
                        }}
                      >
                        {Icon && <Icon className="fx-nav-icon" aria-hidden="true" />}
                        <span className="fx-nav-label">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {footer && <div className="fx-sidebar-footer">{footer}</div>}
      </nav>
    </>
  );
}
