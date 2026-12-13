# Visualizer

Start a track and click **Visualizer** in the library banner or the expand button in the player bar.
To use another monitor, click **Pop out to display** and choose the display.

Move the pointer to show the controls. They fade after a few seconds of playback.
**V** opens Visuals. **1–4** select scenes. **Esc** closes an open panel first, then exits.
**Queue** lets you remove upcoming tracks. The transport includes play, pause, skip, seek and volume.

| Key | Scene | Response |
|---|---|---|
| 1 | Eclipse | Bass moves the dark core. Spectral rays and twisting bands of light trace the rest of the mix. |
| 2 | Silk | A sheet of filaments folds with the music. Individual frequencies pull different parts of the sheet. |
| 3 | Ridge | A striped sun and layered ridgelines respond to low notes and sharp attacks. |
| 4 | Spectrum | Frequency bars, a radial spectrum or both. Enable Mirror to place bass in the middle. |

## Controls and persistence

- **Theme** follows the player. Glacier, Nebula and Solar change the scene colors independently.
- **Sensitivity** scales the audio response. **Glow** adjusts light intensity. **Motion** sets the speed of the pattern. At zero, the music can still move the scene.
- **Stars**, **Embers**, **Atmosphere** and **Grid** work across scenes. Rotation and spectrum layers appear where relevant.
- **Eco mode** limits drawing to 30 fps and 0.52 megapixels. Standard mode targets up to 45 fps with a 0.92 megapixel canvas in fullscreen and 0.59 megapixels in the popout. The controls stay at display resolution.
- **Reduce motion** in Appearance stops pattern travel, suppresses impact pulses, softens the audio response and caps drawing at 20 fps.
- **Reset** restores the visualizer defaults. Existing saved layer choices migrate to Spectrum. A fresh installation opens on Eclipse.

Both windows use the same `tplay-visualizer` preferences and rehydrate on storage changes.
Settings backups include the scene and controls. The current track's sound profile stays in memory.

## Match scene to music

Enable this switch to let each open visualizer choose a scene for the current track. The model takes
seven seconds of non-silent playback, starting when you enable it, enter the visualizer or change tracks.
It measures relative low and high band strength, then picks the closest of four hand-set profiles.
Bass-led selects Eclipse, mid-led selects Silk, balanced selects Ridge and bright selects Spectrum.
The choice stays fixed until the track changes. Pick any scene to return to manual control.

The estimate describes the sampled passage. An intro, a crossfade or EQ can affect the result.
A second window sampling a different passage can choose a different scene. The feature has no song
catalogue and cannot supply a missing title, artist or genre. It never opens a microphone, reads a
second copy of the song, writes tags or contacts a service.

## Implementation

The existing Web Audio analyser feeds a reusable 2,048-point FFT buffer. `viz-audio.ts` reduces it to
64 log-spaced bands from about 30 Hz to 16 kHz using the actual sample rate. Positive changes across
bands drive transient detection. Attack and decay use elapsed time.

`SceneCanvas.tsx` schedules draws only during playback or when something changes, including a paused
resize or palette change. Static thumbnails share the Canvas 2D renderer in `viz-draw.ts`.
The popout receives 64-byte band frames via the existing audio IPC channel during playback and
uses the same renderer without opening another audio context. A playback-only timer in the
main renderer samples the audio even when that window stops drawing. The app relays theme changes over
`viz:theme`.

Run `npm test` for frequency mapping, attack and decay, silence gating, scene selection,
legacy preference migration, palette helpers and backup validation.
