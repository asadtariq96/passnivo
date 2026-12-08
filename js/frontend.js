"use strict"

var textOut = null
var textIn = ""
var fields = {}

var run, getDayOfYear
var ctx = null

var fldDef = {
	'bookRef': { pad: 7, desc:"Booking Ref"},
	'from':    { pad: 3, desc:"From"},
	'to':      { pad: 3, desc:"To"},
	'fOp':     { pad: 3, desc:"Flight Operator"},
	'fNum':    { pad: 5, desc:"Flight Number"},
	'seqNum':  { pad: 4, desc:"Seq Number"}
}

function start() 
{	
	run = Module.cwrap('run', null, ['number', 'string', 'number', 'number'])
	ctx = theimg3.getContext('2d')

	formatSeqNum()
	formatName()
	formatField('bookRef')
	formatField('from')
	formatField('to')
	formatField('fOp')
	formatField('fNum')
	formatField('seqNum')
	formatDay()
	formatClass()
	formatSeat()

	const urlSearchParams = new URLSearchParams(window.location.search);
	const params = Object.fromEntries(urlSearchParams.entries());
	if (Object.keys(params).length > 0) {
		Object.entries(params).forEach(([k, v]) => fields[k] = v)
		// Share links use short "dep"/"arr" parameters; the form and the
		// display helpers use the fuller names.
		if (params.dep) { fields.depTime = params.dep; delete fields.dep }
		if (params.arr) { fields.arrTime = params.arr; delete fields.arr }
		document.getElementById("dateEd").value = getDateFromDays(fields.date)
		if (fields.depTime) document.getElementById('depTimeEd').value = fields.depTime
		if (fields.arrTime) document.getElementById('arrTimeEd').value = fields.arrTime
		if (params.type !== undefined && ["0", "1", "2"].indexOf(String(params.type)) >= 0) {
			document.getElementById('codeTypeSel').value = String(params.type)
			document.getElementById('symSize').value = params.type === "1" ? "6" : params.type === "2" ? "8" : "11"
		}
	}

	// Update
	format()
	update()
}

function update_bookmark(queries) {
	let query = Object.entries(queries).map(([k,v]) => `${k}=${v}`)
	document.getElementById('bookmark').href='?' + query.join('&')
}

function errclear() {
	errMsg.innerHTML = ''
	errMsg.style.display = 'none'
}
function err(msg) {
	if (errMsg.innerHTML == '') {
		errMsg.innerHTML = msg
		errMsg.style.display = 'block'
	}
}

function update(fromRaw)
{
	let queries = []
	queries['name']				= fields.name
	queries['fOp']				= fields.fOp
	queries['fNum']				= fields.fNum
	queries['from']				= fields.from
	queries['to']				= fields.to
	queries['date']				= fields.date
	queries['seat']				= fields.seat
	queries['bookRef']			= fields.bookRef
	queries['seqNum']			= fields.seqNum
	queries['cls']				= fields.cls
	queries['dep']				= fields.depTime || ''
	queries['arr']				= fields.arrTime || ''
	queries['type']				= codeTypeSel.value

	var qrBox = document.querySelector('.qrcode')
	if (qrBox) qrBox.classList.toggle('is-incomplete', Object.values(queries).includes(''))

	update_bookmark(queries)
	
	if (!fromRaw)
		textEdit.innerHTML = textIn
	else
		textIn = textEdit.value

	var ecc = parseInt(eccSelect.value)
	var ssize = parseInt(symSize.value)  // if this is 0, ecc is used
	var btype = parseInt(codeTypeSel.value)
	if (btype === 2 && window.PassnivoQR && PassnivoQR.svg) {
		textOut = PassnivoQR.svg(textIn, ssize || 8)
	} else if (btype !== 2) {
		run(btype, textIn, ecc, ssize)
	}

	theimg2.onload = function() {
		// Draw at natural size (the <img> is CSS-scaled) plus a white quiet
		// zone, so the saved PNG is crisp and still scans reliably.
		var w = theimg2.naturalWidth || theimg2.width
		var h = theimg2.naturalHeight || theimg2.height
		var pad = Math.max(10, Math.round(w * 0.06))
		theimg3.width = w + pad * 2
		theimg3.height = h + pad * 2
		ctx.fillStyle = '#ffffff'
		ctx.fillRect(0, 0, theimg3.width, theimg3.height)
		ctx.drawImage(theimg2, pad, pad, w, h)
	}

	var b = new Blob([textOut], {type: "image/svg+xml"})
	var reader = new FileReader()
	reader.onload = function(e) {
		theimg2.src = e.target.result
	}
	reader.onerror = function(e) {
		console.log(e)
	}
	reader.readAsDataURL(b) // read as data URL since we want to put it in an img src

}

