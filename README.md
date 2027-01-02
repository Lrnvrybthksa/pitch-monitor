# pitch-monitor

## Install it / use it offline
Open the site once, then add it to your home screen: on iPhone/iPad tap Share → **Add to Home Screen**; on Android tap the
⋮ menu → **Install app** (or **Add to Home screen**); on a computer use the install icon in Chrome/Edge's address bar.
It then opens full-screen like an app and works with no internet. It opens straight from the saved copy and looks for a
new version behind the scenes; when there is one it offers **Refresh now**. Instrument sounds are saved the first time
you use them. Things that need the internet still do: YouTube, and the first download of the AI vocal splitter.
The offline part is `sw.js`; add `?nosw` to the address to run without it.
## Song cards

Compare keeps a card per song (`SGC`, `sgc…`, saved as `pm.cards` and in backups): the original, a backing track, and every cover with its
score. The score is the app's song score on fixed settings (`sgcScore`), so the options on the page don't change it. A pair that doesn't
sound like the same song isn't added unless you say so. The files themselves live with the recent ones (IndexedDB `pitchy-files`, in
backups only when ticked): the original, the backing, the best cover and the last three are always kept. A card can open a cover in Vocal studio, lined up
with the backing and matched to the original.

**Cover vs. cover** (on a card with two scored covers): both are lined up through the original and played equally loud. Switch between them, the
original, or one in each ear while it plays; see both pitch lines over the original's; and tap a part to repeat it. Bars show which cover was closer
to the original every five seconds. Cards can be searched and sorted once there are three. **Space on this device** lists what can go (older covers,
unused files, ready-made studio sound, saved comparisons); scores, originals, backings, the best cover, the last three, and files another singer's
cards use are never offered.

**The way to the next score** (`lvPath`): the score is the weighted average of its four parts (75%) plus the weakest part (25%). The app raises
whichever part gains the most for the least work until the next 5-point step is reached, and reads each part back into cents, seconds or a share of
notes. "Every step from here to 95" shows the whole way, and what 80, 85, 90 and 95 sound like.

**Learning from other singers**: someone else's version can go on a song card (`by` on the cover). It's scored by the same ruler, but never counts in
your best, history, patterns or weak notes. Next to one of yours, it shows vibrato, soft to loud, longest stretch, slides and melody changes, and up to
three things to try. Nobody is scored without a recording.

**After a song** the coach names the kind of note (or the single note) that went wrong most, with one exercise and a button back to that part of the
song. Single weak notes of your newest cover of each song also reach the coach (`nt` on the cover). Tests: `tests/learn.test.js`.

## Song map and coach
In Sing › Song, after a song is charted: **Song map and coach** shows the song as a strip of parts. Tap a part to jump
there, drag the handles between parts to move them, add a marker where the song is now, rename parts. The map is saved
per song on this device. Sing along with Start listening on, then tap **Coach me**: each part gets a score, the hardest
ones get a ⚑, and each comes with what went wrong (high notes, big jumps, fast runs, long notes, note starts, flat or
sharp, missed lines), tips, and one-tap practice (loop slowed down, call and response, drills built from that part's
notes). Everything runs on the device; nothing is sent anywhere.

**Your progress on this song** (under the map) scores every full-speed pass through each part when you pause or finish, and
keeps the last 40 for each song. **Daily practice** (Coach tab) builds about 10 minutes from your weak spots: a warm-up, an
exercise, the hardest parts of your own songs (slow, then full speed) and a cool-down, all from one button.

## The coach
The coach looks at notes, moves between notes, song scores (pitch, timing, steadiness) and vibrato. The daily plan can include a **song
spot** with a loop button. **Is it working?** compares a weak spot before and after you practice its exercise (`pm.coach`, `tk`). Weekly
recaps are written each week and can be read aloud. In exercises that wait for your first note, it says so if it hears nothing for 8 seconds.

**Coach's voice**: pick an accent, then a voice. "On this device" uses the device's own voices
(Spanish, Portuguese, Greek, Czech, Polish, Swedish and Russian only come from there; dimmed when the device has none). "Extra voices" are optional downloads
(63-77 MB each, kept in the `pm-models` cache, removable) that run on the device in a worker with onnxruntime-web and phonemizer.
Sentences already made are kept (`pm-voice`, up to 300). If one isn't ready in about 2.5 seconds, the device's own voice says it.
While you sing, the voice gets ready (`vprTick`: the engine is loaded, and three short openers like "Okay." are made) and, near the end of a
round, so does its likely first sentence (`vprGuess`). If the sentence still isn't ready, an opener fills the gap. None of this runs in Lite
mode or when the chart has been softened to keep up.

**Between rounds** (Exercises, next to Repeat): 1 second, 2 seconds, or wait for you. The coach always finishes talking first.

**On the page you're on.** The coach's round button has *Check this page*. In Compare (also the *Coach me on this* button) it goes through
the cover line by line: `pgRun` uses the same listening as Match the original, `pgWhy` turns each line into what happened and what to do,
the lines are marked on the map, and each can be looped as the original, the recording, or the recording corrected. While a line
plays, `pgVoices` moves an arrow for each voice: big and named for the one that's heard, small for the others. *Play both* and Pinpoint show the original's arrow in white next to mine (`cpDuo`). *Guide me* plays them in
turn, then listens to you sing the line (`pgTry`, `pgRate`; nothing is recorded). Other pages: `pgLook`.

## Words, and voice commands
**Coach › Skills › Vowels** checks the vowel itself, not the pitch. Sing five vowels once so it knows the size of your voice, then type a
word or a line: it says which vowel to hold (Spanish by its spelling rules, English from a list of common song words; it asks about words
it doesn't know), listens, and says what to change. **Live vowel and tone view** shows your vowel on a map of the mouth, and whether you
sound brighter or darker than your own normal for that vowel. It reads the strength of the overtones (`vowelRead`), so it stops at about
E4: above that there are too few overtones to tell vowels apart. Consonants are checked separately (below).

**Words I struggle with** (same page) is the coach's memory for words. Add a word yourself, tap it in the lyrics you pasted for the song, or
let it add one after two tries in a row that slip. A session takes the weakest first: two clear tries move on, two misses switch to only the
vowel for a moment. A word counts as learned after three clear tries in a row and clear tries on two different days; then it comes back after
3, 7 and 21 days (`wtLog`, `wtDue`; kept in `CO.wd.words`). The words also show in today's plan, get two minutes in guided practice, and
are mentioned in *Is it working?*, the weekly letter and the Claude check-in.

**Consonants** (same page, *Check my consonants too*): after a long "sss" and "shh" (saved in `CO.wd.c`), a try is also checked for S, SH and CH
at either end of the word and for T, K and P at the end: not heard, held too long, or S and SH swapped (`wordEnds`, `consJudge` in `pm-words.js`).
In English, L, R, TH, M and N are checked by two small nets (`softFeat`, `softRun`, `softJudge`): start and end of the word, trained on synthetic
voices and on real people saying single words (Google Speech Commands, CC BY 4.0). They speak up only past limits set so that about 2 in 100 good
ones would be called missing on voices they never heard, so they miss real slips too, more at the end of a word. Speech, not singing, was the training material.
It says nothing about sounds it can't judge (R and TH at the end, voiced endings, T/K/P at the start) or in a noisy room; *Hear how I sang it* plays the
last try back. That recording is only in memory and is replaced by the next try.

**After a song** the debrief is saved at once, then the coach thinks for a few seconds before it speaks (`coThink`). Stopping partway counts too; a
jump or a speed change doesn't. *Coach › Overview › Daily log* keeps the last 150 songs by day, apart from the 40 other debriefs (`coKeep`).

**Piano keyboard** (C1 to C8): a key sounds when it's touched and lasts while it's held; several fingers and gliding work. The strip above moves it.
*Keyboard size and options* has width, height, volume and key names. 📌 (or *Play notes while I compare*) keeps it on screen in Compare and Song; in
Compare the keys show where the original (*Orig*) and the cover (*Me*) are. The notes above C6 are real recordings from the same piano
(`samples/pianohi.json`, Salamander Grand Piano V3, CC BY 3.0), loaded after the first key.

**Coach notes in Compare**: the coach plays the original's melody (or the cover's) along with both recordings, at any speed and in loops (`cnStart`),
with its own volume, sound and octave. The switch and the volume are also on the pinned keyboard. The Song tab has the same under *Hear the melody*.

