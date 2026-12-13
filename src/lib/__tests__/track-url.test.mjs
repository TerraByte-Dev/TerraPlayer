import test from 'node:test'
import assert from 'node:assert/strict'
import { trackUrl } from '../ipc.ts'

test('native playback escapes URL syntax and non-ASCII names in local tracks', () => {
  const track = { id: 17, path: "C:\\My Music\\100% #1\\L'été & 東京.m4a" }
  assert.equal(trackUrl(track, 'file:'), "file:///C:/My%20Music/100%25%20%231/L'%C3%A9t%C3%A9%20%26%20%E6%9D%B1%E4%BA%AC.m4a")
  assert.equal(trackUrl({ ...track, path: 'D:/Music/Track.MP3' }, 'file:'), 'file:///D:/Music/Track.MP3')
})

test('non-drive paths and the dev renderer use the indexed protocol', () => {
  const byId = 'hub://localhost/track/17'
  for (const path of ['\\\\server\\track.mp3', 'C:relative.mp3', 'music.mp3', 'C:/../file.mp3',
    'https://example.org/file.mp3', '/file.mp3', 'Z:/other.exe', 'Z:/test:extra.m4a']) {
    assert.equal(trackUrl({ id: 17, path }, 'file:'), byId)
  }
  assert.equal(trackUrl({ id: 17, path: 'C:\\music.mp3' }, 'http:'), byId)
})
