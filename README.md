# Solball

**[Play it here](https://jamesdholdaway.github.io/solball/)**

Sing the right solfege note to get the ball through the hole. Like the do-re-mi ball trend, but with real songs: load sheet music, and Solball turns the melody into movable-do solfege and waits at every note until you sing it.

## Run it

There is nothing to build. From this folder:

```bash
npm start
```

Then open http://localhost:5180 and press **Start singing**. You need Python 3 for that command, but any static file server works. Browsers only allow the microphone on `localhost` or `https://`. Headphones help.

## Use your own song

Import a MusicXML file (`.musicxml`, `.mxl`, `.xml`). In MuseScore: File → Export → MusicXML. There is one to try in `samples/`.

PDFs and photos aren't read directly. Run them through a music scanner such as [Audiveris](https://github.com/Audiveris/audiveris) first, check the result, and export MusicXML.

## Built in

Five songs, and three belltones. Use **Part** to drill one section of a belltone or sing the whole thing.

## Practice options

- **Syllables: After I sing it** hides the syllables and colors until you get each note. Use this for real sight-reading.
- **Do is** moves the song to a key that fits your voice. The staff still shows the written key.
- **Any octave** lets you sing in your own range. Octave leaps in the melody still have to be sung.
- **Minor keys** can start on la or on do.
- **Hear this note** is a hint. Hinted notes don't count as first-try.

## How it works

| File | Job |
| --- | --- |
| `src/musicxml.js` | Reads scores: parts, voices, ties, key changes, lyrics |
| `src/solfege.js` | Key signature + note spelling → syllable, including fi, si, te, me... |
| `src/audio.js` | Microphone pitch detection (YIN) and reference tones |
| `src/run.js` | Game rules: the song only moves while you're in the hole |
| `src/view.js` | Draws the staff, walls and ball |
| `src/app.js` | Buttons, settings, results |
| `src/songs.js` | Built-in public-domain songs. Easy to add more |

Tests: `npm install`, then `npm test`.

## Not there yet

- Repeats and endings are played straight through once
- Rests show as empty space on the staff
- Rhythm isn't scored, only pitch
- Reading a PDF or photo directly
