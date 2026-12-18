# Pelagic

**A pixel-art aquarium for your Stream Deck.** Pelagic turns all the keys of a Stream Deck into one window onto a tropical reef: the sky above, waves rolling across the top row, and reef fish roaming the water below. Tap a key to splash the water above it; hold one to leave.

Pelagic is available on the Elgato Marketplace.

## Pages

- [Setup guide](setup-guide.md): installing, opening the aquarium, the settings, and what to do if it runs slowly.
- [Privacy policy](privacy-policy.md): Pelagic collects no data, uses no internet and never listens to your audio.
- [Legal notices and credits](legal.md): art credits and licenses, the AI disclosure, and the warranty disclaimer.

## Support

Found a problem or have a question? [Open an issue](https://github.com/lkeeling22/pelagic/issues). Please include your Stream Deck model, your Windows version, and what you saw.

## Requirements

- Windows 10 or 11
- Stream Deck app 7.1 or later
- A 15-key Stream Deck (MK.2 or original). An XL profile is included but has never been tested on a real XL.

## About this repository

This is the source code of the plugin: the simulation (water, fish, visitors, day and night), the renderer, the settings panel and the profiles.

**The art is not included.** The fish, background and props come from licensed art packs that don't allow their files to be redistributed, so `com.reform.pelagic.sdPlugin/assets/` is left out of this repository. [CREDITS.md](CREDITS.md) lists every pack and where to get it. Without the art, the plugin builds but has nothing to draw.

To build (needs Node.js 24):

```
npm install
npm run build
```

## License

Copyright © 2026 Reform. All rights reserved. The code is published so you can see how Pelagic works. It is not licensed for reuse, redistribution or resale. See [legal.md](legal.md).

Elgato and Stream Deck are trademarks of Corsair Memory, Inc. Pelagic is an independent plugin and is not made or endorsed by Elgato or Corsair.
