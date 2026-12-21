// Only a validated upload, with a generic filename, goes to this fixed HTTPS endpoint.
// No original filename, account details, cookies or project metadata are forwarded.
import { config } from '../config.js'
import { ensure } from '../utils/http.js'

const endpoint = 'https://api.cloudmersive.com/virus/scan/file'
const blocked = 'This file did not pass the malware scan. Choose another file.'

function unavailable(code) {
    // Never log request headers, provider response bodies or the underlying fetch exception.
    const err = new Error('File scanner unavailable.')
    err.code = code
    err.status = 503
    throw err
}

export async function scanHosted(file) {
    const extension = file.originalname.split('.').pop().toLowerCase()
    const form = new FormData()
    form.append('inputFile', new Blob([file.buffer], { type: file.mimetype }), 'upload.' + extension)
    let response
    try {
        response = await fetch(endpoint, {
            method: 'POST',
            headers: { Apikey: config.CLOUDMERSIVE_API_KEY, Accept: 'application/json' },
            body: form,
            signal: AbortSignal.timeout(20000),
            redirect: 'error',
        })
    } catch {
        unavailable('SCAN_NETWORK')
    }
    if (response.status !== 200) {
        await response.body?.cancel().catch(() => { })
        if (response.status === 413)
            ensure(false, 413, 'File too large for scanning. Choose a smaller file.')
        if ([401, 403].includes(response.status)) unavailable('SCAN_KEY')
        if ([402, 429].includes(response.status)) unavailable('SCAN_LIMIT')
        unavailable('SCAN_SERVICE')
    }
    let result
    try {
        result = await response.json()
    } catch {
        unavailable('SCAN_RESPONSE')
    }
    if (
        result?.CleanResult === false ||
        (Array.isArray(result?.FoundViruses) && result.FoundViruses.length)
    )
        ensure(false, 422, blocked)
    if (
        result?.CleanResult !== true ||
        (result.FoundViruses != null && !Array.isArray(result.FoundViruses))
    )
        unavailable('SCAN_RESPONSE')
}