function format() {
	// Don't rewrite a name box while typing: trim() would eat the space just typed.
	var nameParts = fields.name.trim().split('/')
	var firstBox = document.getElementById('firstNameEd')
	var lastBox = document.getElementById('lastNameEd')
	if (firstBox.value.trim() !== (nameParts[1] || '').toUpperCase()) firstBox.value = (nameParts[1] || '').toUpperCase()
	if (lastBox.value.trim() !== nameParts[0].toUpperCase()) lastBox.value = nameParts[0].toUpperCase()
	document.getElementById('fOpEd').value			= fields.fOp.toUpperCase()
	document.getElementById('fNumEd').value			= fields.fNum.toUpperCase()
	document.getElementById('fromEd').value			= fields.from.toUpperCase()
	document.getElementById('toEd').value			= fields.to.toUpperCase()
	document.getElementById('seatNumEd').value		= fields.seat.toUpperCase()
	document.getElementById('bookRefEd').value		= fields.bookRef.toUpperCase()
	document.getElementById('seqNumEd').value		= fields.seqNum.toUpperCase()
	if (fields.cls == 'M') fields.cls = 'Y'
	document.getElementById('classSel').value		= fields.cls.toUpperCase()

	textIn = "M1"
		+ upPadRight(fields.name,20)
		+ "E"
		+ upPadRight(fields.bookRef, fldDef['bookRef'].pad)
		+ upPadRight(fields.from, fldDef['from'].pad)
		+ upPadRight(fields.to, fldDef['to'].pad)
		+ upPadRight(fields.fOp, fldDef['fOp'].pad)
		+ upPadRight(fields.fNum, fldDef['fNum'].pad)
		+ padLeft(fields.date, 3) 
		+ fields.cls
		+ padLeft(fields.seat, 4)
		+ padLeft(fields.seqNum, 4)
		+ " " + "100" // 00 - hex length of following data
	update()
	if (typeof uiSync === 'function') uiSync()
}
function upPadRight(s, n) {
	s = s.toUpperCase()
	while(s.length < n)
		s = s + ' ';
	return s.substr(0,n)
}

function padLeft(s, n) {
	s = s.toUpperCase()
	while(s.length < n)
		s = '0' + s;
	return s.substr(0,n)
}

function fieldErr(key, msg) {
	if (typeof showFieldError === 'function') showFieldError(key, msg)
	else err(msg)
}

function formatField(name, doRun) {
	errclear('')
	var def = fldDef[name]
	var v = document.getElementById(name + "Ed").value
	if (v.length > def.pad)
		fieldErr(name, def.desc + ' is limited to ' + def.pad + ' characters')
	fields[name] = v
	if (doRun) format()
}

function formatName(doRun) {
	errclear()
	if (lastNameEd.value.length > 18) // need space for slash and last name
		fieldErr('name', 'Barcode name field is 20 characters (spaces and the / count). Last name max 18; extra is cut off.')
	var v = lastNameEd.value + "/" + firstNameEd.value
	if (v.length > 20)
		fieldErr('name', 'Barcode name field is 20 characters total (spaces and the / count). Extra is cut off, like airlines do. Shorten, e.g. drop a middle name.')
	fields.name = v
	if (doRun) format()
}

function formatTimes(doRun) {
	var dep = document.getElementById('depTimeEd')
	var arr = document.getElementById('arrTimeEd')
	fields.depTime = dep ? dep.value : ''
	fields.arrTime = arr ? arr.value : ''
	if (doRun) format()
}

function clearTimes() {
	fields.depTime = ''
	fields.arrTime = ''
	var dep = document.getElementById('depTimeEd')
	var arr = document.getElementById('arrTimeEd')
	if (dep) dep.value = ''
	if (arr) arr.value = ''
}

function formatDay(doRun) {
	var dl = dateEd.value.split('-')
	var mday = parseInt(dl[2])
	var mon = parseInt(dl[1]) - 1  // the range of the input is [1-12]
	var yr = parseInt(dl[0])
	dayOfYearEd.value = dayOfYear(yr, mon, mday)
	fields.date = dayOfYearEd.value
	if (doRun) format()
}

function dayOfYear(yr, mon, mday)
{
	var now = new Date(yr, mon, mday, 1, 0, 0)
	var start = new Date(yr, 0, 1, 0, 0);
	var diff = now - start;
	var oneDay = 1000 * 60 * 60 * 24;
	var day = Math.floor(diff / oneDay) + 1; // start at 1
	return day
}

function getDateFromDays(days) {
	var actualYear = new Date().getFullYear()
	return new Date(actualYear, 0, days).toLocaleString('sv').substring(0, 10)
}

