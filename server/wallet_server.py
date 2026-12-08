#!/usr/bin/env python3
"""Passnivo wallet pass service.

Signs Apple Wallet .pkpass bundles and Google Wallet save links for the
boarding-pass payload generated in the browser. Standard library only; the
`openssl` CLI does the PKCS#7 (Apple) and RS256 (Google) signatures.

Endpoints (served under /api/wallet/, normally behind Caddy):
    GET /api/wallet/status          -> {"apple": bool, "google": bool}
    GET /api/wallet/apple?p=&t=     -> application/vnd.apple.pkpass
    GET /api/wallet/google?p=&t=    -> {"url": "https://pay.google.com/gp/v/save/..."}

Configuration (see wallet.example.json):
    PASSNIVO_WALLET_CONFIG   path to config JSON (default /etc/passnivo/wallet.json)

Private keys never leave the server and are only used from the configured
paths; the browser only ever sends the barcode payload.
"""

import base64
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import zipfile
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

CONFIG_PATH = (os.environ.get('PASSNIVO_WALLET_CONFIG') or
               os.environ.get('PASSGEN_WALLET_CONFIG') or
               '/etc/passnivo/wallet.json')
BIND = (os.environ.get('PASSNIVO_WALLET_BIND') or
        os.environ.get('PASSGEN_WALLET_BIND') or
        '127.0.0.1:8011')
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WALLET_ASSETS = os.path.join(REPO_ROOT, 'img', 'wallet')
MAX_PAYLOAD = 1500

MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
CABINS = {'Y': 'Economy', 'C': 'Business', 'F': 'First'}

_config_cache = {'mtime': None, 'config': {}}


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

def load_config():
    try:
        mtime = os.path.getmtime(CONFIG_PATH)
    except OSError:
        return {}

    if _config_cache['mtime'] == mtime:
        return _config_cache['config']

    try:
        with open(CONFIG_PATH, 'r', encoding='utf-8') as handle:
            config = json.load(handle)
        if not isinstance(config, dict):
            config = {}
    except (OSError, ValueError) as err:
        print('wallet: cannot read config %s: %s' % (CONFIG_PATH, err), file=sys.stderr)
        config = {}

    _config_cache['mtime'] = mtime
    _config_cache['config'] = config
    return config


def file_ok(path):
    return bool(path) and os.path.isfile(path) and os.access(path, os.R_OK)


def clock_param(value):
    """Accept only a plain HH:MM clock time from the query string."""
    value = (value or '').strip()
    return value if re.match(r'^([01]\d|2[0-3]):[0-5]\d$', value) else ''


def apple_ready(config):
    apple = config.get('apple') or {}
    return bool(
        apple.get('passTypeIdentifier')
        and apple.get('teamIdentifier')
        and file_ok(apple.get('certPath'))
        and file_ok(apple.get('keyPath'))
        and file_ok(apple.get('wwdrPath'))
    )


def walletwallet_ready(config):
    ww = config.get('walletwallet') or {}
    return bool(ww.get('enabled', True) and ww.get('apiKey'))


def google_ready(config):
    google = config.get('google') or {}
    if not google.get('issuerId') or not file_ok(google.get('serviceAccountPath')):
        return False
    try:
        with open(google['serviceAccountPath'], 'r', encoding='utf-8') as handle:
            sa = json.load(handle)
    except (OSError, ValueError):
        return False
    return bool(sa.get('client_email') and sa.get('private_key'))


# ---------------------------------------------------------------------------
# IATA BCBP payload (same offsets the frontend uses)
# ---------------------------------------------------------------------------

def parse_payload(payload):
    text = payload.strip()
    if not re.match(r'^M[1-9]', text) or len(text) < 58:
        raise ValueError('Not a boarding-pass payload')
    if any(ord(ch) < 32 or ord(ch) > 126 for ch in text):
        raise ValueError('Payload must be printable ASCII')

    def chunk(start, end):
        return text[start:end].strip()

    name = text[2:22].strip().replace('/', ' / ')
    day_of_year = chunk(44, 47)
    return {
        'raw': text,
        'name': name,
        'bookref': chunk(23, 30),
        'origin': chunk(30, 33),
        'destination': chunk(33, 36),
        'airline': chunk(36, 39),
        'flight_number': chunk(39, 44),
        'day_of_year': day_of_year,
        'cabin': CABINS.get(chunk(47, 48), 'Economy'),
        'seat': chunk(48, 52).lstrip('0') or chunk(48, 52),
        'date_label': day_of_year_label(day_of_year),
    }


