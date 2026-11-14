# Audio cues

The four gameplay cues are embedded in the offline HTML and released under CC0. Original source
WAVs are retained in this directory for provenance and reproducibility; they are not bundled.

- `kenney-toggle-001-low.wav` — flag mark/unmark, derived from `kenney-toggle-001.wav` with its
  sample rate lowered to 75% to make the cue less fatiguing over repeated play.
- `kenney-open-001-low.wav` — tile reveal, derived from `kenney-open-001.wav` with its sample rate
  lowered to 75% for the same reason.
- `kenney-toggle-001.wav` and `kenney-open-001.wav` are the original samples from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds).
- `kenney-explosion-crunch-001.wav` — loss, the “Explosion Crunch 2” sample from Kenney's [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds), converted to WAV for browser compatibility.
- `kenney-confirmation-004.wav` — victory, from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds).

Both packs use [Creative Commons CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The
included `kenney-interface-sounds-LICENSE.txt` preserves the Interface Sounds license notice.
Each event uses a fixed cue; the in-game sound toggle controls all of them. Recreate either
lower-pitched WAV with `ffmpeg -i SOURCE.wav -af "asetrate=33075" -c:a pcm_s16le OUTPUT.wav`
(75% of the original 44,100 Hz sample rate, about five semitones lower).
