"use strict"

/*
 * UI glue for the redesigned Passnivo shell.
 *
 * The encoding engine (frontend.js) and the barcode scanners (scanner.js) are
 * untouched; this file only keeps the new controls in sync with them and adds
 * a few small conveniences (copied payload toast, drop hint, advanced sheet).
 */

var MONTH_LABELS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

var CABIN_LABELS = { Y: 'Economy', C: 'Business', F: 'First' }

function uiInit() {
	var dateInput = document.getElementById('dateEd')
	if (dateInput && !dateInput.value) {
		var now = new Date()
		dateInput.value = now.getFullYear() + '-' +
			String(now.getMonth() + 1).padStart(2, '0') + '-' +
			String(now.getDate()).padStart(2, '0')
		formatDay(true)
	}

	syncSegments()
	uiSync()
	bindDropHint()
	bindEscapeClose()
	bindSheetBackdrop()
	bindDialogCancel()
	bindHeaderScroll()
}

/* Keep the segmented controls in step with the underlying <select>s. */
function syncSegments() {
	var formatSel = document.getElementById('codeTypeSel')
	var classSel = document.getElementById('classSel')

	Array.prototype.forEach.call(document.querySelectorAll('.seg-btn[data-format]'), function (btn) {
		var active = !!formatSel && btn.dataset.format === formatSel.value
		btn.classList.toggle('is-active', active)
		btn.setAttribute('aria-pressed', active ? 'true' : 'false')
	})

	Array.prototype.forEach.call(document.querySelectorAll('.seg-btn[data-cabin]'), function (btn) {
		var active = !!classSel && btn.dataset.cabin === classSel.value
		btn.classList.toggle('is-active', active)
		btn.setAttribute('aria-pressed', active ? 'true' : 'false')
	})
}

function setCodeType(value) {
	var sel = document.getElementById('codeTypeSel')
	if (!sel) return
	if (sel.value !== value) {
		sel.value = value
		typeUpdate()
	}
	syncSegments()
}

function setTravelClass(value) {
	var sel = document.getElementById('classSel')
	if (!sel) return
	sel.value = value
	formatClass(true)
	syncSegments()
}

/* Mirror the encoded pass in the preview stub. Called from format(). */
function uiSync() {
	syncSegments()

	var f = (typeof fields !== 'undefined' && fields) || {}

	var name = String(f.name || '').replace(/\s+/g, ' ').trim()
	if (name === '/' || name === '') name = ''
	else name = name.replace('/', ' / ').toUpperCase()
	setText('sum-name', name || '—')

	setText('sum-from', code(f.from) || '—')
	setText('sum-to', code(f.to) || '—')
	setPlaceholder('sum-from', !code(f.from))
	setPlaceholder('sum-to', !code(f.to))

	var flight = [code(f.fOp), code(f.fNum)].filter(Boolean).join(' ')
	setText('sum-flight', flight || '—')
	setText('sum-seat', code(f.seat) || '—')
	setText('sum-cabin', CABIN_LABELS[String(f.cls || '').toUpperCase()] || '—')

	var dateInput = document.getElementById('dateEd')
	setText('sum-date', formatDateLabel(dateInput && dateInput.value))
	setText('sum-dep', clockText(f.depTime))
	setText('sum-arr', clockText(f.arrTime))

	var raw = document.getElementById('textEdit')
	if (raw && typeof textIn === 'string') raw.title = textIn || 'Barcode payload'

	var qrFrame = document.getElementById('qrcode')
	var previewCard = document.querySelector('.preview')
	if (qrFrame) {
		var hasAnything = String(f.name || '').replace(/\//g, '').trim() ||
			String(f.from || '').trim() || String(f.to || '').trim() ||
			String(f.fOp || '').trim() || String(f.fNum || '').trim() ||
			String(f.seat || '').trim()
		qrFrame.classList.toggle('is-empty', !hasAnything)
		if (previewCard) previewCard.classList.toggle('is-empty', !hasAnything)
	}

	if (typeof PassnivoValidate !== 'undefined') PassnivoValidate.refresh()
	if (window.PassnivoPickers && PassnivoPickers.refreshAll) PassnivoPickers.refreshAll()
}

/* Shared display helpers: flags, airline logos and clock formatting. */

function clockText(value) {
	var match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim())
	if (!match) return ''
	var hours = parseInt(match[1], 10) % 24
	return (hours < 10 ? '0' : '') + hours + ':' + match[2]
}

function flagEmoji(iso) {
	iso = String(iso || '').toUpperCase()
	if (!/^[A-Z]{2}$/.test(iso)) return ''
	return String.fromCodePoint(
		0x1F1E6 + iso.charCodeAt(0) - 65,
		0x1F1E6 + iso.charCodeAt(1) - 65
	)
}

function flagForAirport(code) {
	var isoMap = window.PASSNIVO_COUNTRY_ISO || {}
	var airports = (window.PASSNIVO_CODES && window.PASSNIVO_CODES.airports) || []
	code = String(code || '').toUpperCase()
	for (var i = 0; i < airports.length; i += 1) {
		if (airports[i][0] === code) return flagEmoji(isoMap[airports[i][3]] || '')
	}
	return ''
}