**Compare's layout**: the song map, chart and Play stay on top (`#cp-top`), with four tabs under them: Listen, Fix, Results and Setup (`cpTab`). With both files in, the file part folds and the
live tuner hides until *Start listening* (`cpChrome`). Results has the short version, each note of the song, where in the note the pitch drifts, and take by take (`caRun`, `caUI`),
each with *What does this mean?*. Pinpoint also gives a likely reason and one thing to try (`ppWhy`).

**Style match** (Results): vibrato, slides into notes and how long line endings are held, on notes both voices sing (`smFind`, `smSlide`, `smHold`). **Breath map** (Results): pauses of 0.2 s or more in both voices on the original's time
(`bmFind`); a breath and a rest can't be told apart, so it says pause. Both play their differences through Pinpoint (`say`, `why`, `lbl` on the item).

**Fix it now** (in Pinpoint): plays the original's moment and the note on piano, then listens. Half a second held within 35¢, in any octave, counts, and it moves on (`FX`, `fxTick`); three tries give a tip and wait.
The result goes in the daily log. **Your patterns** (Results): each scored cover keeps a tally of which kinds of notes went wrong (`x.pt` on its song card); `patFind` adds up the newest cover of each song and
the coach's plan uses the worst one.

**Coach › By heart** (`bh*`, `CO.bh`): words of a song go away over up to 7 rounds, then the singer, then the music. Also without music (say the next line, or pick it). Progress is kept per line as a number made from its text, never the words. It hears whether you kept singing, not which words.

**Why? and Show me**: after a round or a song, the debrief card (or the voice commands "tell me why" and "show me") explains the main reason with your own
numbers (`cbWhyText`) and plays the note it's about (`cbShow`). The next round waits. Voice commands recorded earlier keep working; the two new ones can be added alone.

**Rest** (`rw*`, switch in *Skills › Ease up*): suggests a break when two signs come together: scores well under your own usual, shakier held notes, or
several Ease up nudges in 15 minutes; one big drop, or one sign after 15 minutes of singing, also counts. It's a guess from sound, not a health check.

**Skills**: *Ease up* (`ez*`) nudges you while you sing when high notes get much louder than your easy notes and pressed or rough; *High notes* (`hl*`) sorts top notes by clean holds on 3 different days; *My switch* (`sp*`) is a 4-step plan around the spot the check-up found, with a two-slide re-check; *Mic control* (`mc*`) compares soft and strong at the mic, still and moving; *My own fills* (`fi*`) leaves two bars free and checks them against the chords (kept clips: database `pitchy-fills`, this device only).

**More skills**: *Tell the story* (`st*`, `CO.st`) keeps who you sing to and a feeling per part, reminds you while you sing, and compares loudness, air and edge between parts (your words stay out of the report); *Sing and play* (`gp*`) listens to the guitar for the right chord on time, alone and while singing; *Play with timing* (`tm*`) measures how far each note is from the beat next to your own normal; *Cold start* (`cs*`) compares your first line with the song's key; *Keep going* (`kg*`) causes trouble mid-song and times how fast you're back; *Quiet practice* (`qp*`) is a low-volume session with a level you set.

**Sheet music** (Sing › Song, `smu*`): a MusicXML (.musicxml, .xml, .mxl) or MIDI file becomes a voice line on the chart, with its words timed and the other parts (or chord symbols, or a click) as the backing track, one bar of count-in, repeats and endings played out. A PDF opens above the song to read, scrolls roughly with it, and stays with that song (database `pitchy-sheets`, this device only). PDFs are only shown, not turned into notes. PDF reader: pdf.js 3.11 in `lib/` (Apache 2.0), loaded the first time a PDF is opened.

**Session strain** (`ssn*`, `CO.ss`): 1 to 10 for a whole sitting (a 30 minute break starts a new one), in the debrief card after 2 minutes of singing and in full on Coach › Overview. Up to 4.5 points for how long, high and loud, 1.5 for a big share of high notes, 3.5 for signs of strain from Ease up. You can add your own 1 to 10; after 3 rated sessions the app's number shifts toward yours by up to 2. A guess from sound, not medical.

**Voice painting** (`vpn*`): a button on Sing › Free and in Menu › VR headset. Singing leaves ribbons of paint in a 3D world: pitch is the shade and height, loudness the width, airy is soft, bright glows, vibrato ripples, a held note blooms. Aim with your head, a controller (or finger and mouse on a screen), or let it move by itself. 12 palettes, 5 worlds whose sky drifts with the last half minute of singing. No AI is used.

Everything you make is a list of small steps (`VPN.ops`, `vpnLive` → `vpnDo`), so a recording can be drawn again in time with its sound. Brushes: paint, water, spray, neon, smoke, fire, or your tone picks. Consonant bursts splash. Mirrors (two sides, circle, kaleidoscope) reuse the same geometry. Make: paint, grow (low trees, middle flowers, high birds), clay, or color in a drawing. Song paints: each part of the open song gets its own palette (the feeling from Tell the story when there is one) and its own side, with a picture at the end. Sing over a recording: notes that fit its pitch mix colors and glow. Recordings (newest 8), videos (newest 5) and pictures (newest 16) stay on the device in the database `pitchy-paint` (version 2: stores `p`, `t`, `v`). Videos are made by playing the recording through `canvas.captureStream`, as MP4 where the browser can, otherwise WebM. In a recording the song is held back by the saved sound delay so it lines up with the voice.