def day_of_year_label(value):
    try:
        day = int(value)
        if day < 1:
            return '—'
        when = date(date.today().year, 1, 1) + timedelta(days=day - 1)
        return '%d %s' % (when.day, MONTHS[when.month - 1])
    except (ValueError, OverflowError):
        return '—'


def flight_label(info):
    return ('%s %s' % (info['airline'], info['flight_number'])).strip() or '—'


# ---------------------------------------------------------------------------
# Apple Wallet
# ---------------------------------------------------------------------------

def apple_pass(config, payload, barcode_kind, departure='', arrival=''):
    apple = config.get('apple') or {}
    info = parse_payload(payload)
    if barcode_kind == 'pdf417':
        barcode_format = 'PKBarcodeFormatPDF417'
    elif barcode_kind == 'qr':
        barcode_format = 'PKBarcodeFormatQR'
    else:
        barcode_format = 'PKBarcodeFormatAztec'

    barcode = {
        'format': barcode_format,
        'message': payload,
        'messageEncoding': 'iso-8859-1',
    }

    auxiliary_fields = [{'key': 'class', 'label': 'CLASS', 'value': info['cabin']}]
    if departure:
        auxiliary_fields.append({'key': 'departure', 'label': 'DEPARTS', 'value': departure})
    if arrival:
        auxiliary_fields.append({'key': 'arrives', 'label': 'ARRIVES', 'value': arrival})

    pass_object = {
        'formatVersion': 1,
        'passTypeIdentifier': apple['passTypeIdentifier'],
        'serialNumber': str(uuid.uuid4()),
        'teamIdentifier': apple['teamIdentifier'],
        'organizationName': apple.get('organizationName', 'Passnivo'),
        'description': 'Boarding pass',
        'logoText': 'Passnivo',
        'foregroundColor': 'rgb(20,23,31)',
        'backgroundColor': 'rgb(244,241,234)',
        'labelColor': 'rgb(115,120,131)',
        'barcode': barcode,
        'barcodes': [barcode],
        'boardingPass': {
            'transitType': 'PKTransitTypeAir',
            'primaryFields': [
                {'key': 'from', 'label': 'FROM', 'value': info['origin'] or '—'},
                {'key': 'to', 'label': 'TO', 'value': info['destination'] or '—'},
            ],
            'secondaryFields': [
                {'key': 'flight', 'label': 'FLIGHT', 'value': flight_label(info)},
                {'key': 'seat', 'label': 'SEAT', 'value': info['seat'] or '—'},
                {'key': 'date', 'label': 'DATE', 'value': info['date_label']},
            ],
            'auxiliaryFields': auxiliary_fields,
            'backFields': [
                {'key': 'passenger', 'label': 'PASSENGER', 'value': info['name'] or '—'},
                {'key': 'booking', 'label': 'BOOKING REF', 'value': info['bookref'] or '—'},
            ],
        },
    }

    files = {'pass.json': json.dumps(pass_object, separators=(',', ':')).encode('utf-8')}
    for asset, archive_name in (
        ('icon.png', 'icon.png'),
        ('icon@2x.png', 'icon@2x.png'),
        ('icon@3x.png', 'icon@3x.png'),
        ('logo.png', 'logo.png'),
    ):
        path = os.path.join(WALLET_ASSETS, asset)
        if os.path.isfile(path):
            with open(path, 'rb') as handle:
                files[archive_name] = handle.read()

    manifest = {name: hashlib.sha1(data).hexdigest() for name, data in files.items()}

    with tempfile.TemporaryDirectory() as workdir:
        for name, data in files.items():
            with open(os.path.join(workdir, name), 'wb') as handle:
                handle.write(data)
        manifest_path = os.path.join(workdir, 'manifest.json')
        with open(manifest_path, 'w', encoding='utf-8') as handle:
            json.dump(manifest, handle, separators=(',', ':'))

        signature_path = os.path.join(workdir, 'signature')
        command = [
            'openssl', 'smime', '-binary', '-sign',
            '-certfile', apple['wwdrPath'],
            '-signer', apple['certPath'],
            '-inkey', apple['keyPath'],
        ]
        if apple.get('keyPassword'):
            command += ['-passin', 'pass:' + apple['keyPassword']]
        command += ['-in', manifest_path, '-out', signature_path, '-outform', 'DER']

        result = subprocess.run(command, capture_output=True, timeout=30)
        if result.returncode != 0:
            raise RuntimeError('pass signing failed: %s' % result.stderr.decode('utf-8', 'replace').strip())

        with open(signature_path, 'rb') as handle:
            files['signature'] = handle.read()
        files['manifest.json'] = open(manifest_path, 'rb').read()

        buffer = tempfile.SpooledTemporaryFile()
        with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as bundle:
            for name, data in files.items():
                bundle.writestr(name, data)
        buffer.seek(0)
        return buffer.read(), pass_object['serialNumber'] + '.pkpass'