function formatClass(doRun) {
	fields.cls = classSel.value
	if (doRun) format()
}
function formatSeat(doRun) {
	errclear()
	var n = seatNumEd.value
	if (n.length > 4)
		fieldErr('seat', 'Seat is limited to 4 characters')
	fields.seat = n
	if (doRun) format()
}
function formatSeqNum(doRun) {
	errclear()
	var n = "0" + getRandomArbitrary(300,500)
	if (n.length > 4)
		fieldErr('seqNum', 'Sequence number is limited to 4 characters')
	if (seqNumEd.value == '0000') {
		document.getElementById('seqNumEd').value = n
	} else {
		fields.seqNum = seqNumEd.value
	}
	if (doRun) format()
}

function typeUpdate() {
	if (codeTypeSel.value == "0")
		symSize.value = "11"  // size of the aztec
	else if (codeTypeSel.value == "1")
		symSize.value = "6"  // columns in the barcode
	else
		symSize.value = "8"  // module scale for plain QR
	update()
}
function getRandomArbitrary(min, max) {
	return Math.round(Math.random() * (max - min) + min);
}

// IATA BCBP mandatory section, see the README for the field layout.
function isBoardingPass(text) {
	return /^M[1-9]/.test(text) && text.length >= 58
}

function stripLeadingZeros(s) {
	return s.replace(/^0+(?=.)/, '')
}

function applyOverrideToName(name) {
	var overrideFirst = document.getElementById('overrideFirstName').value.trim().toUpperCase()
	var overrideLast  = document.getElementById('overrideLastName').value.trim().toUpperCase()
	if (!overrideFirst && !overrideLast) return null
	var parts = name.trim().split('/')
	var last  = overrideLast  || (parts[0] ? parts[0].trim() : '')
	var first = overrideFirst || (parts[1] ? parts[1].trim() : '')
	return last + '/' + first
}

function parseBarcodeText(text) {
	text = text.replace(/^\s+/, '')
	if (!isBoardingPass(text)) {
		err('Not a boarding pass barcode: "' + escapeHtml(text.substring(0, 40)) + (text.length > 40 ? '…' : '') + '"')
		return false
	}

	var seq = text.substring(52, 57).trim()
	if (seq.length > 4 && seq[0] === '0') seq = seq.substring(1)

	fields.name 	= text.substring(2, 22)
	fields.bookRef 	= text.substring(23, 30).trim()
	fields.from 	= text.substring(30, 33).trim()
	fields.to 		= text.substring(33, 36).trim()
	fields.fOp 		= text.substring(36, 39).trim()
	fields.fNum 	= text.substring(39, 44).trim()
	fields.date 	= text.substring(44, 47).trim()
	fields.cls 		= text.substring(47, 48).trim()
	fields.seat 	= stripLeadingZeros(text.substring(48, 52).trim())
	fields.seqNum 	= seq

	fields.name = applyOverrideToName(fields.name) || fields.name

	document.getElementById("dateEd").value = getDateFromDays(fields.date)
	if (typeof clearTimes === 'function') clearTimes()
	format()
	return true
}

// An imported (scanned/uploaded/pasted) pass opens the pass view with the
// wallet action, instead of silently filling the editor.
function handleImportedText(text) {
	if (!parseBarcodeText(text)) return false
	if (typeof currentPassRecord === 'function' && typeof openImportedPass === 'function') {
		var record = currentPassRecord()
		if (record) openImportedPass(record)
	}
	return true
}

function escapeHtml(s) {
	return s.replace(/[&<>"']/g, function(c) {
		return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
	})
}

function applyNameOverride() {
	var name = applyOverrideToName(fields.name)
	if (!name) {
		formatName(true)
		return
	}
	fields.name = name
	format()
}

function saveQRAsImage() {
	var canvas = document.getElementById('theimg3')
	if (!canvas.width || !canvas.height) {
		err('Fill in the pass details first — then you can save the image.')
		return
	}
	var name = (fields.name || 'qr').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
	var filename = 'boarding-pass-' + name + '.png'

	try {
		// Use Web Share API when available (iOS Safari/Chrome) — opens system
		// share sheet which includes "Save Image" → Photos
		if (navigator.share && navigator.canShare) {
			canvas.toBlob(function(blob) {
				var file = new File([blob], filename, { type: 'image/png' })
				if (navigator.canShare({ files: [file] })) {
					navigator.share({ files: [file], title: filename }).catch(function(e) {
						if (e.name !== 'AbortError') fallbackDownload(canvas, filename)
					})
				} else {
					fallbackDownload(canvas, filename)
				}
			})
			return
		}
	} catch(e) { /* fall through */ }

	fallbackDownload(canvas, filename)
}

