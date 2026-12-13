import { protocol } from 'electron'
import { createReadStream, statSync } from 'fs'
import { Readable } from 'stream'
import { getTrackPath } from './library'
import { audioOrigin, streamTrackId, contentTypeFor, parseRange, cacheControlFor } from './stream-core'

export function registerHubProtocol(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'hub',
      privileges: {
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: true,
        corsEnabled: true,
        standard: true,
      },
    },
  ])
}

// contentTypeFor / parseRange / cacheControlFor live in stream-core.ts (pure +
// unit-tested). This module wires them into protocol.handle.

function streamToWeb(stream: Readable): ReadableStream<Uint8Array> {
  // The default adapter can treat the Node byte watermark as a count of chunks,
  // eagerly buffering whole tracks. Queue at most one chunk ahead of Chromium.
  return Readable.toWeb(stream, { strategy: { highWaterMark: 1 } }) as ReadableStream<Uint8Array>
}

// Call after app is ready
export function handleHubProtocol(): void {
  protocol.handle('hub', (request) => {
    const prefix = 'hub://localhost/'
    if (!request.url.startsWith(prefix)) return new Response(null, { status: 404 })
    const route = request.url.slice(prefix.length)
    const id = streamTrackId(route)
    try {
      const filePath = id === null ? decodeURIComponent(route) : getTrackPath(id)
      if (!filePath) return new Response(null, { status: 404 })
      const contentType = contentTypeFor(filePath)
      if (id === null && !contentType.startsWith('image/')) return new Response(null, { status: 404 })

      // Chromium requires a CORS-mode media request for MediaElementAudioSource.
      // Only indexed songs receive the response header, for both full and range reads.
      const origin = id !== null ? audioOrigin(request.headers.get('origin'), process.env.ELECTRON_RENDERER_URL) : null
      const cors: Record<string, string> = origin ? { 'Access-Control-Allow-Origin': origin } : {}
      const stat = statSync(filePath)
      if (!stat.isFile()) {
        return new Response('Not found', { status: 404 })
      }

      const size = stat.size
      // Immutable caching for content-addressed cover images so a virtualized
      // scroll doesn't re-statSync/re-stream every cover; null (no header) for
      // audio so range/seek behavior is unchanged.
      const cacheControl = cacheControlFor(contentType)
      const range = parseRange(request.headers.get('range'), size)

      if (request.headers.has('range') && !range) {
        return new Response(null, {
          status: 416,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes */${size}`,
          },
        })
      }

      if (range) {
        const { start, end } = range
        const contentLength = end - start + 1
        const stream = createReadStream(filePath, { start, end })

        const headers: Record<string, string> = {
          ...cors,
          'Accept-Ranges': 'bytes',
          'Content-Type': contentType,
          'Content-Length': String(contentLength),
          'Content-Range': `bytes ${start}-${end}/${size}`,
        }
        if (cacheControl) headers['Cache-Control'] = cacheControl
        return new Response(streamToWeb(stream), { status: 206, headers })
      }

      const headers: Record<string, string> = {
        ...cors,
        'Accept-Ranges': 'bytes',
        'Content-Type': contentType,
        'Content-Length': String(size),
      }
      if (cacheControl) headers['Cache-Control'] = cacheControl
      return new Response(streamToWeb(createReadStream(filePath)), { status: 200, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
