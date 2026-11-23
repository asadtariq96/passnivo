"use strict"

importScripts('vendor/zxing-reader.js')

const wasmUrl = new URL('vendor/zxing_reader.wasm', self.location.href).href

ZXingWASM.prepareZXingModule({
	overrides: {
		locateFile: (path, prefix) => path.endsWith('.wasm') ? wasmUrl : prefix + path
	},
	fireImmediately: true
})

const FORMATS = ['Aztec', 'PDF417', 'QRCode', 'DataMatrix']

const CAMERA_OPTIONS = {
	formats: FORMATS,
	tryHarder: true,
	tryRotate: true,
	tryInvert: false,
	tryDownscale: true,
	maxNumberOfSymbols: 1
}

const FILE_OPTIONS = {
	formats: FORMATS,
	tryHarder: true,
	tryRotate: true,
	tryInvert: true,
	tryDownscale: true,
	tryDenoise: true,
	maxNumberOfSymbols: 1
}

self.onmessage = async (e) => {
	const { id, input, source } = e.data
	try {
		const results = await ZXingWASM.readBarcodes(input, source === 'file' ? FILE_OPTIONS : CAMERA_OPTIONS)
		const hit = results.find(r => r.isValid && r.text)
		self.postMessage({ id, text: hit ? hit.text : null, format: hit ? hit.format : null })
	} catch (err) {
		self.postMessage({ id, error: String(err && err.message || err) })
	}
}