function fallbackDownload(canvas, filename) {
	try {
		var link = document.createElement('a')
		link.download = filename
		link.href = canvas.toDataURL('image/png')
		link.click()
		if (typeof toast === 'function') toast('Saved as PNG')
	} catch(e) {
		// Canvas tainted — fall back to SVG download
		var img = document.getElementById('theimg2')
		var link = document.createElement('a')
		link.download = 'boarding-pass-qr.svg'
		link.href = img.src
		link.click()
	}
}

function openPasteModal() {
	pasteModalErrClear()
	document.getElementById('paste-modal').classList.remove('hide')
	document.getElementById('barcodeTextarea').focus()
}

function closePasteModal() {
	document.getElementById('paste-modal').classList.add('hide')
	document.getElementById('barcodeTextarea').value = ''
	pasteModalErrClear()
}

function pasteModalErr(msg) {
	var el = document.getElementById('paste-modal-err')
	el.textContent = msg
	el.classList.remove('hide')
}

function pasteModalErrClear() {
	var el = document.getElementById('paste-modal-err')
	el.textContent = ''
	el.classList.add('hide')
}

function pasteFromClipboard() {
	pasteModalErrClear()
	var ta = document.getElementById('barcodeTextarea')

	if (!navigator.clipboard || !navigator.clipboard.readText) {
		pasteModalErr('Clipboard API unavailable — use Cmd+V / Ctrl+V in the box.')
		ta.focus()
		return
	}

	navigator.clipboard.readText()
		.then(function(text) {
			if (!text || text.length === 0) {
				pasteModalErr('Clipboard is empty.')
				return
			}
			ta.value = text
		})
		.catch(function(e) {
			pasteModalErr('Clipboard access denied (' + e.name + ') — use Cmd+V / Ctrl+V in the box.')
		})
}

function applyBarcodeText() {
	errclear()
	var text = document.getElementById('barcodeTextarea').value.trim()
	if (!text) {
		err('No barcode text entered.')
		return
	}
	closePasteModal()
	handleImportedText(text)
}

function cameraElements() {
	return {
		video: document.getElementById('camera-video'),
		torch: document.getElementById('camera-torch'),
		switchCam: document.getElementById('camera-switch'),
		zoom: document.getElementById('camera-zoom'),
		zoomWrap: document.getElementById('camera-zoom-wrap')
	}
}

function openCameraScanner() {
	errclear()
	var modal = document.getElementById('camera-modal')
	modal.classList.remove('hide')

	BarcodeScanner.start(cameraElements(), function(text) {
		closeCameraScanner()
		handleImportedText(text)
	}).catch(function(e) {
		closeCameraScanner()
		err('Camera error: ' + escapeHtml(cameraErrorMessage(e)))
	})
}

function cameraErrorMessage(e) {
	if (e && e.name === 'NotAllowedError') return 'permission denied. Allow camera access for this site and try again.'
	if (e && e.name === 'NotFoundError') return 'no camera found.'
	if (e && e.name === 'NotReadableError') return 'camera is in use by another app.'
	return (e && e.message) || String(e)
}

function closeCameraScanner() {
	document.getElementById('camera-modal').classList.add('hide')
	BarcodeScanner.stop()
}

function switchCamera() {
	BarcodeScanner.switchCamera().catch(function(e) {
		err('Camera error: ' + escapeHtml(cameraErrorMessage(e)))
	})
}

function toggleTorch() {
	BarcodeScanner.toggleTorch().catch(function() {})
}

function setCameraZoom(value) {
	BarcodeScanner.setZoom(value)
}

function scanImage(blob) {
	errclear()
	return BarcodeScanner.decodeFile(blob)
		.then(function(text) {
			if (!text) {
				err('No barcode found in the image. Try a sharper or larger picture.')
				return
			}
			handleImportedText(text)
		})
		.catch(function(e) {
			err('Error scanning image.')
			console.log('Error scanning image', e)
		})
}

function loadQRCode(input) {
	if (input.files.length == 0) return
	var file = input.files[0]
	input.value = ''
	scanImage(file)
}

document.addEventListener('paste', function(e) {
	if (e.target && e.target.tagName === 'TEXTAREA') return
	var items = (e.clipboardData && e.clipboardData.items) || []
	for (var i = 0; i < items.length; i++) {
		if (items[i].type.indexOf('image/') === 0) {
			e.preventDefault()
			scanImage(items[i].getAsFile())
			return
		}
	}
})

document.addEventListener('dragover', function(e) {
	e.preventDefault()
})

document.addEventListener('drop', function(e) {
	var file = e.dataTransfer && e.dataTransfer.files[0]
	if (!file || file.type.indexOf('image/') !== 0) return
	e.preventDefault()
	scanImage(file)
})

document.addEventListener('visibilitychange', function() {
	if (document.hidden && BarcodeScanner.isRunning()) closeCameraScanner()
})
