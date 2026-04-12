"use strict"

const html5QrCode = new Html5Qrcode("reader");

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
	errMsg.style.display = 'hidden'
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
			var ecc =  parseInt(eccSelect.value)
			var ssize = parseInt(symSize.value)  // if this is 0, ecc is used
			var btype = parseInt(codeTypeSel.value)
			run(btype, textIn, ecc, ssize)

			theimg2.onload = function() {
				theimg3.width = theimg2.width
				theimg3.height = theimg2.height
				ctx.drawImage(theimg2, 0, 0)
			}

			var b = new Blob([textOut], {type: "image/svg+xml"});
	var reader = new FileReader();
	reader.onload = function(e) { 
		theimg2.src = e.target.result 
	}
	reader.onerror = function(e) {
		console.log(e)
	}
	reader.readAsDataURL(b); // read as data URL since we want to put it in an img src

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
		err("first name longer than 18 charcters")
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
	console.log(new Date(actualYear, 0, days))
	console.log(new Date(actualYear, 0, days).toLocaleString('sv').substring(0, 10))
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

function parseBarcodeText(text) {
	fields.name 	= text.substring(2, 22)
	fields.bookRef 	= text.substring(23, 29).trim()
	fields.from 	= text.substring(30, 33).trim()
	fields.to 		= text.substring(33, 36).trim()
	fields.fOp 		= text.substring(36, 39).trim()
	fields.fNum 	= text.substring(39, 44).trim()
	fields.seat 	= text.substring(49, 52).trim()
	fields.cls 		= text.substring(47, 48).trim()
	fields.date 	= text.substring(44, 47).trim()
	fields.seqNum 	= text.substring(52, 56).trim()

	// Apply name override if either field is filled
	var overrideFirst = document.getElementById('overrideFirstName').value.trim().toUpperCase()
	var overrideLast  = document.getElementById('overrideLastName').value.trim().toUpperCase()
	if (overrideFirst || overrideLast) {
		var parts = fields.name.trim().split('/')
		var last  = overrideLast  || (parts[0] ? parts[0].trim() : '')
		var first = overrideFirst || (parts[1] ? parts[1].trim() : '')
		fields.name = last + '/' + first
	}

	document.getElementById("dateEd").value = getDateFromDays(fields.date)
	format()
}

function applyNameOverride() {
	var overrideFirst = document.getElementById('overrideFirstName').value.trim().toUpperCase()
	var overrideLast  = document.getElementById('overrideLastName').value.trim().toUpperCase()
	if (!overrideFirst && !overrideLast) {
		// Override cleared — restore from settings modal inputs
		formatName(true)
		return
	}
	var parts = fields.name.trim().split('/')
	var last  = overrideLast  || (parts[0] ? parts[0].trim() : '')
	var first = overrideFirst || (parts[1] ? parts[1].trim() : '')
	fields.name = last + '/' + first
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

function openCameraScanner() {
	errclear()
	var modal = document.getElementById('camera-modal')
	modal.classList.remove('hide')

	html5QrCode.start(
		{ facingMode: "environment" },
		{
			fps: 10,
			qrbox: { width: 280, height: 120 }
		},
		function(decodedText) {
			closeCameraScanner()
			parseBarcodeText(decodedText)
		},
		function() { /* per-frame miss, ignore */ }
	).catch(function(e) {
		modal.classList.add('hide')
		err('Camera error: ' + (e.message || e))
	})
}

function closeCameraScanner() {
	document.getElementById('camera-modal').classList.add('hide')
	if (html5QrCode.isScanning) {
		html5QrCode.stop().catch(function() {})
	}
}

function loadQRCode(doRun) {
	errclear()
	if (doRun.files.length == 0) return;

	// Scan QR Code
	html5QrCode.scanFile(doRun.files[0], false)
	.then(qr_code_val => {
		parseBarcodeText(qr_code_val)
	})
	.catch(msg => {
		err('Error scanning file. Crop only to QR-Code part.')
		console.log(`Error scanning file. Reason: ${msg}`)
	});
}