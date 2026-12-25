# Third-Party Notices and Attribution

`dsh-claude-suite` is licensed under the **MIT License** (see `LICENSE`). It is an independent third-party plugin for DeepSeek Harness and is not affiliated with, endorsed by, or sponsored by DeepSeek or Anthropic.

Third-party fonts, code, and assets bundled or adapted in this project retain their original copyrights and licenses as listed below.

## 1. Fonts (SIL Open Font License 1.1)

- **EB Garamond Variable** (`@fontsource-variable/eb-garamond@5.3.0`) and **Noto Serif SC Variable** (`@fontsource-variable/noto-serif-sc@5.3.2`) are installed as version-pinned dependencies under SIL OFL 1.1 and served locally by the host.
- Full license texts and packaging notices are included in `fonts/NOTICE.md`, `fonts/eb-garamond/OFL.txt`, and `fonts/noto-serif-sc/OFL.txt`.

## 2. Unicode test data (Unicode License v3)

`test/data/GraphemeBreakTest.txt` and `test/data/GraphemeBreakProperty.txt` are
unmodified copies of the Unicode Character Database files of the same names
(Unicode 18.0.0, `https://www.unicode.org/Public/UCD/latest/ucd/auxiliary/`).
They are used under the Unicode License v3, which permits redistribution with
this notice; the licence text is at `https://www.unicode.org/license.txt`.
`tools/assets/gen-cluster-class.mjs` derives the engine's joining class from the second.

## 3. The Claude spark mark (`--claude-spark-url`)

The tail spark, the 12 px navigation dot and the Studio swatch are drawn with
**Anthropic's Claude sunburst mark**. The outline geometry is taken from
[Simple Icons](https://simpleicons.org/) `claude.svg` (release 15.x), whose SVG
files are released under **CC0 1.0**; the mark itself is a trademark of
**Anthropic PBC**.

- It is used only to point at Claude as the design this theme follows, in the
  ordinary, nominative sense.
- **The mark is not covered by this project's MIT licence.** Nothing here grants
  any right to the trademark, and downstream users must make their own judgment
  about using it.
- This project is not affiliated with, endorsed by, or sponsored by Anthropic.
- No font binary, sprite or image file from Anthropic is redistributed: only one
  SVG path string (1,811 bytes) appears, inline, in `src/css/tokens.css` and
  `src/features/tokens.js`.

`test/special/spark-mark.test.mjs` pins the outline to the published bytes so the two
copies cannot drift and a hand-drawn replacement cannot slip back in.

## 4. Host send path (`src/features/primaryIcon.js`)

Exact SVG path constant derived from `@deepseek-ai/dsh-client-ui-conversation` `0.3.0-rc.1`, `InputBar.tsx` for DOM identity checking only.

```text
MIT License

Copyright (c) 2026 DeepSeek

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 5. Thinking dot-matrix motion poses (`src/engine/cornerDots.js`, `src/features/thinking.js`)

Adapted all six parametric poses (`default`, `think`, `search`, `write`, `read`, `code`) of [SentaCraft/corner-dots](https://github.com/sentacraft/corner-dots) to the suite clock and velocity-preserving state blender.

```text
MIT License

Copyright (c) 2026 SentaCraft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 6. Reasoning effort slider (`src/features/effort.js`)

- Reasoning effort slider interaction & dot-matrix reference adapted from [eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio) (derived from `0DNANCY/agy-claude-style`).

```text
MIT License

Copyright (c) 2026 0DNANCY
Copyright (c) 2026 eosglyph

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 7. Streaming fade & stall-clamped follow (`src/engine/streamFade.js`, `src/engine/stream.js`)

Selectively adapted CSS Custom Highlight logarithmic text fade and stall-clamped frame-drop follow concepts from [Laplace-bit/dsh-smooth-stream](https://github.com/Laplace-bit/dsh-smooth-stream) (MIT License).

```text
MIT License

Copyright (c) 2026 Laplace-bit

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 8. Continuous reveal timeline (`src/engine/streamFade.js`)

Selectively adapted the timeline model — one continuous cursor across batches
(`cursor = max(now, nextAt)`) and proportional catch-up compression when the schedule
runs too far ahead — from [yangjh0127/dsh-lumina](https://github.com/yangjh0127/dsh-lumina)
(MIT License). No glyph overlay, buffered release, colour wash or glow from that project
is used; text is never hidden or delayed.

```text
MIT License

Copyright (c) 2026 dsh-lumina contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 9. Reader-state native scroll anchoring & search expansion (`src/engine/stream.js`, `src/features/stepFold.js`)

Selectively adapted reader-state native `overflow-anchor` protection, and `beforematch` search expansion safety from [rezon-aki/dsh-streamfold](https://github.com/rezon-aki/dsh-streamfold) (MIT License).

```text
MIT License

Copyright (c) 2026 rezon-aki

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 10. Trademarks

"Claude" and "Anthropic" are trademarks of Anthropic, PBC. "DeepSeek" and "DeepSeek Harness" are trademarks of DeepSeek. References in compatibility metadata or theme descriptions identify interoperability targets only and do not imply endorsement. All original geometric SVG icons (`icon.svg`, crescent, sidebar icons) in this repository are authored specifically for `dsh-claude-suite`.

## Sidebar icons · Lucide 0.468.0

[Original SVG sources](https://github.com/lucide-icons/lucide/tree/0.468.0/icons) converted to React element data.

ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.


## Morphicons 2.0.2

[Source](https://github.com/guillermolg00/morphicons). Bundled in the deferred client chunk (`src/engine/morphRuntime.js`) to drive closed-form polar shape alignment (`resampleIcon`, `buildPlan`, `interpPolar`, `iconToCubics`, `cubicsToPathD`, `serialize`) and spring physics (`Spring`) for interactive sidebar icons and the header theme toggle.

MIT License

Copyright (c) 2026 Guillermo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Motion 15.0.3

[Source](https://github.com/motiondivision/motion). Bundled in the deferred client chunk (`src/engine/morphRuntime.js`) via `motion/mini` (`animate`) and `motion` (`spring`) to drive GPU-composited physical spring micro-interactions (hover lift, tactile press recoil, release rebound, state-toggle settle pulse, and theme-toggle celestial spring) alongside Morphicons geometry morphing.

MIT License

Copyright (c) 2018 Framer B.V.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## 7. GSAP (hero title only)

`gsap` 3.15.1 and its `SplitText` 3.15.1 plugin are bundled, unmodified, into the
deferred client chunk (`lib/client.lazy.js`) and are used only for the greeting
headline, never for the session transcript. Copyright 2008–2026 GreenSock. They
are distributed under the GreenSock standard "no charge" license, not this
project's MIT license: https://gsap.com/standard-license. The package and its
license header remain in the dependency tree and the bundle. 
