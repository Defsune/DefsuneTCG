// The PDF reader, kept in a file of its own so it only loads when a PDF is opened. pdf.js, Apache 2.0 licence.
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.min.mjs'
;(globalThis as any).pdfjsWorker = worker; GlobalWorkerOptions.workerSrc = 'pdf.js'
export const open = (data: Uint8Array) => getDocument({ data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, useWorkerFetch: false } as any).promise
