# Fotissimo – Digital Asset Management (DAM) & Barrierefreie Mediathek

**Betreiber:** AI COMPL1ZEN UG (haftungsbeschränkt)  
**Frontend-URL:** https://fotissimo.compl1zen.de  
**Backend-API:** https://api.fotissimo.compl1zen.de  
**Aktuelle Version:** `v1.4.0` (Stand: 18.11.2026)

---

## Funktionsumfang (v1.4.0)

1. **DAM-Upload & EXIF-/GPS-Analyse (`UploadDialog.jsx`, `analyze.js`, `exif.js`)**
   - Drag & Drop Upload für Fotos und Videos mit automatischer `1280px` WebP/JPEG-Vorschaugenerierung.
   - Auslesen von Kamera, Objektiv, Brennweite, Blende, Belichtungszeit, ISO, Aufnahmedatum und GPS-Koordinaten inkl. Ortsauflösung.
   - Automatische DAM-Kategorisierung, Schlagwortvergabe und Archiv-Bildbeschreibung.

2. **KI-Alt-Texte & Barrierefreiheit nach WCAG 2.2 / BITV 2.0 (`analyze.js`, `LightboxPanel.jsx`)**
   - Strikte Trennung zwischen redaktioneller Archiv-Beschreibung (`aiCaption`) und Screenreader-Alternativtext (`altText`).
   - Automatische Bereinigung redundanter Phrasen („Bild von…“, „Foto zeigt…“), Kamera-Metadaten und roher Dateinamen (`IMG_1234.jpg`).
   - **Kontext-Umschalter in der Detailansicht:** `Standard (Website / CMS)`, `Redaktionell & Presse`, `Produkt & Detail`, `Porträt & Team`, `Dekoratives Bild (alt="")`.
   - **Live-Qualitätsprüfung:** Prüft Zeichenlänge (Idealbereich ≤ 125 Zeichen, Warnung ab 140 Zeichen), Dateinamen-Freiheit und Screenreader-Tauglichkeit.
   - **1-Klick-Export:** Kopieren des reinen Alt-Textes oder eines fertigen `<img src="..." alt="..." loading="lazy" />` HTML-Snippets.

3. **Sicheres Teilen & Gast-Freigaben (`SharedView.jsx`, `QrShare.jsx`, Backend `GET /public/kb/:id`)**
   - Öffentliche Token-Freigabelinks (`/?share=<token>&id=<kbId>`) inkl. QR-Code-Generator für externe Gäste ohne eigenes Benutzerkonto.
   - DSGVO-Standard: GPS-Koordinaten werden bei öffentlichen Freigaben standardmäßig serverseitig ausgeblendet (`hideGps: true`).
   - Internes Teilen mit registrierten Fotissimo-Nutzer:innen per E-Mail/Name sowie sofortiger Link-Widerruf.

4. **Persistente PostgreSQL-Datenhaltung & DSGVO-Konformität (`useLibrary.js`, `SettingsView.jsx`)**
   - Vollständige Speicherung aller Medien, Metadaten, Alben, Favoriten, Freigaben und Alt-Texte in `fotissimo-postgres` auf deutschem IONOS VPS (Coolify).
   - Optionale Vorbereitung für Cloudflare R2 (`VITE_R2_PUBLIC_BASE_URL` / `s3_url`), aktuell produktiv im `postgres-inline`-Modus.

---

## Versionshistorie (Changelog)

- **v1.4.0 (18.11.2026):**
  - Neu: WCAG 2.2 / BITV 2.0 KI-Alt-Text-Generator beim Upload und in der Lightbox (`analyze.js`, `UploadDialog.jsx`, `useLibrary.js`, `LightboxPanel.jsx`).
  - Neu: Kontext-Wahl (`Standard`, `Redaktionell`, `Produkt/Detail`, `Porträt/Team`, `Dekorativ alt=""`), Live-Qualitäts-Badge und 1-Klick-Kopierbuttons (`Alt-Text` & `HTML <img>`).
  - Neu: Überarbeiteter „?“-Hilfe-Dialog (`HelpDialog.jsx`) mit vollständigem Funktionsüberblick und Versionsanzeige.
- **v1.3.0 (18.11.2026):**
  - Neu: Öffentlicher Gast-Endpunkt `GET /public/kb/:id?token=...` im Backend `fotissimo-api` inkl. serverseitiger GPS-Filterung.
  - Neu: Vollständige „Geteilt“-Ansicht (`SharedView.jsx`) und QR-Code-/Link-Freigabe (`QrShare.jsx`) für Gäste ohne Login.
- **v1.2.0 (17.11.2026):**
  - Neu: DSGVO-Einstellungsansicht (`SettingsView.jsx`) mit festem grünem Akzent, Live-Speicheranzeige und physischer Datenbank-Bereinigung.
  - Neu: Ein- und ausklappbare Desktop-Sidebar (`Sidebar.jsx`, `TopBar.jsx`).
