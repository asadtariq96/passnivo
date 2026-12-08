"use strict"

/*
 * First-run guidance and the small "what does this do" helpers:
 * the welcome band, the example pass, the import sheet and the help dialog.
 */

/* -------------------------------------------------------------------------
   Scan-first home, secondary editor
   ------------------------------------------------------------------------- */

function openEditor() {
	document.body.classList.remove('mode-scan')
	document.body.classList.add('mode-edit')
	var head = document.getElementById('editor-head')
	if (head) head.classList.remove('hide')
	window.scrollTo({ top: 0, behavior: 'smooth' })
	setTimeout(function () {
		var first = document.getElementById('firstNameEd')
		if (first && !first.value) first.focus()
	}, 250)
}

function closeEditor() {
	document.body.classList.remove('mode-edit')
	document.body.classList.add('mode-scan')
	var head = document.getElementById('editor-head')
	if (head) head.classList.add('hide')
	window.scrollTo({ top: 0, behavior: 'smooth' })
}

/* Fill in a realistic pass so the whole flow is obvious in one click. */
function loadExamplePass() {
	openEditor()
	var now = new Date()
	var dateInput = document.getElementById('dateEd')
	if (dateInput) {
		dateInput.value = now.getFullYear() + '-' +
			String(now.getMonth() + 1).padStart(2, '0') + '-' +
			String(now.getDate()).padStart(2, '0')
	}

	fields.name = 'DOE/JOHN'
	fields.bookRef = 'XYZ123'
	fields.from = 'HAM'
	fields.to = 'FRA'
	fields.fOp = 'LH'
	fields.fNum = '1234'
	fields.seat = '12A'
	fields.cls = 'Y'
	fields.depTime = '08:45'
	fields.arrTime = '22:10'
	var depInput = document.getElementById('depTimeEd')
	var arrInput = document.getElementById('arrTimeEd')
	if (depInput) depInput.value = fields.depTime
	if (arrInput) arrInput.value = fields.arrTime

	formatDay()
	format()

	toast('Example loaded — change anything you like')

	if (window.innerWidth < 1000) {
		var qr = document.getElementById('qrcode')
		if (qr) setTimeout(function () { qr.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, 220)
	}
}

/* Import sheet (compact headers) */
function openImportDialog() {
	showDialog('import-dialog')
}

function closeImportDialog() {
	hideDialog('import-dialog')
}

/* Help */
function openHelpDialog() {
	showDialog('help-dialog')
}

function closeHelpDialog() {
	hideDialog('help-dialog')
}

function triggerUpload() {
	var input = document.getElementById('qrCodeInput')
	if (input) input.click()
}

/* The permalink lives on a hidden anchor updated by the encoder. */
function copyPermalink() {
	var link = document.getElementById('bookmark')
	if (!link) {
		toast('No link yet — fill in the pass first')
		return
	}
	var url
	try {
		url = new URL(link.getAttribute('href') || '?', location.href).href
	} catch (e) {
		url = location.href
	}
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(url).then(function () {
			toast('Permalink copied')
		}).catch(function () {
			toast('Could not copy the link')
		})
		return
	}
	toast('Clipboard unavailable in this browser')
}


