# Replace these files with your real assets before going live

| File | Purpose | Recommended size |
|---|---|---|
| `logo.png` | Main lab logo used in print reports, login screen, and app sidebar | 300×300 px, transparent background, PNG |
| `logo.svg` | Vector version of the logo (preferred for crisp print) | — |
| `favicon.ico` | Browser tab icon | 32×32 px |
| `favicon-192.png` | Android/PWA icon | 192×192 px |

**How to add your logo:**
1. Put your logo file(s) in this `public/` folder.
2. Set `NEXT_PUBLIC_LOGO_URL=/logo.png` in `.env`.
3. The app reads that env var in Shell, login, and PrintReport — no code change needed.

Current placeholder: `logo-placeholder.svg`
