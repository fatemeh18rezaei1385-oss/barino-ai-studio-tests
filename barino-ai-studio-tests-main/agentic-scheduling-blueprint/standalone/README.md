# Barino — standalone authentication demo

This folder is a **dependency-free UI demo** of the Barino identity journeys: login, three-role
registration (wholesale owner / driver / shopkeeper), mobile OTP confirmation, and a small
role-aware landing page. It exists so the design and behaviour can be reviewed without npm, a
bundler, a CDN, a backend or an internet connection.

> **This is not production authentication.** Accounts are stored in browser `localStorage`, demo
> passwords are stored in clear text for the demo, the OTP is always `123456`, and no request leaves
> the browser. Never use this code to protect real accounts, real mobile numbers or personal data.
> The production implementation is specified in `docs/features/F-002-identity/` and requires the
> FastAPI backend.

## Run it

### Option 1 — tiny local server (recommended)

Node is already available in this environment, and the server uses only built-ins:

```bash
cd standalone
node serve.js
# http://127.0.0.1:4173/login.html
```

Pass a port as the first argument if 4173 is busy: `node serve.js 8080`. A static server guarantees
that `register.html`, `login.html` and `dashboard.html` share one storage origin.

### Option 2 — open the file directly

Open `login.html` in a modern browser. `index.html` redirects there. This is fine for a visual
review, but storage for `file://` origins is not standardised, so the registration → OTP →
dashboard flow may not share state. Use Option 1 when in doubt.

## Demo accounts

| Role | Persian | Mobile | Password |
|---|---|---|---|
| Wholesale owner | صاحب عمده‌فروشی | `09121234567` | `Barino@1404` |
| Driver | راننده | `09351234567` | `Barino@1404` |
| Shopkeeper | مغازه‌دار | `09127654321` | `Barino@1404` |

The login page shows all three as one-click "پر کردن" chips. Demo accounts are merged into the
account store on first load, so existing browser-local data is preserved.

Registration creates a `PENDING_VERIFICATION` account, then asks for the fixed OTP `123456`
(60-second resend window, five attempts). Verifying activates the account and opens a session.

To reset the demo completely, run this in the browser console:

```js
localStorage.removeItem('barino.demo.accounts.v1')
localStorage.removeItem('barino.demo.session.v1')
sessionStorage.removeItem('barino.demo.session.v1')
```

## File map

| File | Purpose |
|---|---|
| `index.html` | Redirects to `login.html`. |
| `login.html` | Split "ledger paper" login: mobile + password, remember-me, demo quick-fill, session banner. |
| `register.html` | Role choice, business/driver details, password strength, terms, OTP step, resend and edit-mobile. |
| `dashboard.html` | Session-guarded landing page with role-specific cards. |
| `assets/auth.css` | Self-contained RTL design system for the auth pages (guilloche background, waybill card, forms, OTP). |
| `assets/auth.js` | Login/registration runtime: validation, demo accounts, OTP, session, lockout. Plain IIFE, no modules. |
| `assets/styles.css` | Dashboard styles, shared brand tokens and the redirect page. |
| `assets/app.js` | Dashboard runtime (session guard, logout, role copy). Also contains the previous two-role form logic, which stays dormant because those forms no longer exist. |
| `assets/app.ts` | Typed reference source mirroring the old runtime; not loaded by any page. |
| `assets/fonts/` | Bundled Vazirmatn variable font (woff2) and its OFL license. No runtime CDN. |
| `serve.js` | Optional Node static server, including `font/woff2` MIME handling. |
| `README.md` | This document. |

`login.html` and `register.html` load `assets/auth.css` and `assets/auth.js` only.
`dashboard.html` keeps the existing design system and `assets/app.js`. All scripts are classic
`defer` scripts, not ES modules, so the pages also work from `file://`.

## What the demo covers

### Login

- Mobile number (Persian/Arabic digits accepted and normalised) and password.
- Password show/hide, remember-me (session vs. persistent browser storage), and a demo-only
  "forgot password" notice.
- Field-level validation with accessible error text and focus on the first invalid field.
- Demo account chips that fill the form instead of submitting it.
- Five failed attempts lock the account for 15 minutes in the demo store.
- Accounts awaiting verification are routed to the OTP deep link
  (`register.html?verify=09...`).
- Successful login stores a session shaped for `dashboard.html` and redirects there.

### Registration + OTP

- Three roles (`WHOLESALE_OWNER`, `DRIVER`, `SHOPKEEPER`); the name label and placeholder change
  with the role (business name, full name, shop name).
- Full name/business name, mobile, password, confirmation and terms validation.
- Password-strength meter with `weak` / `medium` / `strong` states.
- Duplicate mobile is rejected with a link to the login page; entered values stay in the form.
- Six OTP boxes: auto-advance, backspace to the previous box, arrow keys and paste (Persian digits
  accepted). Five wrong codes block the submit until a resend.
- Resend countdown (60 seconds) and edit-mobile back-navigation.
- Verification activates the account, opens a session and redirects to the dashboard.

### Dashboard

- Redirects unauthenticated visitors to `login.html`.
- Shows the first name, full name, mobile, avatar initial and a role pill.
- Wholesale owner, driver and shopkeeper each see their own two cards; reporting and security
  cards are shared.
- Logout clears both storage locations and returns to login.

### Accessibility and layout

- `lang="fa"`, `dir="rtl"`, one `h1` per visible step, labelled inputs, `role="alert"` notices.
- Visible focus, keyboard-operable toggles, OTP boxes and switches.
- Decorative waybill, stamp and metrics are hidden from assistive technology.
- `prefers-reduced-motion` disables the signature and stamp animations.
- Desktop split layout; single-column layout with a compact brand header below 980 px; 360 px
  support.
- Vazirmatn is bundled locally; the pages make no runtime font request and work offline.

## What is deliberately missing

- Backend, database, migrations, real sessions, CSRF protection and password hashing.
- Real SMS/OTP delivery, rate limiting and password reset.
- Email verification and KYC document upload.
- Delivery lists, signature capture, cheque workflows and their reports.
- Automated unit/component/E2E tests and an axe audit. Verification is manual; see
  `docs/features/F-002-identity/SPEC.md` §12.
- Any claim of legal e-signature compliance.

Passwords and OTP state live in plain text in browser storage, which is acceptable only because
every value is fabricated. Do not enter real credentials or personal data.

## TypeScript note

`assets/app.ts` is the typed reference for the older two-role runtime; `assets/app.js` is the
hand-maintained runnable port loaded by the dashboard. The new auth runtime
(`assets/auth.js`) is plain JavaScript by design so the pages stay build-free. `login.html` and
`register.html` are checked with `node --check assets/auth.js`; the browser walkthrough is manual.