**Pinpoint** (Compare, and on each of the coach's lines): lists the notes in a spot that were left out, wrong, or over 25¢ off (`ppFind`), and plays only
that moment back to back, the original's then mine, with a close-up of both pitch lines. Slow, a wider cut, the note on piano, and going through all of them are options.

**Coach › Coach's voice › Voice commands**: record six short phrases three times each (the last two, "tell me why" and "show me", are optional), then say them between takes on the Exercise or Song
page (again, next, slower, faster, why, show me). It compares the sound with your recordings on the device (`cmdMatch`), with no speech service, and it
doesn't listen while music, an exercise or the coach's voice is going. The sums are in `pm-words.js`, loaded only when needed; when it
changes, raise the `?v=` number in `index.html` and `sw.js`.

## Just my voice (one recording, no original)

Compare › **Just my voice**, **Check a recording of mine** on the main screen, or **Coach me on this take** after singing (`sloRead`, `sloTips`, `sloUI`). Every note is judged by where it settles (the start, the end and vibrato are left out): within 25¢ is in tune, a bit more for very short notes. Notes are held against the piano, or against the singer's own tuning when everything sits 15¢ or more off together or slides steadily (`sloTune`); a button switches. When the song clearly uses one key's seven notes, a note between two keys is taken for the one that fits. Without an original it can't know a clean wrong note. The lines can be heard as sung, heard moved onto the notes (`sloFixed`), or sung back (`sloSing`).

**Why the live chart's % is lower.** It counts every moment, slides included, within ±15¢ of a piano key by default (Settings, On pitch when within). Made-up good singers (notes within about 15¢) get 30 to 67% there, with 93% of their notes in tune. The results show where those seconds go. Results are kept in `CO.slo`, one per recording, the last 60.

## Then and now, runs, and a show

- **Then and now** (Coach › My voice): after a song take is scored, the voice alone is kept on this device (first, best and newest take of the 12 latest songs, database `pitchy-takes`, not in backups). Pick a part and hear the same seconds of the song from both takes, equally loud, with what got better. `twnMap` / `twnSpan` tie take time to song time.
- **Riff and run trainer** (Exercises): plays a run slowed down, records your answer, and checks every note (`rnrPitch` reads pitch every 8 ms, `rnrCheck` lines it up with the notes). 80% right speeds it up by 10; two misses in a row slow it down. Runs come from a ready-made list or from the loaded song.
- **Sing view** (Sing › Song, **🎤 Sing it**, or **Sing view** on the chart): only the chart, words, score and one button that turns on the mic and starts the song. `sgvOpen` really takes the rest off the page (`body.sgv`), which is also why the chart runs smoother there. Done brings back the page and the scored take. **👁 View** there (`sgvLook`) changes how it looks while the song plays: Full chart, Simple, Big words (karaoke) or Big note (`sgvNote`: the note to sing, yours, and how far apart), plus how many notes and seconds are shown, where the now line stands, the song map and the posture reminders. Every look but the full one leaves the decorations off the chart (`sgvCalm`), so it's lighter to draw. `tests/singlook.test.js`. Seeking goes through `songJump`: while a slider is dragged the song waits and restarts once.
- **Show rehearsal** (Sing › Song): your songs back to back. The report compares each song with your usual score for it, and only says your voice got tired when it knows those usual scores. `shwOrder` suggests an order.

## Vocal studio

Sing › **Vocal studio** (also reached from a take's **Effects, pitch touch-up and harmonies** button). Add any audio file, the song
that's open, the last take, or record right there; up to 8 tracks. Each track has an effect preset (`VF_FX`: natural, warm, bright pop,
hall, dreamy, doubled, telephone...), an amount, volume and left/right; voices also get a **pitch touch-up** (`ptCore`: light to
robot, in the key it hears or one you pick) and clean-up. **Record a harmony** stacks voices over the mix, placed by the audio clock;
**Save MP3** mixes it all, or only the voices. Originals are kept as they were, on the device (IndexedDB `pitchy-vocal`).

**Automatic harmony** makes a third, fifth, octave (or a whole choir) from one voice, moved along the scale of the key; these tracks
hold no sound of their own (`src` points to the lead), so they follow it when it changes. **Fix one line** finds the sung lines, lets
you sing one again and blends it in (the first version stays under `o:`). **Trim and fade** only changes what plays and is saved.

**More effects.** *Effects on parts* (`T.parts`) puts an effect on some lines, a last word, or an intro: `vfChain` adds one strip per
effect used and opens and closes their inputs, so echoes ring out; a swell or stutter is a short sound that ends where the line starts.
*Your own effects* are kept under `pm.fx` (in backups), and a mix keeps a copy of the ones it uses. *Echo in time* moves each echo to a
length that fits the tempo (`vfBeat`). *Movement* (shimmer, swirl, drift) is off by itself on tablets, in what plays and what is saved
(`vfTab`; one switch turns it on for that device). *Voice size* is done in `ptCore` (`form`). *Robot choir* is a vocoder (`vocCore`) on
the chords of a music track (`chdCore`), or chords that fit the melody. *Music makes room* (`vfDuck`) lowers music tracks while you sing.
Playing and saving both go through `vfChain`.

**Undo.** `vfuMark` keeps the mix's settings after each change (40 steps, until the app closes); a changed recording also keeps the sound it
had. A removed track's sound stays on the device until nothing can bring it back (`vfmDrop`, and `vfTidy` when the app opens).

**My mixes.** The open mix is `proj`, the others wait under `mixes`; both hold settings only, and sound is stored once per track id. Opening
or starting another mix keeps this one. Backups carry the voices of every mix.

**Pitch chart** (`PIT`, `vfp…`) draws a voice as sung, after matching or touch-up, and the original singer's line in the singer's key; it
follows the song, and is worked out in the background only while it's open.

**Match strengths** (`VF_LV`: Gentle, Natural, Strong, Closest) set the sliders of Match the original in one tap. Closest also follows the
original's own slides and bends (`tight` in `ptCore`, from `bend` in `ptMatch`) and lets go of the smoothing. **Score all four** (`vfLvAll`)
makes each one and counts how much of the original's singing it is on the right note for, the same count as the pitch chart's; scores are kept
per setting in `T.lvs`. **Strongest** (`max`) is the touch-up without an original. What needed fixing, note by note and as it was sung, goes to
the coach (`CO.tu`, `tu…`): one entry per recording, whatever strength is picked, for the Overview, the weak-note exercises and the singing
report. The touched-up sound never counts toward a score, and "This is my voice" on the card turns it off. `tests/strongertouch.test.js`.

**By line** (`match.per`, `vfPerAuto`) gives every line its own strength from how it scored; Compare changes one line (`vfPerSet`). **Vibrato**
(`vib`, `ptVib`), **Breaths** (`brs`) and **Even out the volume** (`lev`, both in `ptLoud`; with an original it follows their louds and softs)
are made in the same step as the touch-up. **Sing along with my fixed voice** (`sal…`, in Compare) plays the matched line softly while the line
is recorded, and scores only the new singing against the original, by the same ruler as the take; the best try per line is kept in `CO.sa`.
**Which one is more in tune?** (`gw…`) is an ear game with the same lines as sung and matched (`CO.gw`). The coach's Overview shows how much of
each cover is really the singer's (`tuYouBox`), and **Warm up these notes** (`tuWarm`) builds a short session from the notes that keep needing
help, with posture first. `tests/fixedvoice.test.js`.

**Match the original** (on a voice's card, or from Compare) moves a voice toward the original singer's timing and notes, by the amounts
set on two sliders. `ptMatch` lines the two up by words, loudness and melody (dynamic time warping), works out the difference in key, and
leaves alone any line it can't find in the original; if most lines don't fit, nothing changes. The original sits in the mix as a muted
guide track; for a full song, the AI vocal splitter pulls the voice out first.

**Compare line by line** (on a matched voice's card) loops one short line, weakest first, with the original, the take as sung and the
matched version running in step, so switching is only a volume change; they can also play together or take turns. Every track also has
an on / off button under Play. The guide track is never saved in the mix.

**Song speed:** the power glow behind the song line is painted once, two screens wide, and slides (`PWG`, `pwGlowPaint`); it used to be stroked again
each frame and cost about a quarter of the frames. Small pictures out of sight aren't drawn (`onScreen`) and the song page's hidden parts are skipped by the browser (`content-visibility`):
before that, each small redraw made it go over the whole page while you sang. `nmSegment` keeps its windows sorted (`soAdd`, `soDel`) instead of sorting them at each step.

**Check singing with a song** (menu, Speed and screen; `spkSong`) plays the open song with the mic on, on the song page and then in Sing it, and tells
whether the music keeps time (sound clock against real time) and how smooth the picture is. Nothing in it counts as practice. When over half of the
pictures come late for 6 seconds while you sing on the song page, the app offers a lighter Sing it (`sgoWatch`, `SGV.light`: softer chart, no glow).
Pictures where nothing is playing are drawn ten times a second (`restNow`).
**Steady 30** (menu, Speed and screen; `PACE.s30`, `skip30`) draws the moving chart 30 times a second, evenly spaced. Listening and scores are not affected.

**Bluetooth headphones** keep their music sound: `micOpen` asks for the device's own mic by name when they are connected. (Chrome on Android takes
the headset's mic for "Default", which turns the headphones to phone-call sound.) A mic picked in the menu is always respected.

**Track cards** show the effect, its amount and the volume. The rest opens one section at a time (`VF.tab`): **Pitch** (matching, touch-up, harmony,
fix one line), **Sound** (movement, voice size, left/right, clean-up, copy effects), **Parts** and **More** (timing, type of track). A dot marks a
section that's doing something, and a closed card says what's on (`vfSaysOn`). Play stays at the top while you scroll, and adding files folds away
once a mix has tracks.

**Finishing touch** (above Save): one button that evens out and fills the whole mix, then sets the saved file to about −14 LUFS, the level
streaming apps play songs at (“Big and loud” goes to about −10.5). Peaks are held under the limit, so it doesn't clip. The live sound uses the
same chain with an estimated level; the saved file is measured (BS.1770) and set exactly. “Voices only” is saved without it. It's kept with the
mix (`fin`), in undo and in backups.

**Effects**: 20 presets, plus movements (chorus, phaser, drift, tremolo, tape wobble, spinning speaker) and moments on a part (swell, stutter,
radio that opens up, echo throw). **Copy effects** on a track keeps its effect, amount, movement, voice size, touch-up and clean-up on this device,
to paste on another track or in another song; **Use on all voices** does it at once.

**From a cover to its effects**: a song card's **Listen … and edit its effects** opens the cover in the studio with the original and the backing
lined up. The mix remembers its cover (`cov`), so the next time the same mix opens again, with every change still there.

## Your sound

**Compare › Sound** listens to you and the original where you both sing, and shows both on one line each: warmth, brightness, sparkle, breath, soft to loud, vibrato, and echo. Then:

* **Hear it:** Original, Me, Me + effect. The same line, looping in step and at the same loudness.
* **What an effect can do:** it builds an effect for your voice, measures the result, and corrects it four times until it sits near the original. Use it in Vocal studio, or save it as “Like <song>”.
* **What your voice can do:** one or two tips with an exercise.

**Coach › My sound › Measure my sound** is a 20-second test (or pick a file): clear tone, even volume, steady pitch, soft to loud, ring. The thin mark is the time before, and a small line shows the change over time. Use the same spot and the same mic each time.

**Coach › My sound › My tone and style** listens to your covers (or uses the 20-second test) and says in words what your tone is like, how you deliver a song (soft to loud, slides, vibrato, long lines), and which styles sit nearest to that, with why, what to lean into, and a groove to try (`mtyFit`, `MTY_G`). It takes the middle of the last ten recordings, one reading per file (`CO.mty`). **Compare › Sound** shows the same words for you and the original. The styles are rules of thumb, and the app measures what carries a feeling, not the feeling.

**🎨 What this does to my tone** in Vocal studio (under a voice's 🎛 Sound) listens to your busiest 12 seconds as recorded, after clean-up and touch-up, and with the effect, and shows how much still sounds like you and what moved. Tests: `tests/tonestyle.test.js`.

**Tone lab** (tests: `tests/tonelab.test.js`). In **Compare › Sound**, *Tone map of this song* names each line of the cover airy, thin, warm, strong or usual, next to the middle of that same song (`tlbMap`, `tlbKind`). In **Vocal studio**, *Best effects for my voice* tries every built-in effect on your busiest 12 seconds and ranks them: half how much it still sounds like you, the rest how well it fits your closest styles (`fxbRun`, `fxbRate`). In **Coach › My sound**: *Songs that suit me best* (score, comfortable range, sounding like yourself, style; unknown parts are left out, `sutRate`), *Try it two ways* (one line recorded twice, and what changed, `twoDiff`), *Style workouts* (exercises for what a style asks for that you don't do much yet, `stwMake`) and *My tone over time* (by month, or by week at first, `tovPts`). The coach report gets the best effects and the two-ways results (`tlbTell`).

**Opening a pair safely** (`opnSafe`). If nothing moves for 25 seconds while an original and a cover are opening, or they aren't open at the end, it tries once more by itself, then says where it stopped.

**🎧 Try effects on one line** in Vocal studio (under a voice's 🎛 Sound) plays one line through each effect, one after another. Tap the one you like, then Use.

The numbers are estimates: the mic, the room and leftover music in a file change them.

## Best-of cover, goals, song plan, reminders

* **🧩 Best-of cover:** with two or more covers of a song on this device, the song card can join the best take of each line into one cover. Tap another take to use it instead. Joined covers have their own row and never count as your best score.
* **🎯 My goals** (Coach › Dashboard): pick a score, a note, a skill, a sound measure or days a week, and the bar fills up.
* **📅 Plan one song** (Coach › Plans): 3 to 14 days, from the hard parts slowly to recording it, made from your last compared cover.
* **⏰ Practice reminders** (Coach › Plans): a repeating Google Calendar event or an .ics file, so your calendar does the reminding. The app itself can only nudge you while it's open.

## AI coach in the app (optional)

On the website, Coach › Chat can talk to Claude with your own API key. It is off until you add one, and it's billed by use to your Claude Console account. The key is kept on the device under `pmx-ai`, never goes into backups or reports, and is only sent to `api.anthropic.com`. Each message carries your coach notes, plans, goals, song details and pasted lyrics, not recordings. `lib/anthropic-sdk.min.js` loads the first time it's needed. To rebuild it: bundle `export { default } from "@anthropic-ai/sdk"` with esbuild (`--format=iife --global-name=AnthropicSDK --platform=browser --minify`).

## The score

Each take gets a score out of 100 from up to four parts: pitch, right notes, timing and steadiness (`scoreTake`). It's judged note by
note with partial credit, always by the same ruler whatever tolerance is set. Slides between notes don't count, and vibrato is measured
on its own instead of counting as wobble. Parts that can't be judged (no song, no key) are left out, and the weakest part counts a bit
extra. While singing it covers the last 45 seconds; after a take it's compared with the last one of the same song (kept on this device
only). The old "On pitch" percentage still follows the tolerance setting. Tests: `tests/score.test.js`.

**Key changes, fairness and goals.** `kcFind` spots a cover that moves to another key part way (three steady lines, 8 s or more) and asks; the answer (`x.kc`) shifts the cover's line, so score, chart and coach follow. "What I adjusted for" (`adjUI`) lists speed, breaks, key and tuning, and can switch the first two off (`x.nf`). "Was I fair?" (`rvcUI`, `CO.rvc`) puts my own ears next to the app's line scores and never changes a score. The five-minute fix (`fxsUI`, `CO.fxs`) starts the practice plan from the score and ends with before and after. `aimUI` sets a goal for the song and plans seven days. `tovTwo` plays my oldest and newest cover.

**Slowing down little by little, and moments misheard (rules 11).** `sgcBend` measures how late each 6 s of the cover is; when it's one smooth curve over the song, every line is moved along it (`x.bd`, listed under "What I adjusted for", switched off with the speed switch). Lines that are early or late one by one don't make a curve and still cost timing. `scoFlip` also fills in leaps of five half steps or more that come back within 0.24 s while the original stays put.

**Talked or rapped lines.** `tlkFind` looks for lines of the original that never settle on a note, compared with the song's own steady lines, and the app asks once per song. A yes stores them in `CO.own` with `t: 1`, so they're left out for every cover; a no is kept as `C.tkn`. In a song of only quick notes talking looks the same as singing, so it doesn't ask there.

**Sliding off key.** `sldFind` fits one slope through each line's usual distance from the original. The card says where it starts and what the score would be without it; the score doesn't change.

**Habits across songs.** `habFind` lists the kinds of notes missed more than the rest in at least half of three or more songs. Coach shows them, and the first one leads the practice plan.

**Clear words check (a rough guess).** `clrLine` measures how much the shape of the sound moves in each line, in both voices, and `clrRank` holds each line against the singer's own other lines. It can't understand words and never changes the score.

**Progress clip.** `prcRun` finds the line that got better most between the first and the best cover and puts both in one file, equally loud, to save or share.

**Record a cover, and redo a line.** Sing › Song › "Record a cover" records every start of the song as a piece. "Redo this line" goes back 2.5 s before the line, and `rdoJoin` joins the pieces on the song's clock into one WAV, kept in the recent files.

**Lining up when several things are off (rules 10).** A first guess of the start that is seconds off no longer reads as another speed (the line-up keeps 30 s on each side), speeds of 5 to 8% are followed to the end, and `sgcBoth` finds another speed and another break together. Ear training (`earMix`, `earWhy`) joins the daily practice every other time when the ear games, "Was I fair?" or the newest cover say it could help, without making the practice longer.

**Other speeds, other breaks and fast runs (rules 9).** When a cover clearly doesn't fit, `sgcTempo` also tries speeds up to 14% off (`sgcFar`) and moves whole parts up to 30 s (`sgcBreak`: each move has to make 8 s or more of singing fit; a skipped part stays missed). The chart, Play both (`cpJoin`) and the coach use the same line-up. Notes that fly by never hold still, so only about one in seven used to be judged; now `scoRuns` judges fast stretches in pieces of 0.2 s, moved by the blink that makes the two lines the same shape, so flat stays flat.

**Flips, echo and other songs (rules 8).** A little flip under a tenth of a second is taken out of the line unless the original has that note too (`scoFlip`). The original's last note ringing on, up to 0.45 s after you stopped, isn't a missed note. When under a quarter of the notes are right, the score shrinks with that share, so another song can't land in the 40s.

**Quick notes.** A note that flies by isn't judged like a held one. The song's line gets the same 0.18 s blur the singer's line gets before the two are compared, the note may start 0.06 s early or late, and there are up to 12 cents of slack at a tenth of a second (none from 0.35 s) (`scoQuick`, `scoBlur`). A run of quick notes isn't read as one held note that wanders. In a song, steadiness leaves out the fifth of a note that's farthest from it, so a scoop into it, a fall off its end or a little flip to the next note isn't wobble. The marks on the coach's lines (`ppNotes`) give quick notes the same room. Before this the same singer lost about 16 points on a fast melody. Wrong and skipped notes still cost the same kind of points. Tests: `tests/quicknotes.test.js`.

**Vibrato in Compare.** Match, the good and bad spots, the line colors, Pinpoint and the coach's “right note” number all judge the middle of a held note, with the vibrato averaged out in both voices (`cpMid`). A note held straight and in tune isn't marked down because the singer lets it wave. The coach shows vibrato on its own under each line, and it never changes the score.

**Breaths and tiny bits.** Compare leaves out breaths and very short specks in both pitch lines (`cpTidy`), so they aren't drawn or counted. The line under the chart says how many, and **Show** brings them back (also in Setup). Tests: `tests/vibratomarks.test.js`.

**Backing voices.** When a pitch line leaps away and comes back to the same note within a second, Compare listens to the sound itself (`cpHarm`). If the lead note kept ringing, the leap was a harmony or an octave slip, and the lead's note is put back. A real quick note stays. A harmony sung while the lead rests, or one that lasts longer, can't be told apart this way.

**One score.** The coach box, the coach's summary and the song card all show the same cover score (`sgcScore`, the whole song). Its timing part first moves the whole cover to where it fits best (where a file starts isn't singing), then checks each moment a little earlier and later (`sgcTime`). Single lines are judged on their own, after lining each one up, so they can look higher.

**The coach's summary** (Compare › Fix) says what went well, where the misses come from, how the song goes from start to end, how the takes compare, and up to three things to do next. A short copy stays on the cover (`x.cs`) for the coach's report and chat; another singer's version isn't kept. Tests: `tests/coachsum.test.js`.

**My missed notes** (Compare › Songs and covers). The exact spots from the newest cover of each song (`x.ms`, up to 40). Tap one to hear it and sing it back in Fix it now; it's checked off (`C.md`) once it's held in tune, and comes back if a newer cover misses it again.

**Skip a harmony part** (under the Compare chart). Drag over a part where backing singers take over. It's left out of the score, the coach's lines and the charts, and kept with the original (`pm.harm`).

**Update my old scores** (My songs). Scores covers from before the timing fix again, from the files still on the device, without opening them in Compare (`rscRun`).

**Why this score?** (Compare › Results, under the score). Where the missing points went, part by part, and the lines that cost the most. Each line's points come from scoring the cover again as if that line matched the original (`whyRun`). Tests: `tests/whyscore.test.js`.

**Practice plan and retakes** (`rtk*`, `RTK`; Compare › Fix). The costliest lines from Why this score, each slow (70%), at normal speed, then recorded. The take is moved at most 0.4 s to fit the original, the whole cover is scored again with it in place, and kept takes are joined into a new file (`x.fx` on the song card). Patched covers never count in stats.

**Stray notes** (`str*`, `STR`, `pm.stray`). Short leaps of 7 half steps or more away from the singing on both sides, in places the song hardly goes, are taken out of the original's pitch line in Compare and in Song. They are listed with Put back, and the choice stays with the file. The sound is never changed.

**Scoring rules 4** (`SCRV`). A slide into a note is judged from where it lands (`scoLand`), stray notes don't count, and a cover that leaves off 8 s or more of singing at an end is scored on the part that was sung (`sgcSpan`, `x.pc`). Under half a song doesn't become the best cover while there's a fuller one. **Update my old scores** also finds the saved missed notes and patterns again (`rscMiss`, `x.mv`), for covers whose files are still on the device.

**Scoring rules 5**: a backing track with another speed (up to 5% off). `sgcTempo` finds one steady speed that fits 5 s pieces of the whole song clearly better than a single line-up, and follows it (`x.sl`, in %). Loose timing and a drift in only part of the song still count as timing.

**Scoring rules 6**: one slip, one penalty. A whole line sung early or late loses points for timing only; `sgcLate` shifts that line before its notes and pitch are read, and only when most of the line leans the same way and clearly fits better there. A single wrong note still costs.

**Two questions** (Results). Every line the same bit too low or high (`tunFind`): another tuning of the backing track, or me singing flat? The app can't hear the difference, so it asks. A whole part in the middle that wasn't sung (`skpFind`, 6 s or more): on purpose, or missed? The answers stay on the cover (`x.tn` cents, `x.sk` parts, `x.sn`) and both can be undone.

**What changed in a score** (`x.was`): when new rules or an answer above move a score, Results says what it was, what it is and why, and "Update my old scores" lists every one that moved.

**Play both in step**: `cpTempo` uses the speed the score found, so the chart, Play both, the loops and the retakes follow a slower or faster backing track. The cover is played at the original's speed with the same pitch.

**Recording check** (`tkcFind`): right after a cover is loaded it warns about distortion, a very quiet voice, noise or music behind it, hardly any singing, the same file twice, or another song.

**Sing this next** (`NXT`): one song and one line a day, picked by how many points it's worth. The number is exact after "Why this score", and a rough estimate until then. Practice it opens that line, and a retake that gains points ticks it off.

**My best lines** (`BSL`): after a comparison, up to three lines a song where every note was right are kept with their sound. A better take of the same line replaces the old one, and a line with a star always stays. Play them all, hear the original, or save them as one MP3. The list is in the backup (`pm.best`); the sound is in its own database (`pitchy-best`) on the device and is cut again from the cover when that file is there.

**Posture and breath, Sing lighter** (Coach, Skills). Eight guided routines with a drawing for every pose (`PB_R`, `pbFig`), starting with Head up, long neck. Before and after: the same slide up before and after the routine, compared by top note and by how loud the same high notes were (`pbTop`, `pbDiff`). Sing lighter has six steps, a 6-minute session and a light touch test that checks a note gets softer and stays in tune (`ltScore`). The daily practice can start with a minute of posture.

**Seven more for posture, breath and covers.** While singing along with a song, a word just before a high part (`pbRemind`, at most every 25 s, switch on the Posture page), and posture days against other days (`pbDays`, needs 3 of each). In Compare, Fix: *Light or pushed* (`pshRate`: each high line against my own easier notes in that recording, same rule as Ease up, with some extra loudness allowed for higher notes; loud alone is "a bit pushed", loud and pressed or rough is "pushed"), *Breath plan* (`brpFind`: the original's breaths, lines longer than I manage, tiny gaps to hide a breath in, and where I ran out), and *Try it in another key* (`ktrGo`, `ktrRate`: the hardest line at +2, 0, −2 and −4, sung back into the mic; the result is kept on the card as `C.ky`). On a song card: *First and newest, line by line* (`vsLineList`). In My best lines: a switch to hear and save them over the song's backing track (`bslSrc`), moved to my key when needed (`pshMono`). Pushing is a guess from sound, and one line on one day doesn't settle a key.

**Song clock when slowed or looped.** `songSpd` is the speed of the sound that is really playing, not the one picked. While a slowed or shifted version is being made (`song.busy`), Play waits for it (`song.want`) and starts by itself; the old sound is never played against the new clock. With a short loop only that part and 2 s around it is made (`song.part`, `songFits`); leaving it makes the whole song. `songSung` is what the listener hears now (clock minus delay, at the playing speed), and `songWrap` joins the ends of a loop on the chart. My own line is drawn in song time too.

**Practice recipes** (`RCP`, `rcp*`; Coach › Overview). Five directions (Reach higher, Light and easy, Spot on, Song builder, Play around), each with three versions that take turns, exercises that skip what the last two sessions had, and a twist said by the coach. Interest is rated 1 to 5 whether it gets done or not (`CO.rcr`); 1 is never suggested. Two rated the same (4 or 5) can be mixed or take turns. `CO.rcl` is the diary: started, finished, stopped early, how it felt. From it: the next pick, and what brings me back soonest (needs 3 sessions each). The normal guided practice also swaps its warm-up, cool-down and song part after a session, unless today's target is still open. (`CO.rc` is the rhythm coach, something else.)

**Eight more for practice.** *Hear your progress* (`PGV`): `pgvInto` puts two short steps into a practice that has a song part, and records the same bit (up to 8 s) at the start and end. The newest 6 pairs stay in their own store, `pitchy-progress`, and are not in the backup. *Own recipes*: `CO.rcu`; `rcpAll()` is the five plus mine. *Growing*: `rcpLv` reads the level (-1 to 4) from the diary: two good sessions (80%) up one, a rough one down one; a level makes notes quicker or longer, starts a half step higher, or starts songs faster. *Weekly mix*: `CO.wkm`, made once a week by `rcpWeek`. *Speed ladder* (`LAD`): 70, 80, 90, 100%; 75% on pitch goes up, two passes under 50% go down. *Echo* (`ecGo`): call and response for one part, scored per line; a rough line comes once more. *Ready to record?* (`rdyStat`). *Prepared ahead*: `songPrep` makes the next slowed part quietly (`SPRE`, the newest 4); `songShift` uses it when it matches.

**Covers and originals together.** *Which song is this?* (`OM`): a cover loaded on its own, or next to the wrong original, is matched to every original here. `omPrep` makes one note per 0.2 s from the kept analysis, `omFit` tries every start and key, then follows the cover in 6 s pieces. Sure from 56% of the notes lined up and 12 points ahead of the next song; from 54%, or by name only, it asks; below that it lists the closest. Nothing is saved until I say yes, unless `prefs.omAuto` is on. Files never opened are only listened to when I ask. *Missed notes in practice*: `msdSpots` groups the newest cover's missed notes into stretches of 10 s or less, and `msdMix` puts them into the parts for guided practice and the recipes (first for a week, then second). `msdHear` checks them off after singing them well at full speed. *Song page*: `sgWork` on the song card shows what to practice and starts it; `sgcPage` opens the card from Compare and from Ready to record.

**How sure am I?** (`sure*`): noise or music between the lines, slow fading (echo), jumps to other voices, and a voice that comes and goes. **Song progress** (`spg*`): every cover of a song, part by part, with what got fixed, stays or slipped. **Warm-up for a song** (`songWarm*`): its range and hardest jumps, missed ones first, in my key. **What your misses have in common** (`patShare`), in My missed notes. **Do your scores drop when you get tired?** (`ssnPair`), on Coach › Overview, from sing-along scores next to the usual score of the same song.

**Scoring rules, version 3** (`SCRV`, `x.v`). Parts marked as my own version don't count (`sgcRef`), and a late reading only counts when it lasts about a second or covers a whole short line, so echo isn't lateness (`sgcTime`). `x.m` remembers which parts a score left out; covers with older rules or other marks can be updated under My songs.

**Vibrato trainer** (Compare › Fix). The singer's wave on each long note next to yours, with speed and width, and **Match it** listens live until yours is close for 0.8 s. Style only, never part of the score. Tests: `tests/missednotes.test.js`.

## Dashboard (Coach › Dashboard)

One page over days, weeks, months or years (`ds*`): rings for the latest stretch next to the one before it, a chart of the sing-along score, cover score,
time on pitch or practice time, the four skills, the trickiest notes and each song's best cover. It only uses my own past: another singer's version
never counts, and there are no streaks. `pm.notes` and `pm.noteday` keep how long each note was sung and was on pitch, per day (the last 400 days with
singing, this device); it starts filling with new singing. The page draws only while it's open. Tests: `tests/dashboard.test.js`.

The coach's summary after a song or exercise pops up and also stays on the page (`coLast`), up to 7 days, until the next one.
After a song it lists the best, good and bad parts (`coParts`); tap one to repeat it slower.

## See your singing (Progress)

Twelve charts under Menu › Progress, each in one color with a tap (or arrow keys) to read a mark and **Show the numbers** for the table.
**Calendar**: the last year, one square a day, darker for longer, all devices together. **Score**: one song at a time, the last 60 takes
with the parts of the score below; the trend compares the first and last third once there are 6 takes. **Voice map**: for each note, how
long it was sung and how often it was on pitch (`pm.heat`, all time, this device) and which way it leans lately (`pm.coach`). Notes under
3 seconds or 0.2% of the time are left out.

**Weak spots**: a row for each of the last 12 takes of a song, a square for every 5 seconds, stronger color where more went wrong (judged
like the score; saved with the take as one character per square). It names the hardest spot of the last 3 takes, what cleared up, and with
the song open plays a spot on repeat. **Note starts**: for notes after a breath or pause, how far from the note's own settled pitch they
begin (within 60 cents is right on; vibrato's swing isn't counted) and how long they take to settle, over the last 10 takes. **Warm-up**:
accuracy per minute of singing in a session (`pm.warm`, this device; 30 minutes without singing starts a new session). Only sessions that
lasted the whole stretch are averaged, and it says how long you need once 3 sessions reach 5 minutes. All three start filling in with new
singing: older takes didn't save this.

**Then & now**: a song's latest take over its first or best one and the melody, 10 seconds at a time, starting where it improved most. On
pitch means within half a half step, over the places both takes reached. `pm-lines` keeps the pitch lines (one reading every 0.1 s, up to
10 minutes, the 20 songs sung last), all in the melody's own key and octave; no sound is kept. **3D view** turns the two into ribbons that
touch where the pitch is the same and split where it isn't, on a plain canvas (no 3D engine, works offline). **Skills**: the parts of the
score as one shape, the last 7, 14 or 30 days over the same number of days before.

**Range**: by week (by month once the history is longer than 12 weeks), a bar from the middle low note to the middle high note of the days,
and a thin line to the extremes. **Vibrato**: speed, width and evenness for each take (`vb` in `pm-score2`), and the original singer's (`vo`)
measured the same way from the song's line. **Breaths**: phrases of the latest take under the original's, from `pm-lines`; a ring marks a
pause of 0.3 to 1.5 seconds where the melody runs on. It can't tell a breath from any other silence. Guitar and sax have their own note
history, and stay out of all these charts except the minutes in the calendar and My year.

**My year**: one picture (1080 pixels wide, in the theme's colors) with the year's practice time, streak, best score, notes reached, every
day, the songs with the most takes and the most improved one (first third of its takes against the last, 6 or more). Song names can be left
out before saving or sharing. In January it opens on the year that just ended. Nothing is uploaded: the picture is made on the device.

## Practice history on several devices

Each device has a name (Progress › My devices) and keeps its own daily record. **Send my practice to another device** makes a small
file with every record it knows; **Add practice from another device** takes for each device and day the fuller copy, and the totals add
the devices up. So a file can be added twice, late or in any order. Days that are exactly the same on two devices came from a loaded
backup and count once. Loading a backup adds its practice days instead of replacing yours. The singing report and coach check-in say
which device they're from and when its history starts. Practice days are all kept (older than the newest 120 in `pm.days.old`).
The same file carries the practice plan, homework, coach questions, coach exercises, exercise results and song scores (`plMix`). Ticks
are kept per device, the newer plan for a day wins and keeps matching ticks, removed things leave the time they were removed, and
every result stays its own entry with the device it was sung on. It isn't live: a file has to be sent and added.
**Load a backup** adds what's missing by default (`bkMix`), or makes the device match the backup.
Tests: `tests/devices.test.js`.

## Lite mode, screen and backup
Menu › **Speed and screen**: Lite mode draws the chart 30 times a second, a little less sharp, with no blurred glows, and plays
one instrument per melody part. On Auto it turns itself on when the device can't keep up (over 30% of pictures late, for 16 s in
a row), and tries full graphics again after 1, 2, 4, then 8 days. Before Lite, a device that falls behind gets a softer chart (`CXS`: 1.5,
then 1.2 dots per pixel) and the sharp one back after 20 smooth seconds. The chart is drawn at most about 60 times a second, 20 at rest and
about 5 when it isn't on the screen; movement follows time, not pictures (`ease`). The same place has **Keep the screen on while I sing or play**. Menu › **Backup** saves a `.zip` with your progress and,
as normal audio files, your notebook recordings and looper layers; without recordings it is a small `.json`.
**Include my song files** adds the songs too (`bkSongs`, `bkPutSongs`, folder `songs/`): what the song cards use, or every recent file and saved
comparison. Each file is packed once. Loading never replaces a file that's already here, and one that doesn't fit is skipped and mentioned.

The studio's worker keeps the last voice cleaned and listened to (`vcVoice`, asked through `vcSame`), so harmonies and new settings only redo the last step; `vcDrop` frees it. While a mix plays, `vfSwap` replaces only the tracks that changed, and a muted track is unplugged from its effects.

Nothing in a closed section is drawn: ask `details.open`, not the width (Chrome gives a closed section a width too). Tabs show first and draw after (`afterPaint`), the skins are built once, and the small numbers change at most 8 times a second (`numsNow`), because every text change makes the browser lay out the page.

**Check this device's speed** (same menu) runs a 6-second test, picks the chart sharpness that suits the device, and gives a result to copy. **Text and buttons** makes everything bigger on phones and tablets (it lays the page out for a narrower screen; computers use Ctrl and +), and **Stronger contrast** brightens small text and lines. All three belong to the device (`pmx-` keys).

## Tests

The app is just `index.html` and needs no build. The checks in `tests/` load the real code out of it:

- `tests/engine.test.js`: the live pitch finder gets the right notes, its fast FFT maths equals the plain version, silence stays silent.
- `tests/songs.test.js`: uploaded-song analysis finds the right notes on made-up songs with a known melody (voice only, with a band, a phone recording...), with pass marks just under today's scores.
- `tests/browser.test.js`: the app in a real browser: hears a sung A3, screens switch, an uploaded song is charted, Compare lines up a cover and plays smoothly, no page errors.
- `tests/coach.test.js`: song map (drag, rename, remembered per song) and the coach (flags the right parts, hardest first, practice buttons work).
- `tests/band.test.js`: the backing band stays in time through screen freezes, a double tap starts one band, Stop is quick, and the lighter organ sounds the same.
- `tests/voice.test.js`: cleaning up a recorded voice (noise, speaker leak, clean voices left alone), hearing and saving the cleaned take, steady tenor sax notes, loud songs not distorted; every note of both tenor saxes in tune from its very start.
- `tests/analyze.test.js`: charting a song on several cores gives exactly the same notes as on the page (`?noanw`), and is faster.
- `tests/tap.test.js`: live readings are timed by the audio (pm-tap.js), so freezing the page for 300 ms leaves no stretch of singing unread; compared with the old screen-timed loop (`?notap`).
- `tests/live.test.js`: live mic with music leaking in from a speaker: "Find my voice over the speakers" clearly beats the plain finder, and changes nothing with headphones.
- `tests/save.test.js`: on a phone, an MP3 saves straight to Downloads (with a Share link beside it); pictures open the share sheet.
- `tests/offline.test.js`: the app can be installed, opens with the internet cut or very slow, and offers a refresh when a new version is out.
- `tests/vocal.test.js`: pitch touch-up fixes off notes at every voice height and leaves in-tune singing alone, effects match in loudness, harmonies land on time, automatic harmonies stay in the key, one line can be re-sung and undone, trim and fades, the mix is kept and backed up.
- `tests/match.test.js`: loose takes land on the original's timing and notes in the singer's own key, ad-libs and different songs are left alone, before / after, the Compare button, the report on each line, and the line-by-line compare.
- `tests/pace.test.js`: chart sharpness on slow devices, how often the chart is drawn, and leaving Lite mode again.
- `tests/newfive.test.js`: then and now, the riff trainer, show rehearsal, the speed check, bigger text and contrast.
- `tests/tabs.test.js`: closed sections aren't drawn, opening them draws them, every tab's drawings show up, the keyboard catches up, small numbers stay calm.
- `tests/coach7.test.js`: song spots, the whole picture, is-it-working, weekly recap, the "can't hear you" message.
- `tests/coachfast.test.js`: the voice getting ready, the pause between rounds, and song feedback right after you stop.
- `tests/sheet.test.js`: sheet music from MusicXML, MIDI and PDF.
- `tests/voicepaint.test.js`: voice painting, on-screen version (set THREE_FILE to a local three.module.min.js if the CDN is blocked).
- `tests/strain.test.js`: session strain, 1 to 10.
- `tests/sixmore.test.js`: Tell the story, Sing and play, Play with timing, Cold start, Keep going, Quiet practice.
- `tests/sixcoach.test.js`: By heart, Ease up, the high note ladder, the switch plan, mic control and own fills.
- `tests/coachvoice.test.js`, `tests/coachpack.test.js`: device voices, and the extra voices (small stand-ins, nothing real is downloaded).
- `tests/coachlink.test.js`, `tests/exview.test.js`: the coach's practice links and the exercise chart view.
- `tests/consonants.test.js`: first and last consonants, the pause before song feedback, and the daily log.
- `tests/wordcoach.test.js`: the words you struggle with: remembering, practicing, coming back later, and their place in the plan.
- `tests/keyboard.test.js`: the piano keyboard: touch, holding, gliding, tuning of the high notes, sizes, and Compare.
- `tests/comparetabs.test.js`: Compare's tabs, song map, charts and explanations, against a singer whose mistakes are known.
- `tests/stylebreath.test.js`: Style match and Breath map, against two made-up singers whose differences are known.
- `tests/fixnow.test.js`: Fix it now with a made-up voice in the mic, and Your patterns.
- `tests/coachnotes.test.js`: the coach playing the melody with the vocals in Compare.
- `tests/pinpoint.test.js`: Pinpoint finds the notes that differ and plays only those moments.
- `tests/coachtalk.test.js`: Why? and Show me, adding the two new voice commands, and when a break is suggested.
- `tests/words.test.js`: the vowel reader, which vowel to hold in a word, voice commands, and their screens.
- `tests/practice.test.js`: screen lock, Lite mode, take history, daily practice, and a backup with recordings that comes back exactly.
- `tests/newnine.test.js`: the practice plan and one-line retakes (with a pretend mic), stray notes in the original, covers of part of a song, how sure the score is, song progress, the song warm-up, shared miss patterns, and strain next to scores.
- `tests/neweight.test.js`: another tuning and skipped parts (asked, counted, undone), one penalty per slip, what changed in a score, Play both in step with a slower track, the recording check, what to sing next, and my best lines.
- `tests/posture.test.js`: the posture routines, before and after, the light touch test, and posture before the daily practice.
- `tests/nextseven.test.js`: light or pushed (easy, naturally louder and shouted voices), the breath plan, another key sung into a pretend mic, first and newest line by line, best lines over the music, the word before a high part, and posture days.
- `tests/recipes.test.js`: the note that really comes out against the chart for a slowed, looped song part, and the practice recipes (variety, ratings, mixes, what they learn, backup).
- `tests/eightmore.test.js`: progress recordings, own recipes, levels, the weekly mix, echo, the speed ladder, ready to record, and parts prepared ahead.
- `tests/covermatch.test.js`: finding the original for a cover, the song page, and missed notes in practice.
- `tests/mp3.test.js`: MP3 export made in pieces on several cores joins seamlessly (same length and sound as one long encode) and is faster.

Run them with Node 18 or newer:

```
npm test                 # everything (about 40 s; files run side by side)
npm run test:ci          # the same one file at a time (about 2.5 min), as GitHub runs it: fair speed checks
npm run test:engine      # without a browser
npm run speed            # speed report: processor use and smoothness with the CPU slowed 4x
```

The browser test needs Playwright (`npm install --no-save playwright && npx playwright install chromium`) and is skipped without it. GitHub runs all of it on every push (`.github/workflows/tests.yml`).

## Credits

- Extra coach voices: [Piper](https://github.com/rhasspy/piper) models from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices).
  English: CSTR VCTK Corpus, University of Edinburgh (CC BY 4.0). French: UPMC Jessica and Pierre (CC BY-SA 4.0). German: Thorsten Müller
  and Kerstin (CC0). Italian: Paola (CC0). Pronunciation: [phonemizer.js](https://github.com/xenova/phonemizer.js) with eSpeak NG.

- **AI vocal splitter** (optional, Song → "Finding the singer in a full song"): [Spleeter](https://github.com/deezer/spleeter) 2-stem vocals model by Deezer (MIT licence), converted to ONNX by the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project and downloaded from Hugging Face on first use; runs in the browser with [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT licence), loaded from jsDelivr.
- **MP3 encoder**: wasm-media-encoders (MIT licence), see `lib/`.
- **AI coach**: [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript) 1.25.0 (Apache 2.0), see `lib/`.
