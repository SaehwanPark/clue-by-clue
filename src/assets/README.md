# Audio cues

The four gameplay cues are embedded in the offline HTML and released under CC0. Original action
cue samples are retained in this directory for provenance; they are not bundled.

- `kenney-ui-switch13-low.wav` — flag mark/unmark, derived from `kenney-ui-switch13.ogg` in
  Kenney's [UI Audio](https://kenney.nl/assets/ui-audio) pack.
- `kenney-ui-click1-low.wav` — tile reveal, derived from `kenney-ui-click1.ogg` in the same pack.
  Both frequent action cues use 75% of the source sample rate to soften repeated playback.
- `kenney-ui-click1.ogg` and `kenney-ui-switch13.ogg` are the original Ogg samples from
  Kenney's UI Audio pack.
- `kenney-explosion-crunch-001.wav` — loss, the “Explosion Crunch 2” sample from Kenney's [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds), converted to WAV for browser compatibility.
- `kenney-confirmation-004.wav` — victory, from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds).

All three packs use [Creative Commons CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The included `kenney-ui-audio-LICENSE.txt` and `kenney-interface-sounds-LICENSE.txt` preserve the
license notices. Each event uses a fixed cue; the in-game sound toggle controls all of them.
Recreate either lowered action WAV with
`ffmpeg -i SOURCE.ogg -af "asetrate=33075" -c:a pcm_s16le OUTPUT.wav` (75% of the original
44,100 Hz sample rate, about five semitones lower).