function airlineLogoUrls(code) {
	code = String(code || '').toUpperCase()
	if (!/^[A-Z0-9]{2,3}$/.test(code)) return []
	return [
		'https://www.gstatic.com/flights/airline_logos/70px/' + encodeURIComponent(code) + '.png',
		'https://pics.avs.io/64/64/' + encodeURIComponent(code) + '.png'
	]
}

function airlineLogoUrl(code) {
	var urls = airlineLogoUrls(code)
	return urls.length ? urls[0] : ''
}

function setPlaceholder(id, isEmpty) {
	var el = document.getElementById(id)
	if (el) el.classList.toggle('is-placeholder', isEmpty)
}

function setText(id, value) {
	var el = document.getElementById(id)
	if (el && el.textContent !== value) el.textContent = value
}

function code(value) {
	return String(value || '').trim().toUpperCase()
}

function formatDateLabel(iso) {
	if (!iso) return '—'
	var parts = iso.split('-')
	if (parts.length !== 3) return '—'
	var month = MONTH_LABELS[parseInt(parts[1], 10) - 1]
	if (!month) return '—'
	return parts[2] + ' ' + month
}

/* Copy the raw barcode string, with a toast for feedback. */
function copyPayload() {
	var raw = document.getElementById('textEdit')
	var text = typeof textIn === 'string' ? textIn : (raw ? raw.textContent : '')
	if (!text) { toast('Nothing to copy yet'); return }

	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(text)
			.then(function () { toast('Raw payload copied') })
			.catch(function () { toast('Copy blocked — select the text instead') })
	} else {
		toast('Clipboard unavailable in this browser')
	}
}

/* -------------------------------------------------------------------------
   Motion: shared dialog close + header shadow
   ------------------------------------------------------------------------- */

function closeDialogAnimated(dialog) {
	if (!dialog) return
	if (typeof dialog.close !== 'function') { dialog.removeAttribute('open'); return }
	if (dialog.classList.contains('is-closing')) return
	var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	if (reduce) { dialog.close(); return }
	dialog.classList.add('is-closing')
	var finished = false
	var finish = function () {
		if (finished) return
		finished = true
		dialog.classList.remove('is-closing')
		try { dialog.close() } catch (e) {}
	}
	dialog.addEventListener('animationend', function (event) {
		if (event.target !== dialog) return
		finish()
	}, { once: true })
	setTimeout(finish, 260)
}

function bindDialogCancel() {
	document.addEventListener('cancel', function (event) {
		var dialog = event.target
		if (!dialog || dialog.tagName !== 'DIALOG') return
		event.preventDefault()
		closeDialogAnimated(dialog)
	}, true)
}

function bindHeaderScroll() {
	var bar = document.querySelector('.topbar')
	if (!bar) return
	var update = function () { bar.classList.toggle('is-scrolled', window.scrollY > 6) }
	update()
	window.addEventListener('scroll', update, { passive: true })
}

/* Advanced options sheet */
function openAdvanced() {
	var sheet = document.getElementById('advanced-dialog')
	if (!sheet) return
	if (typeof sheet.showModal === 'function') sheet.showModal()
	else sheet.setAttribute('open', '')
}

function closeAdvanced() {
	var sheet = document.getElementById('advanced-dialog')
	if (!sheet) return
	closeDialogAnimated(sheet)
}

function bindSheetBackdrop() {
	var sheet = document.getElementById('advanced-dialog')
	if (!sheet) return
	sheet.addEventListener('click', function (e) {
		var rect = sheet.getBoundingClientRect()
		var inside = e.clientX >= rect.left && e.clientX <= rect.right &&
			e.clientY >= rect.top && e.clientY <= rect.bottom
		if (!inside) closeDialogAnimated(sheet)
	})
}

function bindEscapeClose() {
	document.addEventListener('keydown', function (e) {
		if (e.key !== 'Escape') return
		var paste = document.getElementById('paste-modal')
		var camera = document.getElementById('camera-modal')
		if (paste && !paste.classList.contains('hide')) closePasteModal()
		else if (camera && !camera.classList.contains('hide')) closeCameraScanner()
	})
}

/* Full-window drop target hint (the actual drop handler lives in frontend.js). */
function bindDropHint() {
	var hint = document.getElementById('drop-hint')
	if (!hint) return
	var depth = 0

	window.addEventListener('dragenter', function (e) {
		if (!e.dataTransfer) return
		depth++
		hint.classList.add('is-on')
	})
	window.addEventListener('dragleave', function () {
		depth = Math.max(0, depth - 1)
		if (!depth) hint.classList.remove('is-on')
	})
	window.addEventListener('drop', function () {
		depth = 0
		hint.classList.remove('is-on')
	})
}

/* Small transient message pill. */
var toastTimer = null
function toast(message) {
	var el = document.getElementById('passnivo-toast')
	if (!el) {
		el = document.createElement('div')
		el.id = 'passnivo-toast'
		el.className = 'toast'
		el.setAttribute('role', 'status')
		el.setAttribute('aria-live', 'polite')
		document.body.appendChild(el)
	}
	el.textContent = message
	el.classList.add('is-on')
	clearTimeout(toastTimer)
	toastTimer = setTimeout(function () { el.classList.remove('is-on') }, 2400)
}
