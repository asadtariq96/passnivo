"use strict"

/*
 * Plain QR output — the third barcode format, alongside Aztec and PDF417.
 * Wraps the vendored qrcode-generator (Kazuhiko Arase, MIT) and emits an SVG
 * string in the same shape the Aztec/PDF417 renderer produces.
 */
var PassnivoQR = (function () {
	function svg(text, scale) {
		if (!window.qrcode) return ''
		var qr = window.qrcode(0, 'M')
		qr.addData(text)
		qr.make()

		var modules = qr.getModuleCount()
		var quiet = 4
		var total = modules + quiet * 2
		var unit = Math.max(2, Math.min(16, Math.round(scale || 8)))
		var dim = total * unit

		var path = ''
		for (var row = 0; row < modules; row++) {
			for (var col = 0; col < modules; col++) {
				if (!qr.isDark(row, col)) continue
				path += 'M' + ((col + quiet) * unit) + ' ' + ((row + quiet) * unit) +
					'h' + unit + 'v' + unit + 'h-' + unit + 'z'
			}
		}

		return '<svg xmlns="http://www.w3.org/2000/svg" width="' + dim + '" height="' + dim +
			'" viewBox="0 0 ' + dim + ' ' + dim + '" shape-rendering="crispEdges">' +
			'<rect width="' + dim + '" height="' + dim + '" fill="#ffffff"/>' +
			'<path fill="#000000" d="' + path + '"/></svg>'
	}

	return { svg: svg }
})()
