# Handcrank

Say what should move when you turn a handle. Get gears you can print, glue on
cardboard, cut out and turn.

You do not need to know anything about gears. You write sentences like "Sun
goes round 1 time for every 5 turns of the handle", or "a lever changes the
speed of Fan". Handcrank chooses the gears, finds a place for each of them on
a board, shows the machine moving, explains in plain words why it works, and
prints every piece at its true size.

When I was a child I used to play mechanic, and I learned how complicated
gears really are. A program like this might help anybody understand them
better.

![A machine with a wheel that stops and goes, a slow sun and a fan with two speeds](docs/shop-window.png)

## Try it

Node 20.11 or newer. There is nothing to install and nothing to build.

```sh
npm start                                                # the workshop, on http://127.0.0.1:4400
node src/cli.js make examples/clock.json                 # print a machine to a PDF
node src/cli.js check clock.pdf examples/clock.json      # build it again from the sheets, and turn it
node src/cli.js why examples/three-speeds.json           # why it works, in words
```

On the page, drag the yellow handle, or press "Turn the handle". Click a gear
to see what it helps to move.

## What it can make today

- **Things that turn** at their own speed and in their own direction, such as
  the hands of a clock.
- **Things that stop and go.** A star with 4 to 8 stops jumps on by one, then
  is held still until the next jump.
- **A lever that changes speed**, with 2 or 3 speeds and a rest between them.
  An arm swings one gear from place to place, so you can watch what happens
  when you change gear. A real car slides collars along a shaft instead, but
  the idea is the same: another pair of gears, another speed.

All of these can be in one machine, up to six at once.

This is one of the sheets that comes out of the printer:

<img src="docs/sheet.png" width="360" alt="A printed sheet with five gears and a star, each marked with its stick and layer">

## Measured

On two cores, with `npm run bench`:

| Example | Gears | Sticks | Board | Time to work out |
| --- | ---: | ---: | ---: | ---: |
| A fan with two speeds | 8 | 5 | 374 cm² | 0.2 s |
| A shop window that moves | 12 and a star | 8 | 697 cm² | 0.5 s |
| Days, weeks and moons | 6 and a star | 5 | 894 cm² | 0.6 s |
| A clock with three hands | 9 | 7 | 961 cm² | 0.6 s |
| Three speeds, like a small car | 10 | 6 | 1,462 cm² | 0.9 s |

Of 200 machines asked for at random, 180 were made, and all 180 worked when
they were tested. The other 20 were refused with a reason. All 903 pairs of
gears from 12 to 53 teeth roll without jamming.

## How it is tested

The checker is the most important part. `src/check` gets only the PDF. It does
not know how the machine was worked out, what a gear is, or how many teeth
anything has. It reads the lines on the sheets, puts the pieces on the sticks
by the letters printed on them, and turns the handle in small steps. Pieces
push each other when they touch. If something jams, slips, is loose, turns the
wrong way or runs at the wrong speed, it says which piece.

## How it works

| Part | What it does |
| --- | --- |
| `src/wish` | What can be asked for, and checks that it makes sense. |
| `src/gears` | Finds numbers of teeth for a speed, with exact fractions. |
| `src/plan/lever.js` | Finds places where one swinging gear can reach several others. |
| `src/plan/place.js` | Gives every wheel a spot and a layer, so that nothing is in the way. |
| `src/shape` | The outlines of gears, stars, levers and hands. |
| `src/motion` | Where everything points, for the drawing. |
| `src/print` | Lays out the sheets and writes the PDF, without a library. |
| `src/check` | Builds the machine again from the sheets, and turns it. |
| `src/view` | Explains it in words. |

## Checks

```sh
npm install          # only TypeScript, for the type check
npm run check        # strict type check and 26 tests, about a minute and a half
npm run bench        # the numbers above, about eight minutes
npm install --no-save playwright && npm run test:browser
```

## Limits

- Everything has been tested as shapes on paper, by a program. Nothing has
  been built from real cardboard yet.
- It knows shapes, not forces. Nothing here says how hard the handle is to
  turn, or whether a cardboard tooth will bend.
- Every stick goes through the whole machine. So two hands can never share one
  centre, as they do on a real clock.
- Nothing can move back and forth yet, only round.
- A lever reaches from about a tenth of the speed of the handle to three or
  four times that speed. Past that, no arrangement is found.
- One thing can be at most about 85 times slower than what drives it.
- Names can only have plain English letters.

## Others

There are good programs for drawing gears and for working out ratios, such as
[Gear Generator](https://geargenerator.com/) and
[Clockwork Atelier](https://github.com/davbachman/ClockworkAtelier), where you
place the gears yourself. There is also research on designing gearboxes
automatically. Handcrank starts from the other end: from what should move.
