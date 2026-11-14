# Tile click audio

The three short click samples (`kenney-click-002.wav` through `kenney-click-004.wav`) are from
Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds) pack. The pack is released
under [Creative Commons CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); the included
`kenney-interface-sounds-LICENSE.txt` preserves the license notice. The samples are lossless WAV
conversions from the original pack as distributed by
[Calinou's packaged copy](https://github.com/Calinou/kenney-interface-sounds).

The build embeds these samples as data URLs in the single HTML artifact. They are played quietly
in a rotating sequence after successful player tile actions, with an in-app sound toggle.
