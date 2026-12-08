<p align="center">
  <img src="img/icons/icon-192.png" width="92" alt="Passnivo app icon">
</p>

<h1 align="center">Passnivo</h1>

<p align="center">
  <strong>Scan a boarding pass once. Carry it in your wallet.</strong><br>
  Point your camera at the barcode on a boarding pass, check the decoded IATA pass, and add it to Apple&nbsp;Wallet or Google&nbsp;Wallet — or keep it offline in the app.
</p>

<p align="center">
  <a href="https://asadtariq96.github.io/passnivo/"><img alt="Open the app" src="https://img.shields.io/badge/open_the_app-GitHub_Pages-d0233b?style=flat-square"></a>
  <img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-14171f?style=flat-square">
  <img alt="Installable PWA" src="https://img.shields.io/badge/PWA-offline_ready-14171f?style=flat-square">
  <img alt="No build step" src="https://img.shields.io/badge/vanilla_JS-no_build_step-f4f1ea?style=flat-square&labelColor=14171f">
</p>

<p align="center">
  <a href="https://asadtariq96.github.io/passnivo/"><img src="docs/home.jpg" alt="Passnivo home screen" width="820"></a>
</p>

Passnivo is a small, offline-first web app for the barcode on a boarding pass. It reads the IATA BCBP payload (Aztec, PDF417, QR or Data Matrix), shows you the passenger, route, flight and seat in a clean ticket layout, and issues a properly signed pass to your phone's wallet. Everything runs in the browser — no account, no server-side storage, no analytics.