# ---------------------------------------------------------------------------
# Google Wallet
# ---------------------------------------------------------------------------

def b64url(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=')


def text_modules(info, departure='', arrival=''):
    modules = [
        {'id': 'flight', 'header': 'FLIGHT', 'body': flight_label(info)},
        {'id': 'seat', 'header': 'SEAT', 'body': info['seat'] or '—'},
        {'id': 'date', 'header': 'DATE', 'body': info['date_label']},
        {'id': 'booking', 'header': 'BOOKING REF', 'body': info['bookref'] or '—'},
    ]
    if departure:
        modules.append({'id': 'departure', 'header': 'DEPARTS', 'body': departure})
    if arrival:
        modules.append({'id': 'arrives', 'header': 'ARRIVES', 'body': arrival})
    return modules


def google_wallet_url(config, payload, barcode_kind, departure='', arrival=''):
    google = config.get('google') or {}
    with open(google['serviceAccountPath'], 'r', encoding='utf-8') as handle:
        service_account = json.load(handle)

    public_url = (config.get('publicUrl') or '').rstrip('/')
    issuer = google['issuerId']
    suffix = google.get('classIdSuffix') or 'passgen_boarding'
    class_id = '%s.%s' % (issuer, suffix)
    object_id = '%s.%s' % (class_id, uuid.uuid4().hex[:16])

    info = parse_payload(payload)
    if barcode_kind == 'pdf417':
        barcode_type = 'PDF_417'
    elif barcode_kind == 'qr':
        barcode_type = 'QR_CODE'
    else:
        barcode_type = 'AZTEC'

    generic_object = {
        'id': object_id,
        'classId': class_id,
        'state': 'ACTIVE',
        'cardTitle': {'defaultValue': {'language': 'en', 'value': 'Boarding pass'}},
        'header': {
            'defaultValue': {
                'language': 'en',
                'value': '%s → %s' % (info['origin'] or '—', info['destination'] or '—'),
            }
        },
        'subheader': {'defaultValue': {'language': 'en', 'value': info['name'] or 'Passnivo'}},
        'barcode': {
            'type': barcode_type,
            'value': payload,
            'alternateText': '%s-%s' % (info['origin'] or '', info['destination'] or ''),
        },
        'hexBackgroundColor': '#f4f1ea',
        'textModulesData': text_modules(info, departure, arrival),
    }
    if public_url:
        generic_object['logo'] = {'sourceUri': {'uri': public_url + '/img/icons/icon-192.png'}}

    payload_body = {'genericObjects': [generic_object]}
    if google.get('includeClass', True):
        payload_body['genericClasses'] = [{'id': class_id}]

    token = {
        'iss': service_account['client_email'],
        'aud': 'google',
        'typ': 'savetowallet',
        'iat': int(__import__('time').time()),
        'payload': payload_body,
    }
    if public_url:
        token['origins'] = [public_url]

    header = {'alg': 'RS256', 'typ': 'JWT'}
    signing_input = b'.'.join([
        b64url(json.dumps(header, separators=(',', ':')).encode('utf-8')),
        b64url(json.dumps(token, separators=(',', ':')).encode('utf-8')),
    ])

    with tempfile.NamedTemporaryFile('w', suffix='.pem', delete=False) as key_file:
        key_file.write(service_account['private_key'])
        key_path = key_file.name
    try:
        os.chmod(key_path, 0o600)
        result = subprocess.run(
            ['openssl', 'dgst', '-sha256', '-sign', key_path],
            input=signing_input, capture_output=True, timeout=30,
        )
        if result.returncode != 0:
            raise RuntimeError('google wallet signing failed: %s' %
                               result.stderr.decode('utf-8', 'replace').strip())
        signature = b64url(result.stdout)
    finally:
        try:
            os.unlink(key_path)
        except OSError:
            pass

    jwt = signing_input.decode('ascii') + '.' + signature.decode('ascii')
    return 'https://pay.google.com/gp/v/save/' + jwt


# ---------------------------------------------------------------------------
# WalletWallet (managed Apple + Google Wallet issuance)
# ---------------------------------------------------------------------------

WALLETWALLET_API = 'https://api.walletwallet.dev'
WALLETWALLET_TTL = 600
_ww_cache = {}


class WalletProviderError(Exception):
    pass


def walletwallet_fields(info, departure='', arrival=''):
    route = '%s → %s' % (info['origin'] or '—', info['destination'] or '—')
    secondary = [
        {'label': 'PASSENGER', 'value': info['name'] or '—'},
        {'label': 'SEAT', 'value': info['seat'] or '—'},
        {'label': 'DATE', 'value': info['date_label']},
    ]
    if departure and arrival:
        secondary.append({'label': 'TIME', 'value': '%s → %s' % (departure, arrival)})
    elif departure:
        secondary.append({'label': 'DEPARTS', 'value': departure})
    elif arrival:
        secondary.append({'label': 'ARRIVES', 'value': arrival})
    back = []
    if departure:
        back.append({'label': 'DEPARTS', 'value': departure})
    if arrival:
        back.append({'label': 'ARRIVES', 'value': arrival})
    back.extend([
        {'label': 'BOOKING REF', 'value': info['bookref'] or '—'},
        {'label': 'CABIN', 'value': info['cabin']},
    ])
    return {
        'primaryFields': [
            {'label': 'ROUTE', 'value': route},
        ],
        'secondaryFields': secondary,
        'headerFields': [
            {'label': 'FLIGHT', 'value': flight_label(info)},
        ],
        'backFields': back,
    }


def walletwallet_expiration_days(info):
    """Two days after the flight; rolls the day-of-year into next year when the
    barcode only carries a day number and that day has already passed."""
    try:
        day = int(info['day_of_year'])
        today = date.today()
        flight = date(today.year, 1, 1) + timedelta(days=day - 1)
        if flight < today - timedelta(days=30):
            flight = date(today.year + 1, 1, 1) + timedelta(days=day - 1)
        delta = (flight + timedelta(days=2) - today).days
        return max(1, min(3650, delta))
    except (ValueError, OverflowError):
        return 3650


def walletwallet_create(config, payload, barcode_kind, departure='', arrival=''):
    """Create (or reuse from the short-lived cache) a pass via WalletWallet."""
    ww = config.get('walletwallet') or {}
    cache_key = payload + '|' + barcode_kind + '|' + departure + '|' + arrival

    now = time.time()
    for key, (created, _) in list(_ww_cache.items()):
        if now - created > WALLETWALLET_TTL:
            _ww_cache.pop(key, None)
    cached = _ww_cache.get(cache_key)
    if cached:
        return cached[1]

    info = parse_payload(payload)
    if barcode_kind == 'pdf417':
        barcode_format = 'PDF417'
    elif barcode_kind == 'qr':
        barcode_format = 'QR'
    else:
        barcode_format = 'Aztec'

    body = {
        'barcodeValue': payload,
        'barcodeFormat': barcode_format,
        'logoText': ww.get('logoText') or 'Passnivo',
        'organizationName': ww.get('organizationName') or 'Passnivo',
        'description': 'Boarding pass',
        'colorPreset': ww.get('colorPreset') or 'dark',
        'expirationDays': walletwallet_expiration_days(info),
    }
    body.update(walletwallet_fields(info, departure, arrival))

    request = urllib.request.Request(
        WALLETWALLET_API + '/api/passes',
        data=json.dumps(body).encode('utf-8'),
        method='POST',
    )
    request.add_header('Authorization', 'Bearer ' + ww['apiKey'])
    request.add_header('Content-Type', 'application/json')
    request.add_header('User-Agent', ww.get('userAgent') or 'Passnivo-Wallet/1.0')

    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            result = json.loads(response.read().decode('utf-8'))
    except urllib.error.HTTPError as err:
        detail = err.read().decode('utf-8', 'replace').strip()[:300]
        raise WalletProviderError('WalletWallet rejected the pass: HTTP %s %s' % (err.code, detail))
    except (urllib.error.URLError, ValueError) as err:
        raise WalletProviderError('WalletWallet request failed: %s' % err)

    if not isinstance(result, dict) or not result.get('serialNumber'):
        raise WalletProviderError('WalletWallet returned an unexpected response')

    _ww_cache[cache_key] = (now, result)
    print('walletwallet: created pass %s (%s)' % (result.get('serialNumber'), barcode_format),
          file=sys.stderr, flush=True)
    return result


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

class WalletHandler(BaseHTTPRequestHandler):
    server_version = 'PassnivoWallet/1.0'
    sys_version = ''

    def log_message(self, fmt, *args):
        print('%s - %s' % (self.address_string(), fmt % args), file=sys.stderr)

    def send_html(self, status, title, message):
        body = (
            '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
            '<title>%s</title><body style="font-family:system-ui,sans-serif;padding:12vh 8vw;'
            'color:#14171f;background:#f4f1ea"><h1 style="font-size:22px">%s</h1>'
            '<p style="line-height:1.6">%s</p><p><a href="/" style="color:#b02134">Back to Passnivo</a></p>'
            '</body>'
        ) % (html.escape(title), html.escape(title), html.escape(message))
        data = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_HEAD(self):
        route = urlparse(self.path).path.rstrip('/')
        if route == '/api/wallet/status':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return
        self.send_response(405)
        self.end_headers()

    def send_json(self, status, body):
        data = json.dumps(body).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        route = parsed.path.rstrip('/')
        params = parse_qs(parsed.query)

        try:
            if route == '/api/wallet/status':
                config = load_config()
                managed = walletwallet_ready(config)
                self.send_json(200, {
                    'apple': managed or apple_ready(config),
                    'google': managed or google_ready(config),
                    'provider': 'walletwallet' if managed else 'self-signed',
                })
                return

            if route in ('/api/wallet/apple', '/api/wallet/google'):
                payload = (params.get('p') or [''])[0]
                barcode_kind = (params.get('t') or ['aztec'])[0]
                departure = clock_param((params.get('dep') or [''])[0])
                arrival = clock_param((params.get('arr') or [''])[0])
                if len(payload) > MAX_PAYLOAD:
                    self.send_json(400, {'error': 'Payload too large'})
                    return
                try:
                    parse_payload(payload)
                except ValueError as err:
                    self.send_json(400, {'error': str(err)})
                    return

                config = load_config()
                managed = walletwallet_ready(config)

                if route.endswith('/apple'):
                    if not managed and not apple_ready(config):
                        self.send_json(503, {'error': 'Apple Wallet is not configured on this server'})
                        return

                    if managed:
                        try:
                            result = walletwallet_create(config, payload, barcode_kind, departure, arrival)
                        except WalletProviderError as err:
                            # This endpoint is opened as a page on iPhone, so answer
                            # with something a human can read instead of raw JSON.
                            print('wallet: %s' % err, file=sys.stderr)
                            self.send_html(502, 'Could not create the wallet pass',
                                           'The wallet provider did not accept this pass. Try again in a moment.')
                            return
                        try:
                            data = base64.b64decode(result.get('applePass') or '')
                        except (ValueError, TypeError):
                            data = b''
                        if not data:
                            self.send_html(502, 'Could not create the wallet pass',
                                           'The wallet provider returned no Apple pass.')
                            return
                        filename = 'boarding-pass-%s.pkpass' % result.get('serialNumber')
                    else:
                        data, filename = apple_pass(config, payload, barcode_kind, departure, arrival)

                    self.send_response(200)
                    self.send_header('Content-Type', 'application/vnd.apple.pkpass')
                    self.send_header('Content-Length', str(len(data)))
                    self.send_header('Cache-Control', 'no-store')
                    self.end_headers()
                    self.wfile.write(data)
                    return

                if not managed and not google_ready(config):
                    self.send_json(503, {'error': 'Google Wallet is not configured on this server'})
                    return

                if managed:
                    result = walletwallet_create(config, payload, barcode_kind)
                    url = result.get('googleSaveUrl')
                    if not url:
                        self.send_json(502, {'error': 'WalletWallet did not return a Google Wallet link'})
                        return
                else:
                    url = google_wallet_url(config, payload, barcode_kind, departure, arrival)
                self.send_json(200, {'url': url})
                return

            self.send_json(404, {'error': 'Not found'})
        except WalletProviderError as err:
            print('wallet: %s' % err, file=sys.stderr)
            self.send_json(502, {'error': str(err)})
        except subprocess.TimeoutExpired:
            self.send_json(500, {'error': 'Signing timed out'})
        except Exception as err:  # noqa: BLE001 - report as JSON, never crash the request
            print('wallet: %s' % err, file=sys.stderr)
            self.send_json(500, {'error': 'Wallet service error'})


def main():
    host, _, port = BIND.partition(':')
    server = ThreadingHTTPServer((host or '127.0.0.1', int(port or 8011)), WalletHandler)
    print('Passnivo wallet service on http://%s:%s (config: %s)' % (host, port, CONFIG_PATH),
          file=sys.stderr, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
