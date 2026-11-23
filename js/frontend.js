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
		document.getElementById("dateEd").value = getDateFromDays(fields.date)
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

	if (Object.values(queries).includes('')) {
		document.querySelector('.qrcode').style.opacity = '0.3'
	} else {
		document.querySelector('.qrcode').style.opacity = '1'
	}

	update_bookmark(queries)
	
	if (!fromRaw)
		textEdit.innerHTML = textIn
	else
		textIn = textEdit.value

	var ecc = parseInt(eccSelect.value)
	var ssize = parseInt(symSize.value)  // if this is 0, ecc is used
	var btype = parseInt(codeTypeSel.value)
	run(btype, textIn, ecc, ssize)

	theimg2.onload = function() {
		theimg3.width = theimg2.width
		theimg3.height = theimg2.height
		ctx.drawImage(theimg2, 0, 0)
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
	document.getElementById('firstNameEd').value	= fields.name.trim().split('/')[1].toUpperCase()
	document.getElementById('lastNameEd').value		= fields.name.trim().split('/')[0].toUpperCase()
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

function formatField(name, doRun) {
	errclear('')
	var def = fldDef[name]
	var v = document.getElementById(name + "Ed").value
	if (v.length > def.pad)
		err('"' + def.desc + '" longer than ' + def.pad + " chars")
	fields[name] = v
	if (doRun) format()
}

function formatName(doRun) {
	errclear()
	if (lastNameEd.value.length > 18) // need space for slash and last name
		err("last name longer than 18 characters")
	var v = lastNameEd.value + "/" + firstNameEd.value
	if (v.length > 20)
		err("first+last name longer than 20 characters")
	fields.name = v
	if (doRun) format()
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
		err("Seat longer than 4 chars")
	fields.seat = n
	if (doRun) format()
}
function formatSeqNum(doRun) {
	errclear()
	var n = "0" + getRandomArbitrary(300,500)
	if (n.length > 4)
		err("Seq number longer than 4 chars")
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
	else
		symSize.value = "6"  // columns in the barcode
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
	format()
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
		err('No QR code to save yet.')
		return
	}
	try {
		var name = (fields.name || 'qr').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
		var link = document.createElement('a')
		link.download = 'boarding-pass-' + name + '.png'
		link.href = canvas.toDataURL('image/png')
		link.click()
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
	parseBarcodeText(text)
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
		parseBarcodeText(text)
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
			parseBarcodeText(text)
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