A static build runs on **[GitHub Pages](https://asadtariq96.github.io/passnivo/)** — install it to your home screen and it keeps working offline. Wallet issuing needs the small signing service described below, so it is disabled on the static demo; self-host the repo to turn it on.

---

## Features

| | |
| --- | --- |
| **Scan anything** | Camera scanner, image upload, drag &amp; drop, pasted BCBP text, or the OS share sheet (Android share target / desktop file handlers). Aztec, PDF417, QR and Data Matrix via `zxing-wasm` plus the native `BarcodeDetector` where available. |
| **Wallet first** | One tap to **Apple Wallet** (signed `.pkpass`) or **Google Wallet** (save link). The action is platform-aware: iPhone → Apple Wallet, Android → Google Wallet, desktop → wallet picker. |
| **A real ticket** | Airline logo, country flags, departure and arrival times, route, passenger, flight, seat, date, booking reference, cabin and a large scannable barcode. |
| **Build or edit by hand** | Manual editor with a live barcode preview, airport/airline autocomplete from bundled IATA data, custom calendar and time pickers, and inline validation with character counters. |
| **Saved passes** | Local IndexedDB store grouped by trip. Reopen a pass, edit it, then overwrite the saved pass or save the changes as a new one. Works offline. |
| **Gate mode** | Full-screen, wake-locked barcode for the boarding queue. |
| **Print / PDF** | A wallet-style print sheet with the barcode, route, times and encoded payload — "Save as PDF" works. |
| **Share** | System share sheet with a pass image or a permalink that restores every field, including times. |
| **Inspector** | See exactly how the IATA fields map onto the payload string. |
| **PWA** | Installable, offline app shell, app shortcuts, share target and light/dark/auto themes. |

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/editor.jpg" alt="Manual editor with a completed pass and live barcode preview">
      <sub><b>Build or edit by hand</b> — live barcode preview, validation and autocomplete.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/pass.jpg" alt="Pass view with airline logo, country flags and departure/arrival times">
      <sub><b>The pass view</b> — airline logo, flags, times and the scannable code.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/wallet.jpg" alt="Add to Wallet dialog with Apple Wallet and Google Wallet">
      <sub><b>Add to Wallet</b> — passes are signed server-side, never in the browser.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/dark.jpg" alt="Passnivo in dark mode">
      <sub><b>Dark mode</b> — the whole app follows the system theme.</sub>
    </td>
  </tr>
</table>

## How it works

1. **Scan** the barcode on an existing boarding pass with the camera, upload a screenshot, drop an image, or paste the BCBP text. Passnivo decodes it and pulls out the IATA fields.
2. **Check** the result on the ticket screen: passenger, route, flight, seat, date and booking reference, with the barcode rendered large and scannable.
3. **Add to Wallet**, save it to **My passes** for offline use, print it, or share a link. The manual editor is there when you want to build or correct a pass field by field.

## Quick start

Open the **[GitHub Pages demo](https://asadtariq96.github.io/passnivo/)** — that's it. On iOS you can add it to the home screen from Safari's share menu; on Android use *Install app*. Scanning, saved passes, printing and sharing all work there; wallet issuing needs the signing service below.

### Run it locally

Everything except wallet issuing is a static site — no build step, no dependencies:

```bash
git clone https://github.com/asadtariq96/passnivo.git
cd passnivo
python3 -m http.server 8080
# open http://localhost:8080
```

### Docker (static app)

```bash
docker build -t passnivo .
docker run --rm -p 8080:80 passnivo
```

The image only serves the static PWA. Wallet issuing needs the small Python service described below.

## Wallet passes

The wallet hand-off is deliberately small: the browser sends only the barcode payload (plus optional times) to your own `/api/wallet/*` endpoint, and a server-side service signs and returns the pass. Private keys never reach the browser.

By default the service uses **[WalletWallet](https://www.walletwallet.dev/)**, a managed pass API. Their `platform` credentials sign with WalletWallet's own Apple and Google identities, so the default setup needs **no Apple Developer Program membership and no Google Wallet issuer account**. The free plan includes 1,000 passes per month; Pro adds your own certificate sets and branding options.

| Endpoint | Returns |
| --- | --- |
| `GET /api/wallet/status` | `{"apple": bool, "google": bool, "provider": "walletwallet"}` |
| `GET /api/wallet/apple?p=…&t=aztec\|pdf417\|qr&dep=HH:MM&arr=HH:MM` | `application/vnd.apple.pkpass` |
| `GET /api/wallet/google?p=…&t=…&dep=…&arr=…` | `{"url": "https://pay.google.com/gp/v/save/…"}` |

`t` is the barcode format (`aztec`, `pdf417` or `qr`); `dep`/`arr` are optional display times. The service parses the IATA payload itself, caches a pass for ten minutes per payload/format/times, and expires the wallet pass two days after the flight date.

Configure `/etc/passnivo/wallet.json` (mode `600`) and run `server/passnivo-wallet.service`:

```json
{
  "publicUrl": "https://your-domain.example/",
  "walletwallet": {
    "apiKey": "ww_live_…",
    "enabled": true,
    "logoText": "Passnivo",
    "organizationName": "Passnivo",
    "colorPreset": "dark"
  }
}
```

**Self-signed alternative.** Omit the `walletwallet` block and fill in the `apple` / `google` sections instead: a Pass Type ID certificate (Apple Developer Program) and/or a Google Wallet issuer with a service-account key. The service then signs `.pkpass` files with `openssl` and creates Google save links itself. The example config in [`server/wallet.example.json`](server/wallet.example.json) documents every field.

If wallet issuing is not configured, the app stays fully usable: the pass view shows the setup steps and keeps **Save to My passes** as the fallback.

## Saved passes & offline

Saved passes live in IndexedDB — on your device, in your browser profile. They survive reloads, open offline, and can be edited or deleted from **My passes**. The service worker caches the app shell and previously seen airline logos, so the scanner home and saved passes keep working without a network. A permalink (`?name=…&fOp=…`) restores the full pass in the editor.

## Privacy

- The barcode is decoded **in your browser**. Nothing is uploaded, and there is no account or analytics.
- Saved passes are stored locally in IndexedDB and clear with your site data.
- When you tap **Add to Wallet**, the barcode payload and display times (no name beyond the payload itself) go to the wallet endpoint **on your deployment** for signing. If you self-host, that is your server.
- Airline logos are fetched from a public logo CDN (Google Flights, with an Aviasales fallback) — the request reveals the airline code and your IP to that CDN. Flags are plain emoji and need no network.
- Do not share screenshots of a real boarding pass: the barcode is the boarding pass.

## Notes & limits

- **Times are display metadata.** The IATA BCBP barcode has no departure/arrival time fields, so times you enter are never encoded into the barcode — they appear on the ticket, wallet pass, saved list and printout only.
- Barcode formats: Aztec (most airlines), PDF417 (legacy scanners) and QR. Data Matrix is supported for *reading* only.
- Flags are emoji: iOS, Android and macOS show real flags; Windows shows the country letters.
- Airline logos are cached after first use; offline or for an airline missing from the CDN, the airline code tile is shown instead.
- Wallet passes created through the managed provider expire two days after the flight date; the free provider plan covers 1,000 passes/month.
- This is a personal tool, not an airline product. Generated passes are only useful if the underlying barcode is real and valid.

## Tech

Vanilla JavaScript, no build step and no framework. A service worker plus web manifest make it a PWA; IndexedDB keeps saved passes; `zxing-wasm` does barcode decoding; a vendored `qrcode-generator` handles plain QR; the wallet service is Python standard library + `openssl` (or one HTTPS call to the managed provider). Production runs Caddy in front of the static files, with `/api/*` proxied to the wallet service on loopback.

```text
.
├── index.html                  app shell: scan home, editor, pass view, dialogs
├── css/style.css               design system, themes and motion
├── js/
│   ├── frontend.js             BCBP encode/decode, form and scanner glue
│   ├── scanner.js              camera + image scanning (zxing-wasm)
│   ├── passdetail.js           pass view, permalink, wallet/gate actions
│   ├── passes.js               IndexedDB store, saved-pass list and editor loading
│   ├── wallet.js               wallet status, dialog and platform detection
│   ├── pwa.js                  install prompt, share target, update pill
│   ├── tools.js                print, share, gate mode, payload inspector
│   ├── ui.js                   interaction layer, dialogs, preview syncing
│   ├── onboarding.js           example pass, help, editor mode
│   ├── suggest.js / validate.js / theme.js / qr.js
│   ├── data/codes.js           bundled airport, airline and country data
│   └── vendor/                 zxing-wasm and qrcode-generator
├── server/
│   ├── wallet_server.py        wallet signing service (stdlib + openssl)
│   ├── passnivo-wallet.service systemd unit
│   └── wallet.example.json     annotated wallet configuration
├── docs/                       README screenshots
├── img/                        icons and assets
├── sw.js                       offline app shell + runtime caches
├── manifest.webmanifest        PWA metadata, shortcuts, share target
├── Dockerfile                  static nginx image
└── LICENSE                     Apache License 2.0
```

## Deploying

The site is a set of static files; serve the repository root over HTTPS. The wallet service is optional but required for **Add to Wallet**.

### GitHub Pages

The repo is a static site, so it can be published directly from `main` (root) via **Settings → Pages**. The included `.nojekyll` file keeps GitHub's Jekyll processing out of the way. The GitHub Pages build has no backend, so wallet issuing shows as unavailable there; scanner, saved passes, printing and sharing work normally.

### Self-hosting with the wallet service

A minimal Caddy setup:

```caddyfile
# your domain
qr.example.com {
    root * /var/www/passnivo
    file_server

    # Correct manifest type + always-fresh service worker
    header /manifest.webmanifest Content-Type "application/manifest+json"
    header /sw.js Cache-Control "no-cache"

    # Wallet signing service (systemd unit in server/)
    handle /api/* {
        reverse_proxy 127.0.0.1:8011
    }
}
```

```bash
sudo install -d -o "$USER" -g "$USER" -m 700 /etc/passnivo
sudo install -m 600 server/wallet.example.json /etc/passnivo/wallet.json
# edit the config, then:
sudo cp server/passnivo-wallet.service /etc/systemd/system/
sudo systemctl enable --now passnivo-wallet
```

HTTPS is required for the service worker, camera access and wallet links.

## Credits & license

Passnivo is built on the frontend of **[Shooshx/BoardingBarcode](https://github.com/shooshx/BoardingBarcode)**. Airport and airline reference data is derived from **[OpenFlights](https://openflights.org/)** (ODbL); barcode decoding uses **[zxing-cpp](https://github.com/zxing-cpp/zxing-cpp)** via **[zxing-wasm](https://github.com/Sec-ant/zxing-wasm)**; plain QR codes use the MIT-licensed **[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)**. Airline logos come from the public Google Flights and Aviasales CDNs; country flags are emoji. Wallet issuing optionally uses **[WalletWallet](https://www.walletwallet.dev/)**.

The project is licensed under the **Apache License 2.0** — see [LICENSE](LICENSE). Third-party components remain under their own licenses.

Not affiliated with any airline, airport or wallet provider. Use at your own risk.
